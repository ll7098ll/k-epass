"""
K-EPASS 첨부 공문서(.hwpx / .pdf / .hwp / .docx) 자동 텍스트 추출,
HTML 본문 정밀 추출 및 교차 출처 스토리 그룹핑 모듈 (v3.5).

보안 및 안정성 가드레일:
- 허용된 공식 도메인 화이트리스트(*.go.kr, *.gbe.kr, *.re.kr, *.or.kr, arxiv.org, gov.uk, oecd.org 등)만 다운로드
- 사설 IP / 루프백 주소 / 비 HTTP(S) 스킴 및 DNS 리바인딩(사설 IP 해석) 전면 차단 (SSRF 방어)
- 다운로드 크기 상한 15MB, 스트리밍 타임아웃 8초
- HWPX/DOCX(ZIP) 압축 해제 총량 상한 50MB (Zip Bomb 방어)
- 환경변수 KEPASS_ENABLE_ATTACHMENT_PARSE=0 으로 즉시 비활성화 가능
"""

from __future__ import annotations

import datetime
import hashlib
import io
import ipaddress
import json
import os
import re
import socket
import struct
import urllib.parse
import xml.etree.ElementTree as ET
import zipfile
import zlib
from typing import Any, Iterable, Optional

import requests
from bs4 import BeautifulSoup

MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024  # 15 MB
MAX_UNZIPPED_BYTES = 50 * 1024 * 1024  # 50 MB (Zip Bomb guard)
DEFAULT_TIMEOUT = 8

ALLOWED_ATTACHMENT_DOMAIN_SUFFIXES = (
    ".go.kr",
    ".gbe.kr",
    ".or.kr",
    ".re.kr",
    ".ac.kr",
    "korea.kr",
    "arxiv.org",
    "gov.uk",
    "ed.gov",
    "oecd.org",
    "unesco.org",
    "worldbank.org",
    "brookings.edu",
    "mext.go.jp",
    "education.gov.au",
    "moe.gov.sg",
    "oph.fi",
    "bmbf.de",
    "hm.ee",
)

DOWNLOAD_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
    ),
    "Accept": "*/*",
    "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
}

# HWP 5.0 확장 제어 문자 (16바이트 = UTF-16LE 코드유닛 8개 소비)
_HWP_EXTENDED_CTRL_CHARS = {1, 2, 3, 11, 12, 14, 15, 16, 17, 18, 21, 22, 23}
_HWP_INLINE_CTRL_CHARS = {4, 5, 6, 7, 8, 9, 19, 20}


def is_attachment_parsing_enabled() -> bool:
    return os.getenv("KEPASS_ENABLE_ATTACHMENT_PARSE", "1") != "0"


def _is_non_public_ip(ip_str: str) -> bool:
    try:
        ip_obj = ipaddress.ip_address(ip_str)
        return (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_multicast
            or ip_obj.is_reserved
            or ip_obj.is_unspecified
        )
    except ValueError:
        return True


def is_host_resolving_to_public_ip(hostname: str) -> bool:
    """DNS 리바인딩 방어: 호스트가 사설/루프백/링크로컬 IP로 해석되면 False를 반환합니다."""
    if not hostname:
        return False
    host = hostname.lower().strip(".")
    if host in ("localhost", "localhost.localdomain"):
        return False
    try:
        ipaddress.ip_address(host)
        return False  # IP 리터럴 자체 차단
    except ValueError:
        pass
    try:
        infos = socket.getaddrinfo(host, None)
    except OSError:
        # 오프라인/DNS 미해석 시 호출측 네트워크 레이어에서 자연 실패 처리
        return True
    if not infos:
        return False
    for info in infos:
        ip_addr = info[4][0]
        if _is_non_public_ip(ip_addr):
            return False
    return True


def is_allowed_attachment_url(url: str) -> bool:
    """SSRF 및 비공식 외부 리소스 다운로드를 방지하는 URL 허용 목록 검증."""
    if not url or not isinstance(url, str):
        return False
    try:
        parsed = urllib.parse.urlsplit(url.strip())
    except Exception:
        return False
    if parsed.scheme not in ("http", "https"):
        return False
    host = (parsed.hostname or "").lower().strip(".")
    if not host:
        return False
    if host in ("localhost", "localhost.localdomain"):
        return False
    # IP 리터럴(사설망, 링크로컬, 클라우드 메타데이터 169.254.169.254 등) 전면 차단
    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass
    return any(
        host == suffix.lstrip(".") or host.endswith(suffix)
        for suffix in ALLOWED_ATTACHMENT_DOMAIN_SUFFIXES
    )


def detect_attachment_extension(
    url: str = "",
    filename: Optional[str] = None,
    content_type: str = "",
    content_disposition: str = "",
) -> str:
    """URL, 파일명, 응답 헤더에서 첨부파일 확장자(.hwpx / .pdf / .hwp / .docx 등)를 판별합니다."""
    candidates = [
        filename or "",
        content_disposition or "",
        urllib.parse.urlsplit(url or "").path,
        url or "",
    ]
    joined = " ".join(candidates).lower()
    # .hwpx를 .hwp보다 먼저 검사해야 오판 방지
    for ext in (".hwpx", ".pdf", ".docx", ".hwp", ".xlsx", ".pptx", ".jpg", ".jpeg", ".png", ".gif", ".zip"):
        if ext in joined:
            return ext
    ct = (content_type or "").lower()
    if "application/pdf" in ct:
        return ".pdf"
    if "hwpx" in ct or "hwp+zip" in ct:
        return ".hwpx"
    if "haansoft" in ct or "x-hwp" in ct or "application/hwp" in ct:
        return ".hwp"
    if "wordprocessingml.document" in ct:
        return ".docx"
    return ""


def _natural_section_sort_key(name: str) -> tuple[int, str]:
    m = re.search(r"section(\d+)", name, re.IGNORECASE)
    return (int(m.group(1)) if m else 9999, name)


def extract_text_from_hwpx_bytes(raw_bytes: bytes, max_chars: int = 15000) -> str:
    """
    순수 Python 표준 라이브러리(zipfile + ElementTree)로 HWPX(OWPML) 문서에서
    문단 및 표(Table 행 단위 구분) 텍스트를 안전하게 추출합니다.
    """
    if not raw_bytes:
        return ""
    bio = io.BytesIO(raw_bytes)
    if not zipfile.is_zipfile(bio):
        raise ValueError("유효한 HWPX(ZIP) 형식이 아닙니다.")
    bio.seek(0)

    paragraphs: list[str] = []
    total_unzipped = 0

    with zipfile.ZipFile(bio, "r") as zf:
        infos = zf.infolist()
        for info in infos:
            total_unzipped += info.file_size
            if total_unzipped > MAX_UNZIPPED_BYTES:
                raise ValueError("HWPX 압축 해제 크기가 보안 상한(50MB)을 초과했습니다.")

        section_names = sorted(
            [
                info.filename
                for info in infos
                if re.match(r"^Contents/section\d+\.xml$", info.filename, re.IGNORECASE)
            ],
            key=_natural_section_sort_key,
        )
        if not section_names:
            section_names = sorted(
                [
                    info.filename
                    for info in infos
                    if "section" in info.filename.lower() and info.filename.lower().endswith(".xml")
                ],
                key=_natural_section_sort_key,
            )

        char_count = 0

        def _extract_node_text(node: ET.Element) -> str:
            parts: list[str] = []
            for sub in node.iter():
                sub_local = sub.tag.rsplit("}", 1)[-1].lower()
                if sub_local == "t" and sub.text:
                    parts.append(sub.text)
            return re.sub(r"\s+", " ", "".join(parts)).strip()

        def _walk(elem: ET.Element) -> None:
            nonlocal char_count
            if char_count >= max_chars:
                return
            tag_local = elem.tag.rsplit("}", 1)[-1].lower()
            if tag_local == "tbl":
                for tr in elem:
                    if tr.tag.rsplit("}", 1)[-1].lower() != "tr":
                        continue
                    cells: list[str] = []
                    for tc in tr:
                        if tc.tag.rsplit("}", 1)[-1].lower() != "tc":
                            continue
                        cell_txt = _extract_node_text(tc)
                        if cell_txt:
                            cells.append(cell_txt)
                    if cells:
                        row_line = " | ".join(cells)
                        if len(row_line) >= 2:
                            paragraphs.append(row_line)
                            char_count += len(row_line) + 1
                            if char_count >= max_chars:
                                return
                return
            if tag_local == "p":
                # 문단 내부에 표가 중첩된 경우 표는 재귀로 처리하고 일반 텍스트만 결합
                has_tbl = any(
                    sub.tag.rsplit("}", 1)[-1].lower() == "tbl"
                    for sub in elem.iter()
                    if sub is not elem
                )
                if has_tbl:
                    for child in elem:
                        _walk(child)
                    return
                line = _extract_node_text(elem)
                if len(line) >= 2:
                    paragraphs.append(line)
                    char_count += len(line) + 1
                return
            for child in elem:
                _walk(child)

        for sec_name in section_names:
            xml_bytes = zf.read(sec_name)
            root = ET.fromstring(xml_bytes)
            _walk(root)
            if char_count >= max_chars:
                break

    deduped: list[str] = []
    for p in paragraphs:
        if not deduped or deduped[-1] != p:
            deduped.append(p)
    result = "\n".join(deduped).strip()
    return result[:max_chars]


def _decode_hwp_para_text(payload: bytes) -> str:
    """HWP 5.0 HWPTAG_PARA_TEXT(tag=67) 바이너리 레코드를 UTF-16LE 텍스트로 안전 디코딩합니다."""
    out: list[str] = []
    i = 0
    n = len(payload)
    while i + 1 < n:
        code = payload[i] | (payload[i + 1] << 8)
        if code in _HWP_EXTENDED_CTRL_CHARS:
            i += 16  # 8 UTF-16 units
            continue
        if code in _HWP_INLINE_CTRL_CHARS:
            if code == 9:  # TAB
                out.append(" ")
            i += 2
            continue
        if code in (10, 13):
            out.append("\n")
            i += 2
            continue
        if code in (30, 31):
            out.append(" ")
            i += 2
            continue
        if code < 32:
            i += 2
            continue
        if 0xD800 <= code <= 0xDBFF and i + 3 < n:
            low = payload[i + 2] | (payload[i + 3] << 8)
            if 0xDC00 <= low <= 0xDFFF:
                try:
                    out.append(payload[i : i + 4].decode("utf-16le", errors="ignore"))
                except Exception:
                    pass
                i += 4
                continue
        if 0xD800 <= code <= 0xDFFF:
            i += 2
            continue
        out.append(chr(code))
        i += 2
    return re.sub(r"[ \t]+", " ", "".join(out)).strip()


def extract_text_from_hwp_bytes(raw_bytes: bytes, max_chars: int = 15000) -> str:
    """
    olefile + zlib으로 구형 바이너리 한글 공문서(.hwp, HWP 5.0 OLE2)에서
    BodyText/Section* 문단 텍스트(실패 시 PrvText 미리보기)를 추출합니다.
    """
    if not raw_bytes:
        return ""
    if not raw_bytes.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        raise ValueError("유효한 HWP 5.0(OLE2) 형식이 아닙니다.")
    try:
        import olefile  # type: ignore
    except ImportError as exc:
        raise RuntimeError("olefile 패키지가 설치되어 있지 않습니다.") from exc

    bio = io.BytesIO(raw_bytes)
    paragraphs: list[str] = []
    char_count = 0

    with olefile.OleFileIO(bio) as ole:
        # 1. FileHeader에서 압축/암호화 플래그 확인
        is_compressed = True
        if ole.exists("FileHeader"):
            header = ole.openstream("FileHeader").read()
            if len(header) >= 40:
                flags = struct.unpack_from("<I", header, 36)[0]
                if flags & 0x02:
                    raise ValueError("암호화된 HWP 문서는 추출할 수 없습니다.")
                is_compressed = bool(flags & 0x01)

        # 2. BodyText/Section* 스트림 순차 파싱
        sections = sorted(
            [
                entry
                for entry in ole.listdir()
                if len(entry) == 2 and entry[0] == "BodyText" and entry[1].lower().startswith("section")
            ],
            key=lambda e: _natural_section_sort_key(e[1]),
        )

        for sec_entry in sections:
            try:
                raw_sec = ole.openstream(sec_entry).read()
                if is_compressed:
                    try:
                        stream = zlib.decompress(raw_sec, -15)
                    except zlib.error:
                        stream = zlib.decompress(raw_sec)
                else:
                    stream = raw_sec
            except Exception:
                continue

            if len(stream) > MAX_UNZIPPED_BYTES:
                raise ValueError("HWP 섹션 압축 해제 크기가 보안 상한(50MB)을 초과했습니다.")

            offset = 0
            slen = len(stream)
            while offset + 4 <= slen:
                rec_hdr = struct.unpack_from("<I", stream, offset)[0]
                offset += 4
                tag_id = rec_hdr & 0x3FF
                rec_size = (rec_hdr >> 20) & 0xFFF
                if rec_size == 0xFFF:
                    if offset + 4 > slen:
                        break
                    rec_size = struct.unpack_from("<I", stream, offset)[0]
                    offset += 4
                if offset + rec_size > slen:
                    break
                payload = stream[offset : offset + rec_size]
                offset += rec_size
                if tag_id == 67:  # HWPTAG_PARA_TEXT
                    line = _decode_hwp_para_text(payload)
                    if len(line) >= 2:
                        paragraphs.append(line)
                        char_count += len(line) + 1
                        if char_count >= max_chars:
                            break
            if char_count >= max_chars:
                break

        # 3. BodyText 추출 실패 시 PrvText(UTF-16LE 미리보기) 보조 추출
        if not paragraphs and ole.exists("PrvText"):
            try:
                prv_raw = ole.openstream("PrvText").read()
                prv_txt = prv_raw.decode("utf-16le", errors="ignore").replace("\x00", "")
                prv_txt = re.sub(r"\r\n?", "\n", prv_txt).strip()
                if prv_txt:
                    paragraphs.append(prv_txt)
            except Exception:
                pass

    deduped: list[str] = []
    for p in paragraphs:
        if not deduped or deduped[-1] != p:
            deduped.append(p)
    return "\n".join(deduped).strip()[:max_chars]


def extract_text_from_docx_bytes(raw_bytes: bytes, max_chars: int = 15000) -> str:
    """python-docx로 DOCX 첨부 공문서의 문단과 표 텍스트를 추출합니다."""
    if not raw_bytes:
        return ""
    bio = io.BytesIO(raw_bytes)
    if not zipfile.is_zipfile(bio):
        raise ValueError("유효한 DOCX(ZIP) 형식이 아닙니다.")
    bio.seek(0)
    with zipfile.ZipFile(bio, "r") as zf:
        total_unzipped = sum(info.file_size for info in zf.infolist())
        if total_unzipped > MAX_UNZIPPED_BYTES:
            raise ValueError("DOCX 압축 해제 크기가 보안 상한(50MB)을 초과했습니다.")

    from docx import Document

    doc = Document(io.BytesIO(raw_bytes))
    lines: list[str] = []
    char_count = 0
    for p in doc.paragraphs:
        t = re.sub(r"\s+", " ", p.text or "").strip()
        if len(t) >= 2:
            lines.append(t)
            char_count += len(t) + 1
            if char_count >= max_chars:
                break
    if char_count < max_chars:
        for tbl in doc.tables:
            for row in tbl.rows:
                cells = [re.sub(r"\s+", " ", c.text or "").strip() for c in row.cells]
                cells = [c for c in cells if c]
                if cells:
                    rline = " | ".join(cells)
                    lines.append(rline)
                    char_count += len(rline) + 1
                    if char_count >= max_chars:
                        break
            if char_count >= max_chars:
                break
    return "\n".join(lines).strip()[:max_chars]


def extract_text_from_pdf_bytes(raw_bytes: bytes, max_pages: int = 12, max_chars: int = 15000) -> str:
    """pypdf를 사용해 PDF 앞부분(최대 12페이지)에서 본문 텍스트를 안전하게 추출합니다."""
    if not raw_bytes:
        return ""
    try:
        from pypdf import PdfReader
    except ImportError as exc:
        raise RuntimeError("pypdf 패키지가 설치되어 있지 않습니다.") from exc

    reader = PdfReader(io.BytesIO(raw_bytes))
    if reader.is_encrypted:
        try:
            reader.decrypt("")
        except Exception as exc:
            raise ValueError("암호화된 PDF는 추출할 수 없습니다.") from exc

    chunks: list[str] = []
    char_count = 0
    for page in reader.pages[:max_pages]:
        page_txt = page.extract_text() or ""
        cleaned = re.sub(r"[ \t]+", " ", page_txt)
        cleaned = re.sub(r"\n{3,}", "\n\n", cleaned).strip()
        if cleaned:
            chunks.append(cleaned)
            char_count += len(cleaned) + 2
            if char_count >= max_chars:
                break

    return "\n\n".join(chunks).strip()[:max_chars]


def _sniff_extension_from_bytes(raw_bytes: bytes) -> str:
    """파일 매직 바이트 및 ZIP 내부 엔트리로 실제 문서 형식을 정확히 판별합니다."""
    if not raw_bytes:
        return ""
    if raw_bytes.startswith(b"%PDF"):
        return ".pdf"
    if raw_bytes.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        return ".hwp"
    if raw_bytes.startswith(b"PK\x03\x04"):
        try:
            with zipfile.ZipFile(io.BytesIO(raw_bytes), "r") as zf:
                names = set(zf.namelist())
                if "word/document.xml" in names:
                    return ".docx"
                if any("section" in n.lower() and n.lower().endswith(".xml") for n in names) or (
                    "mimetype" in names and b"hwp" in zf.read("mimetype").lower()
                ):
                    return ".hwpx"
        except Exception:
            pass
    return ""


def fetch_and_extract_attachment(
    url: str,
    filename: Optional[str] = None,
    timeout: int = DEFAULT_TIMEOUT,
    max_chars: int = 15000,
    referer: Optional[str] = None,
    cookies: Any = None,
) -> dict[str, Any]:
    """
    공식 기관 첨부파일(.hwpx / .pdf / .hwp / .docx)을 안전하게 내려받아 텍스트를 추출합니다.
    실패하더라도 예외를 전파하지 않고 상태('parsed'|'failed'|'skipped')와 사유를 반환합니다.
    """
    if not is_attachment_parsing_enabled():
        return {"status": "skipped", "text": "", "error": "attachment parsing disabled", "ext": ""}
    if not url:
        return {"status": "skipped", "text": "", "error": "empty url", "ext": ""}
    if not is_allowed_attachment_url(url):
        return {"status": "skipped", "text": "", "error": "domain not in official whitelist", "ext": ""}

    parsed_host = urllib.parse.urlsplit(url.strip()).hostname or ""
    if not is_host_resolving_to_public_ip(parsed_host):
        return {"status": "skipped", "text": "", "error": "host resolved to non-public IP", "ext": ""}

    ext_hint = detect_attachment_extension(url=url, filename=filename)
    supported_exts = (".hwpx", ".pdf", ".hwp", ".docx")
    if ext_hint and ext_hint not in supported_exts:
        return {"status": "skipped", "text": "", "error": f"unsupported extension: {ext_hint}", "ext": ext_hint}

    headers = dict(DOWNLOAD_HEADERS)
    if referer:
        headers["Referer"] = referer
    else:
        sp = urllib.parse.urlsplit(url)
        headers["Referer"] = f"{sp.scheme}://{sp.netloc}/"

    try:
        with requests.get(
            url,
            headers=headers,
            cookies=cookies,
            timeout=timeout,
            stream=True,
            verify=False,
            allow_redirects=True,
        ) as resp:
            if resp.status_code != 200:
                return {
                    "status": "failed",
                    "text": "",
                    "error": f"HTTP {resp.status_code}",
                    "ext": ext_hint,
                }
            # 리다이렉트 최종 URL도 허용 도메인 & 공개 IP 재검증 (SSRF 우회 방지)
            if resp.url:
                if not is_allowed_attachment_url(resp.url):
                    return {
                        "status": "skipped",
                        "text": "",
                        "error": "redirected outside allowed domains",
                        "ext": ext_hint,
                    }
                redir_host = urllib.parse.urlsplit(resp.url).hostname or ""
                if not is_host_resolving_to_public_ip(redir_host):
                    return {
                        "status": "skipped",
                        "text": "",
                        "error": "redirected to non-public IP",
                        "ext": ext_hint,
                    }

            cl_header = resp.headers.get("Content-Length")
            if cl_header and cl_header.isdigit() and int(cl_header) > MAX_DOWNLOAD_BYTES:
                return {
                    "status": "skipped",
                    "text": "",
                    "error": f"file exceeds {MAX_DOWNLOAD_BYTES // (1024 * 1024)}MB limit",
                    "ext": ext_hint,
                }

            ct = resp.headers.get("Content-Type", "")
            cd = resp.headers.get("Content-Disposition", "")
            # HTML 에러 페이지가 200으로 내려오는 한국 관공서 다운로드 오류 방지
            if "text/html" in ct.lower() and not ext_hint:
                return {
                    "status": "failed",
                    "text": "",
                    "error": "server returned HTML instead of attachment",
                    "ext": "",
                }

            ext = detect_attachment_extension(
                url=resp.url or url,
                filename=filename,
                content_type=ct,
                content_disposition=cd,
            ) or ext_hint

            buf = bytearray()
            for chunk in resp.iter_content(chunk_size=65536):
                if not chunk:
                    continue
                buf.extend(chunk)
                if len(buf) > MAX_DOWNLOAD_BYTES:
                    return {
                        "status": "skipped",
                        "text": "",
                        "error": f"stream exceeded {MAX_DOWNLOAD_BYTES // (1024 * 1024)}MB limit",
                        "ext": ext,
                    }
            raw_bytes = bytes(buf)

        # 시그니처 매직 바이트 보정 (잘못된 확장자/헤더 보완)
        sniffed = _sniff_extension_from_bytes(raw_bytes)
        if sniffed:
            ext = sniffed

        if ext == ".hwpx":
            extracted = extract_text_from_hwpx_bytes(raw_bytes, max_chars=max_chars)
        elif ext == ".pdf":
            extracted = extract_text_from_pdf_bytes(raw_bytes, max_chars=max_chars)
        elif ext == ".hwp":
            extracted = extract_text_from_hwp_bytes(raw_bytes, max_chars=max_chars)
        elif ext == ".docx":
            extracted = extract_text_from_docx_bytes(raw_bytes, max_chars=max_chars)
        else:
            return {
                "status": "skipped",
                "text": "",
                "error": f"unsupported content type ({ct or ext or 'unknown'})",
                "ext": ext,
            }

        if len(extracted.strip()) < 20:
            return {
                "status": "failed",
                "text": "",
                "error": "extracted text too short (possible scanned image)",
                "ext": ext,
            }

        return {"status": "parsed", "text": extracted, "error": None, "ext": ext}
    except Exception as exc:
        return {"status": "failed", "text": "", "error": str(exc), "ext": ext_hint}


# =============================================================================
# HTML 본문 정밀 추출 및 한국어 게시일 파싱 유틸
# =============================================================================
_DATE_PATTERNS = [
    re.compile(r"(20\d{2})[.\-/년]\s*(\d{1,2})[.\-/월]\s*(\d{1,2})"),
]

_HTML_BODY_SELECTORS = (
    # 한국 교육부 · 시도교육청 eGovFrame 게시판 본문 영역
    ".nttCn",
    ".ntt_cn",
    ".bv_txt",
    ".board_view_con",
    ".board_view .con",
    ".board_view .content",
    ".board_view .txt",
    ".board_view_txt",
    ".board_txt",
    ".bbs_view .con",
    ".bbs_view_cont",
    ".bbs_cn",
    ".bbs_cont",
    ".view_cont",
    ".view_con",
    ".view_txt",
    ".view_body",
    ".viewContent",
    ".view-content",
    ".bd_view_cont",
    ".bd_view",
    ".txt_box",
    "td.ntt_cn",
    "td.con",
    # 한국 교육 전문언론 · 정책브리핑 본문 영역
    "#article-view-content-div",
    ".article-view-content-div",
    ".article_body",
    ".article-body",
    ".news_view",
    ".view_article",
    "#content_body",
    ".subCnt",
    "article",
    "main",
)

_HTML_LINE_NOISE = (
    "이전글", "다음글", "목록으로", "조회수", "첨부파일", "다운로드",
    "미리보기", "공공누리", "저작권", "개인정보처리방침", "만족도 조사",
    "본문 바로가기", "직장어린이집 설치의무", "위반사실의 공표",
    "영유아보육법 제49조", "무단 전재 및 재배포 금지", "기자 구독",
    "기사 스크랩", "프린트하기", "이메일로 보내기", "SNS 공유",
)


def parse_korean_date(
    text: Optional[str],
    *,
    allow_future: bool = False,
) -> Optional[datetime.datetime]:
    """'2026.12.15', '2026-12-15', '2026년 12월 15일' 등 한국어 날짜 문자열을 datetime으로 파싱."""
    if not text:
        return None
    max_valid_dt = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None) + datetime.timedelta(days=1)
    for pat in _DATE_PATTERNS:
        for m in pat.finditer(text):
            try:
                year, month, day = int(m.group(1)), int(m.group(2)), int(m.group(3))
                if 2018 <= year <= 2035 and 1 <= month <= 12 and 1 <= day <= 31:
                    parsed = datetime.datetime(year, month, day)
                    if not allow_future and parsed > max_valid_dt:
                        continue
                    return parsed
            except ValueError:
                continue
    return None


def _clean_extracted_text(text: str, title: str = "") -> str:
    """추출된 본문에서 반복 배너·안내문·제목 중복 줄을 정제합니다."""
    if not text:
        return ""
    title_norm = re.sub(r"\s+", "", title or "")
    lines: list[str] = []
    for raw_line in text.splitlines():
        s = re.sub(r"\s+", " ", raw_line).strip()
        if len(s) < 10:
            continue
        if any(noise in s for noise in _HTML_LINE_NOISE):
            continue
        s_norm = re.sub(r"\s+", "", s)
        if title_norm and s_norm == title_norm:
            continue
        if s not in lines:
            lines.append(s)
    return "\n\n".join(lines).strip()


def _extract_jsonld_article_body(soup: BeautifulSoup) -> str:
    """HTML의 JSON-LD (NewsArticle / Article)에서 articleBody를 보조 추출합니다."""
    for script in soup.select('script[type="application/ld+json"]'):
        raw = (script.string or script.get_text() or "").strip()
        if not raw:
            continue
        try:
            data = json.loads(raw)
        except Exception:
            continue
        items = data if isinstance(data, list) else [data]
        for obj in items:
            if not isinstance(obj, dict):
                continue
            body = obj.get("articleBody") or obj.get("description")
            if isinstance(body, str) and len(body.strip()) >= 80:
                return body.strip()
            graph = obj.get("@graph")
            if isinstance(graph, list):
                for g in graph:
                    if isinstance(g, dict):
                        gb = g.get("articleBody") or g.get("description")
                        if isinstance(gb, str) and len(gb.strip()) >= 80:
                            return gb.strip()
    return ""


def extract_article_body_from_html(
    html_text: str,
    title: str = "",
    max_chars: int = 8000,
) -> str:
    """
    한국 정부/시도교육청 보도자료·언론·해외 기관 상세 페이지 HTML에서 네비게이션·배너를 제거하고
    순수 본문 텍스트만 다단계로 추출합니다.
    1) 한국 행정·언론 전용 본문 셀렉터(BeautifulSoup)
    2) trafilatura 본문 추출기 (한국어/영문 기사 정밀 추출)
    3) JSON-LD articleBody & 테이블 본문 셀 폴백
    """
    if not html_text:
        return ""

    soup = BeautifulSoup(html_text, "html.parser")
    # JSON-LD는 script 태그 제거 전에 먼저 추출
    jsonld_body = _clean_extracted_text(_extract_jsonld_article_body(soup), title=title)

    for tag in soup.select(
        "script, style, nav, header, footer, aside, noscript, iframe, form, "
        ".skip, .gnb, .lnb, .snb, .breadcrumb, .location, .btn_area, .board_btn, "
        ".prev_next, .related_news, .share_box, .sns_box, .comment_box"
    ):
        tag.decompose()

    # 1) BeautifulSoup 특화 본문 셀렉터 탐색
    best_bs = ""
    for sel in _HTML_BODY_SELECTORS:
        el = soup.select_one(sel)
        if el is None:
            continue
        candidate = _clean_extracted_text(el.get_text(separator="\n", strip=True), title=title)
        if len(candidate) > len(best_bs):
            best_bs = candidate
        if len(best_bs) >= 280 and sel not in (".subCnt", "article", "main"):
            break

    # 테이블 기반 구형 관공서 게시판 본문 셀 보조 탐색
    if len(best_bs) < 160:
        for td in soup.select("table td"):
            candidate = _clean_extracted_text(td.get_text(separator="\n", strip=True), title=title)
            if len(candidate) > len(best_bs) and len(candidate) >= 80:
                best_bs = candidate

    # 2) trafilatura 본문 추출 시도 (특히 언론사·해외 기관 기사에서 강력)
    traf_text = ""
    try:
        import trafilatura  # type: ignore

        raw_traf = trafilatura.extract(
            html_text,
            include_comments=False,
            include_tables=True,
            favor_precision=False,
            deduplicate=True,
        )
        if raw_traf:
            traf_text = _clean_extracted_text(raw_traf, title=title)
    except Exception:
        pass

    # 가장 풍부하고 깨끗한 추출 결과 선택 (BS 특화 셀렉터 vs trafilatura vs JSON-LD)
    candidates = [c for c in (best_bs, traf_text, jsonld_body) if c]
    if not candidates:
        # 최후 수단: meta description
        meta_desc = soup.select_one('meta[property="og:description"], meta[name="description"]')
        if meta_desc and meta_desc.get("content"):
            cand = _clean_extracted_text(str(meta_desc.get("content")), title=title)
            if len(cand) >= 40:
                return cand[:max_chars]
        return ""

    # trafilatura 결과가 BS보다 1.3배 이상 풍부하면 trafilatura 채택, 아니면 BS 우선
    chosen = max(candidates, key=len)
    if best_bs and len(best_bs) >= 200 and len(chosen) < len(best_bs) * 1.25:
        chosen = best_bs

    return chosen[:max_chars]


# =============================================================================
# 교차 출처 동일 정책 스토리 그룹핑 (Policy Story Clustering)
# =============================================================================
_ORG_PREFIX_RE = re.compile(
    r"^(?:\[[^\]]{1,30}\]\s*|[가-힣]{2,12}(?:시|도|광역시|특별시|특별자치시|특별자치도)?(?:교육청|교육부|평가원|개발원)\s*[,·:\-]\s*)"
)


def normalize_title_for_story(title: str) -> str:
    """기관 접두어·따옴표·괄호·언론사 꼬리표를 제거해 제목 비교용 정규화 문자열을 만듭니다."""
    if not title:
        return ""
    s = title.strip()
    s = re.sub(r"\s+[-–—]\s+[가-힣A-Za-z0-9\s\.&]{2,24}$", "", s)
    s = _ORG_PREFIX_RE.sub("", s)
    s = re.sub(r"[「」『』\[\]\(\)<>“”\"'‘’·ㆍ,.:;!?~\-—–]", " ", s)
    s = re.sub(r"\s+", " ", s).strip().lower()
    return s


def compute_story_tokens(title: str) -> set[str]:
    norm = normalize_title_for_story(title)
    tokens = re.findall(r"[가-힣]{2,}|[a-z0-9]{3,}", norm)
    stop = {"교육부", "교육청", "보도자료", "발표", "추진", "운영", "개최", "실시", "마련", "강화", "확대", "지원", "안내"}
    return {t for t in tokens if t not in stop}


def make_story_group_id(title: str) -> str:
    norm = normalize_title_for_story(title) or (title or "").strip().lower()
    return "sg_" + hashlib.sha1(norm.encode("utf-8")).hexdigest()[:12]


def find_matching_story_group(
    title: str,
    recent_candidates: Iterable[tuple[str, Optional[str]]],
    jaccard_threshold: float = 0.62,
) -> Optional[str]:
    """
    최근 7일 내 기저장된 문서들 (title, story_group_id) 중에서
    동일 정책 보도자료/기사로 판단되는 스토리 그룹 ID를 탐색합니다.
    """
    norm_new = normalize_title_for_story(title)
    toks_new = compute_story_tokens(title)
    if not norm_new or len(toks_new) < 2:
        return None

    best_score = 0.0
    best_group: Optional[str] = None
    for cand_title, cand_gid in recent_candidates:
        if not cand_title:
            continue
        norm_cand = normalize_title_for_story(cand_title)
        if norm_new == norm_cand:
            return cand_gid or make_story_group_id(cand_title)
        toks_cand = compute_story_tokens(cand_title)
        if len(toks_cand) < 2:
            continue
        inter = len(toks_new & toks_cand)
        if inter < 2:
            continue
        union = len(toks_new | toks_cand)
        score = inter / union if union > 0 else 0.0
        if score >= jaccard_threshold and score > best_score:
            best_score = score
            best_group = cand_gid or make_story_group_id(cand_title)
    return best_group
