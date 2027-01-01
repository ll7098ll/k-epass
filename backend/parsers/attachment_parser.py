"""
K-EPASS 첨부 공문서(.hwpx / .pdf) 자동 텍스트 추출, HTML 본문 정밀 추출 및 교차 출처 스토리 그룹핑 모듈.

보안 및 안정성 가드레일 (Pre-Mortem #2):
- 허용된 공식 도메인 화이트리스트(*.go.kr, *.gbe.kr, *.kr, arxiv.org, oecd.org, unesco.org 등)만 다운로드
- 사설 IP / 루프백 주소 / 비 HTTP(S) 스킴 차단 (SSRF 방어)
- 다운로드 크기 상한 15MB, 스트리밍 타임아웃 8초
- HWPX(ZIP) 압축 해제 총량 상한 50MB (Zip Bomb 방어)
- 환경변수 KEPASS_ENABLE_ATTACHMENT_PARSE=0 으로 즉시 비활성화 가능
"""

from __future__ import annotations

import datetime
import hashlib
import io
import ipaddress
import os
import re
import urllib.parse
import xml.etree.ElementTree as ET
import zipfile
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
)

DOWNLOAD_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
    ),
    "Accept": "*/*",
}


def is_attachment_parsing_enabled() -> bool:
    return os.getenv("KEPASS_ENABLE_ATTACHMENT_PARSE", "1") != "0"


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
    """URL, 파일명, 응답 헤더에서 첨부파일 확장자(.hwpx / .pdf / .hwp 등)를 판별합니다."""
    candidates = [
        filename or "",
        content_disposition or "",
        urllib.parse.urlsplit(url or "").path,
        url or "",
    ]
    joined = " ".join(candidates).lower()
    for ext in (".hwpx", ".pdf", ".hwp", ".docx", ".xlsx"):
        if ext in joined:
            return ext
    ct = (content_type or "").lower()
    if "application/pdf" in ct:
        return ".pdf"
    if "hwpx" in ct or "hwp+zip" in ct:
        return ".hwpx"
    return ""


def _natural_section_sort_key(name: str) -> tuple[int, str]:
    m = re.search(r"section(\d+)\.xml$", name, re.IGNORECASE)
    return (int(m.group(1)) if m else 9999, name)


def extract_text_from_hwpx_bytes(raw_bytes: bytes, max_chars: int = 8000) -> str:
    """
    순수 Python 표준 라이브러리(zipfile + ElementTree)로 HWPX(OWPML) 문서에서
    문단 및 표 텍스트를 안전하게 추출합니다.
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
            # 일부 변형 HWPX: Contents/ 아래 모든 section*.xml 탐색
            section_names = sorted(
                [
                    info.filename
                    for info in infos
                    if "section" in info.filename.lower() and info.filename.lower().endswith(".xml")
                ],
                key=_natural_section_sort_key,
            )

        char_count = 0
        for sec_name in section_names:
            xml_bytes = zf.read(sec_name)
            root = ET.fromstring(xml_bytes)

            # OWPML 문단(<hp:p>) 단위로 내부 <hp:t> 텍스트를 결합
            for elem in root.iter():
                tag_local = elem.tag.rsplit("}", 1)[-1].lower()
                if tag_local == "p":
                    parts: list[str] = []
                    for sub in elem.iter():
                        sub_local = sub.tag.rsplit("}", 1)[-1].lower()
                        if sub_local == "t" and sub.text:
                            parts.append(sub.text)
                    line = re.sub(r"\s+", " ", "".join(parts)).strip()
                    if len(line) >= 2:
                        paragraphs.append(line)
                        char_count += len(line) + 1
                        if char_count >= max_chars:
                            break
            if char_count >= max_chars:
                break

    # 연속 중복 줄 정리
    deduped: list[str] = []
    for p in paragraphs:
        if not deduped or deduped[-1] != p:
            deduped.append(p)
    result = "\n".join(deduped).strip()
    return result[:max_chars]


def extract_text_from_pdf_bytes(raw_bytes: bytes, max_pages: int = 6, max_chars: int = 8000) -> str:
    """pypdf를 사용해 PDF 앞부분(최대 6페이지)에서 본문 텍스트를 안전하게 추출합니다."""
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


def fetch_and_extract_attachment(
    url: str,
    filename: Optional[str] = None,
    timeout: int = DEFAULT_TIMEOUT,
    max_chars: int = 8000,
) -> dict[str, Any]:
    """
    공식 기관 첨부파일(.hwpx / .pdf)을 안전하게 내려받아 텍스트를 추출합니다.
    실패하더라도 예외를 전파하지 않고 상태('parsed'|'failed'|'skipped')와 사유를 반환합니다.
    """
    if not is_attachment_parsing_enabled():
        return {"status": "skipped", "text": "", "error": "attachment parsing disabled", "ext": ""}
    if not url:
        return {"status": "skipped", "text": "", "error": "empty url", "ext": ""}
    if not is_allowed_attachment_url(url):
        return {"status": "skipped", "text": "", "error": "domain not in official whitelist", "ext": ""}

    ext_hint = detect_attachment_extension(url=url, filename=filename)
    if ext_hint and ext_hint not in (".hwpx", ".pdf"):
        return {"status": "skipped", "text": "", "error": f"unsupported extension: {ext_hint}", "ext": ext_hint}

    try:
        with requests.get(
            url,
            headers=DOWNLOAD_HEADERS,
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
            # 리다이렉트 최종 URL도 허용 도메인 재검증 (SSRF 우회 방지)
            if resp.url and not is_allowed_attachment_url(resp.url):
                return {
                    "status": "skipped",
                    "text": "",
                    "error": "redirected outside allowed domains",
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

        # 시그니처 매직 바이트 보정
        if not ext:
            if raw_bytes.startswith(b"%PDF"):
                ext = ".pdf"
            elif raw_bytes.startswith(b"PK\x03\x04"):
                ext = ".hwpx"

        if ext == ".hwpx":
            extracted = extract_text_from_hwpx_bytes(raw_bytes, max_chars=max_chars)
        elif ext == ".pdf":
            extracted = extract_text_from_pdf_bytes(raw_bytes, max_chars=max_chars)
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
    ".nttCn",
    ".view_cont",
    ".view_con",
    ".board_view .con",
    ".board_view .content",
    ".bbs_view .con",
    ".bbs_view_cont",
    ".subCnt",
    ".bd_view_cont",
    ".bd_view",
    ".view_body",
    "td.ntt_cn",
    "td.con",
    "article",
    "main",
)


def parse_korean_date(
    text: Optional[str],
    *,
    allow_future: bool = False,
) -> Optional[datetime.datetime]:
    """'2026.12.15', '2026-12-15', '2026년 12월 15일' 등 한국어 날짜 문자열을 datetime으로 파싱."""
    if not text:
        return None
    # KST(+9)와 UTC 시차 및 약간의 시계 오차를 고려해 기본 모드에서는 +1일 초과 미래 날짜를 제외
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


def extract_article_body_from_html(
    html_text: str,
    title: str = "",
    max_chars: int = 3500,
) -> str:
    """
    한국 정부/시도교육청 보도자료 상세 페이지 HTML에서 네비게이션·배너를 제거하고
    순수 본문 텍스트만 추출합니다. trafilatura가 설치된 경우 우선 활용합니다.
    """
    if not html_text:
        return ""

    # 1) 선택적 trafilatura 우선 시도
    try:
        import trafilatura  # type: ignore

        extracted = trafilatura.extract(
            html_text,
            include_comments=False,
            include_tables=True,
            favor_precision=False,
        )
        if extracted and len(extracted.strip()) >= 80:
            return extracted.strip()[:max_chars]
    except Exception:
        pass

    # 2) BeautifulSoup 기반 한국 행정 게시판 특화 추출기
    soup = BeautifulSoup(html_text, "html.parser")
    for tag in soup.select("script, style, nav, header, footer, aside, noscript, .skip, .gnb, .lnb, .snb"):
        tag.decompose()

    title_norm = re.sub(r"\s+", "", title or "")

    def _clean_block(el) -> str:
        raw = el.get_text(separator="\n", strip=True)
        lines: list[str] = []
        for line in raw.splitlines():
            s = re.sub(r"\s+", " ", line).strip()
            if len(s) < 12:
                continue
            if any(
                noise in s
                for noise in (
                    "이전글", "다음글", "목록으로", "조회수", "첨부파일", "다운로드",
                    "미리보기", "공공누리", "저작권", "개인정보처리방침", "만족도 조사",
                    "본문 바로가기", "직장어린이집 설치의무", "위반사실의 공표",
                )
            ):
                continue
            s_norm = re.sub(r"\s+", "", s)
            if title_norm and s_norm == title_norm:
                continue
            if s not in lines:
                lines.append(s)
        return "\n\n".join(lines).strip()

    best = ""
    for sel in _HTML_BODY_SELECTORS:
        el = soup.select_one(sel)
        if el is None:
            continue
        candidate = _clean_block(el)
        if len(candidate) >= 60:
            best = candidate
            break
        if len(candidate) > len(best):
            best = candidate

    # 테이블 기반 구형 게시판(예: td colspan="4" 본문 셀) 보조 추출
    if len(best) < 60:
        for td in soup.select("table td"):
            candidate = _clean_block(td)
            if len(candidate) > len(best) and len(candidate) >= 60:
                best = candidate

    return best[:max_chars]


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
