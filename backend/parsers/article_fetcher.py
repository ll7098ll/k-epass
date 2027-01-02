"""
K-EPASS 범용 원문 추출 및 Google News URL 해석 모듈 (v3.5).

기능:
1. Google News RSS 래퍼 URL(news.google.com/rss/articles/...)에서 실제 원문 URL(canonical_url) 안전 해석
2. 영국 gov.uk Content API 직접 JSON 원문 추출
3. SSRF·DNS 리바인딩 방어 하의 다단계 HTML 원문 + 첨부 공문서 링크 추출
4. 민간 교육언론(doc_type="media") 저작권 존중 정책: 분석용 본문 발췌 상한 적용 + 원문 링크 유지
5. 페이월·로그인·봇차단 페이지 비우회 원칙 준수 (투명하게 partial/stub 상태 기록)
"""

from __future__ import annotations

import base64
import datetime
import ipaddress
import os
import re
import urllib.parse
from typing import Any, Optional

import requests
import urllib3
from bs4 import BeautifulSoup

from parsers.attachment_parser import (
    extract_article_body_from_html,
    is_allowed_attachment_url,
    is_host_resolving_to_public_ip,
    parse_korean_date,
)

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

MAX_ARTICLE_BYTES = 5 * 1024 * 1024  # 5 MB
ARTICLE_TIMEOUT = 8
MEDIA_EXCERPT_MAX_CHARS = 1200  # 민간 언론사 저작권 존중 발췌 상한
OFFICIAL_BODY_MAX_CHARS = 8000  # 공공기관·연구·입법·학술 원문 상한

BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7",
}

_PAYWALL_OR_BOT_MARKERS = (
    "verify you are human",
    "cf-browser-verification",
    "attention required! | cloudflare",
    "please enable javascript and cookies to continue",
    "유료회원 전용",
    "구독자 전용 기사",
    "로그인 후 전체 기사",
    "consent.google.com",
    "unusual traffic from your computer",
)

# 첨부 공문서 우선순위 (보도자료 원문 문서 > 이미지 제외)
_DOC_EXT_PRIORITY = {
    ".hwpx": 1,
    ".pdf": 2,
    ".hwp": 3,
    ".docx": 4,
}
_IGNORED_EXTS = (".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg", ".mp4", ".avi", ".zip")


def is_fulltext_fetch_enabled() -> bool:
    return os.getenv("KEPASS_ENABLE_FULLTEXT_FETCH", "1") != "0"


def is_safe_public_url(url: str, *, resolve_dns: bool = True) -> bool:
    """임의 외부 기사 URL 요청 전 SSRF·사설망·메타데이터 IP·DNS 리바인딩을 차단합니다."""
    if not url or not isinstance(url, str):
        return False
    try:
        parsed = urllib.parse.urlsplit(url.strip())
    except Exception:
        return False
    if parsed.scheme not in ("http", "https"):
        return False
    host = (parsed.hostname or "").lower().strip(".")
    if not host or host in ("localhost", "localhost.localdomain"):
        return False
    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass
    if resolve_dns and not is_host_resolving_to_public_ip(host):
        return False
    return True


def _decode_legacy_google_news_token(url: str) -> Optional[str]:
    """
    구형 Google News RSS articles 토큰(base64 protobuf 내 평문 http(s) URL 포함)을
    네트워크 요청 없이 즉시 디코딩합니다.
    """
    try:
        parsed = urllib.parse.urlsplit(url)
        if "news.google.com" not in (parsed.hostname or "").lower():
            return None
        parts = [p for p in parsed.path.split("/") if p]
        if len(parts) < 2 or parts[-2] not in ("articles", "read"):
            return None
        token = parts[-1]
        padded = token + "=" * (-len(token) % 4)
        decoded = base64.urlsafe_b64decode(padded.encode("ascii"))
        # protobuf payload 내부에 평문 URL(http:// 또는 https://)이 있는 구형 형식 추출
        m = re.search(rb"https?://[A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]{8,500}", decoded)
        if m:
            candidate = m.group(0).decode("utf-8", errors="ignore")
            # 뒤쪽 protobuf 제어 바이트 제거
            candidate = re.split(r"[\x00-\x1f\"'<>]", candidate)[0].strip()
            if candidate.startswith(("http://", "https://")) and "news.google.com" not in candidate:
                return candidate
    except Exception:
        return None
    return None


def resolve_google_news_url(gnews_url: str, timeout: int = 6) -> str:
    """
    Google News RSS 래퍼 URL을 실제 원문 기사 URL로 안전하게 해석합니다.
    봇 차단/동의 화면이 나오면 우회하지 않고 원본 URL을 그대로 반환합니다.
    """
    if not gnews_url or "news.google.com" not in gnews_url:
        return gnews_url

    # 1단계: 무네트워크 base64 디코딩 시도
    decoded = _decode_legacy_google_news_token(gnews_url)
    if decoded and is_safe_public_url(decoded, resolve_dns=False):
        return decoded

    # 2단계: 표준 HTTP 리다이렉트 추적 (동의/봇 체크 시 즉시 중단)
    try:
        resp = requests.get(
            gnews_url,
            headers=BROWSER_HEADERS,
            timeout=timeout,
            allow_redirects=True,
            verify=False,
        )
        final_url = resp.url or gnews_url
        if final_url and "news.google.com" not in final_url and "consent.google.com" not in final_url:
            if is_safe_public_url(final_url, resolve_dns=False):
                return final_url

        # HTML 내 표준 리다이렉트 링크(meta refresh / rel=nofollow 기사 링크) 확인
        if resp.status_code == 200 and resp.text:
            low = resp.text[:4000].lower()
            if any(m in low for m in _PAYWALL_OR_BOT_MARKERS):
                return gnews_url
            soup = BeautifulSoup(resp.text, "html.parser")
            meta_ref = soup.select_one('meta[http-equiv="refresh" i]')
            if meta_ref and meta_ref.get("content"):
                m = re.search(r"url=(https?://[^\s;'\"]+)", str(meta_ref["content"]), re.IGNORECASE)
                if m and "news.google.com" not in m.group(1):
                    return m.group(1)
            for a in soup.select('a[href^="http"]'):
                href = (a.get("href") or "").strip()
                if (
                    href
                    and "google.com" not in href
                    and "gstatic.com" not in href
                    and is_safe_public_url(href, resolve_dns=False)
                ):
                    return href
    except Exception:
        pass
    return gnews_url


def extract_attachment_links_from_html(
    html_text: str,
    page_url: str,
) -> tuple[Optional[str], Optional[str]]:
    """
    한국 교육부·시도교육청·공공기관 상세 페이지 HTML에서 가장 우선순위가 높은
    공문서 첨부파일(.hwpx > .pdf > .hwp > .docx) URL과 파일명을 추출합니다.
    표준 href 링크뿐 아니라 eGovFrame onclick 핸들러도 보조 해석합니다.
    """
    if not html_text or not page_url:
        return None, None

    soup = BeautifulSoup(html_text, "html.parser")
    parsed_page = urllib.parse.urlsplit(page_url)
    origin = f"{parsed_page.scheme}://{parsed_page.netloc}/"

    candidates: list[tuple[int, str, str]] = []

    def _score_candidate(href: str, label: str) -> Optional[int]:
        combined = f"{label} {href}".lower()
        if any(combined.endswith(img) or f"{img}?" in combined for img in _IGNORED_EXTS):
            return None
        for ext, prio in _DOC_EXT_PRIORITY.items():
            if ext in combined:
                return prio
        if any(tok in href.lower() for tok in ("filedown", "nttfiledownload", "download", "atchfile")):
            return 5
        return None

    for a in soup.select("a"):
        href = (a.get("href") or "").strip()
        onclick = (a.get("onclick") or "").strip()
        label = re.sub(r"\s+", " ", a.get_text(" ", strip=True))
        if not label and a.get("title"):
            label = str(a.get("title")).strip()

        resolved_href: Optional[str] = None
        if href and not href.lower().startswith(("javascript:", "#", "mailto:")):
            if any(
                k in href.lower()
                for k in ("filedown", "nttfiledownload", "download", "atchfile", ".hwpx", ".pdf", ".hwp", ".docx")
            ):
                resolved_href = urllib.parse.urljoin(origin, href)
        elif onclick:
            # 1) onclick="...location.href='/...fileDown...'..."
            m_url = re.search(r"['\"](/[^'\"]*(?:fileDown|nttFileDownload|download|atchFile)[^'\"]*)['\"]", onclick, re.IGNORECASE)
            if m_url:
                resolved_href = urllib.parse.urljoin(origin, m_url.group(1))
            else:
                # 2) 교육부/eGovFrame 패턴: fn_egov_downFile('ATCH_001','0')
                m_egov = re.search(r"fn_egov_downFile\s*\(\s*['\"]([^'\"]+)['\"]\s*,\s*['\"]([^'\"]+)['\"]\s*\)", onclick)
                if m_egov:
                    resolved_href = urllib.parse.urljoin(
                        origin,
                        f"/cmm/fms/FileDown.do?atchFileId={urllib.parse.quote(m_egov.group(1))}&fileSn={urllib.parse.quote(m_egov.group(2))}",
                    )
                else:
                    # 3) gbe/goe/ice 공통: nttFileDownload('12345') or fileDown('12345')
                    m_seq = re.search(r"(?:fileDown|nttFileDownload|goFileDown)\s*\(\s*['\"]([A-Za-z0-9_\-]+)['\"]", onclick)
                    if m_seq and "moe.go.kr" in parsed_page.netloc.lower():
                        resolved_href = f"https://www.moe.go.kr/boardCnts/fileDown.do?fileSeq={m_seq.group(1)}"

        if not resolved_href:
            continue
        if not is_allowed_attachment_url(resolved_href):
            continue
        # 상세 페이지 자체 URL을 첨부로 오인하지 않도록 방지
        if resolved_href.rstrip("/") == page_url.rstrip("/"):
            continue
        prio = _score_candidate(resolved_href, label)
        if prio is not None:
            candidates.append((prio, resolved_href, label or os.path.basename(urllib.parse.urlsplit(resolved_href).path) or "첨부파일"))

    if not candidates:
        return None, None
    candidates.sort(key=lambda x: x[0])
    _, best_url, best_name = candidates[0]
    return best_url, best_name


def _fetch_gov_uk_content_api(url: str, timeout: int = ARTICLE_TIMEOUT) -> Optional[dict[str, Any]]:
    """영국 정부(gov.uk) 공식 Content API를 통해 DfE 정책 원문 전문을 JSON으로 직접 추출합니다."""
    parsed = urllib.parse.urlsplit(url)
    if (parsed.hostname or "").lower() not in ("www.gov.uk", "gov.uk"):
        return None
    if not parsed.path or parsed.path.startswith("/api/"):
        return None
    api_url = f"https://www.gov.uk/api/content{parsed.path}"
    try:
        r = requests.get(api_url, headers={"Accept": "application/json", **BROWSER_HEADERS}, timeout=timeout)
        if r.status_code != 200:
            return None
        data = r.json()
        details = data.get("details") or {}
        parts: list[str] = []
        desc = (data.get("description") or "").strip()
        if desc:
            parts.append(desc)
        body_html = details.get("body") or ""
        if isinstance(body_html, str) and body_html.strip():
            body_txt = BeautifulSoup(body_html, "html.parser").get_text(separator="\n", strip=True)
            body_txt = re.sub(r"\n{3,}", "\n\n", body_txt).strip()
            if body_txt:
                parts.append(body_txt)
        for doc_att in (details.get("documents") or [])[:3]:
            if isinstance(doc_att, str):
                t = BeautifulSoup(doc_att, "html.parser").get_text(" ", strip=True)
                if len(t) > 20:
                    parts.append(t)
        combined = "\n\n".join(parts).strip()
        if len(combined) >= 80:
            pub_dt = None
            raw_pub = data.get("public_updated_at") or data.get("first_published_at")
            if isinstance(raw_pub, str):
                try:
                    dt = datetime.datetime.fromisoformat(raw_pub.replace("Z", "+00:00"))
                    pub_dt = dt.astimezone(datetime.timezone.utc).replace(tzinfo=None) if dt.tzinfo else dt
                except ValueError:
                    pass
            return {
                "status": "full" if len(combined) >= 380 else "partial",
                "content": combined[:OFFICIAL_BODY_MAX_CHARS],
                "content_source": "api_full",
                "canonical_url": url,
                "published_at": pub_dt,
                "attachment_url": None,
                "attachment_name": None,
                "error": None,
            }
    except Exception:
        return None
    return None


def fetch_full_article(
    url: str,
    *,
    title: str = "",
    doc_type: str = "press",
    source_name: str = "",
    timeout: int = ARTICLE_TIMEOUT,
    cookies: Any = None,
    referer: Optional[str] = None,
) -> dict[str, Any]:
    """
    정책 원문 페이지에서 실제 URL(canonical_url), 정제된 본문, 실제 게시일, 첨부 공문서 링크를 안전하게 추출합니다.
    - 공공기관/연구/입법/학술 문서: 최대 8,000자 원문 전문 추출
    - 민간 교육언론(doc_type='media'): 저작권 준수를 위해 분석용 핵심 발췌(최대 1,200자)로 절제하고 원문 링크 보존
    - 봇 차단/페이월/로그인 장벽은 우회하지 않고 상태를 투명하게 반환합니다.
    """
    if not is_fulltext_fetch_enabled():
        return {
            "status": "stub",
            "content": "",
            "content_source": "fallback_stub",
            "canonical_url": url,
            "published_at": None,
            "attachment_url": None,
            "attachment_name": None,
            "error": "fulltext fetch disabled",
        }
    if not url:
        return {
            "status": "failed",
            "content": "",
            "content_source": "fallback_stub",
            "canonical_url": "",
            "published_at": None,
            "attachment_url": None,
            "attachment_name": None,
            "error": "empty url",
        }

    # 1. Google News 래퍼 URL 해석
    target_url = resolve_google_news_url(url, timeout=min(6, timeout)) if "news.google.com" in url else url
    if "news.google.com" in target_url:
        return {
            "status": "stub",
            "content": "",
            "content_source": "fallback_stub",
            "canonical_url": url,
            "published_at": None,
            "attachment_url": None,
            "attachment_name": None,
            "error": "google news wrapper could not be resolved",
        }

    if not is_safe_public_url(target_url, resolve_dns=True):
        return {
            "status": "failed",
            "content": "",
            "content_source": "fallback_stub",
            "canonical_url": target_url,
            "published_at": None,
            "attachment_url": None,
            "attachment_name": None,
            "error": "URL blocked by SSRF guard",
        }

    # 2. 영국 gov.uk 공식 Content API 전용 경로
    gov_uk = _fetch_gov_uk_content_api(target_url, timeout=timeout)
    if gov_uk is not None:
        return gov_uk

    # 3. HTTP 스트리밍 다운로드 (크기 상한 5MB + 리다이렉트 SSRF 재검증)
    req_headers = dict(BROWSER_HEADERS)
    if referer:
        req_headers["Referer"] = referer
    try:
        with requests.get(
            target_url,
            headers=req_headers,
            cookies=cookies,
            timeout=timeout,
            stream=True,
            verify=False,
            allow_redirects=True,
        ) as resp:
            if resp.status_code != 200:
                return {
                    "status": "failed",
                    "content": "",
                    "content_source": "fallback_stub",
                    "canonical_url": target_url,
                    "published_at": None,
                    "attachment_url": None,
                    "attachment_name": None,
                    "error": f"HTTP {resp.status_code}",
                }
            final_url = resp.url or target_url
            if final_url != target_url and not is_safe_public_url(final_url, resolve_dns=True):
                return {
                    "status": "failed",
                    "content": "",
                    "content_source": "fallback_stub",
                    "canonical_url": target_url,
                    "published_at": None,
                    "attachment_url": None,
                    "attachment_name": None,
                    "error": "redirect blocked by SSRF guard",
                }
            ct = (resp.headers.get("Content-Type") or "").lower()
            if ct and not any(k in ct for k in ("text/html", "application/xhtml", "text/plain", "xml")):
                return {
                    "status": "stub",
                    "content": "",
                    "content_source": "fallback_stub",
                    "canonical_url": final_url,
                    "published_at": None,
                    "attachment_url": final_url if is_allowed_attachment_url(final_url) else None,
                    "attachment_name": None,
                    "error": f"non-HTML content type: {ct}",
                }

            buf = bytearray()
            for chunk in resp.iter_content(chunk_size=65536):
                if not chunk:
                    continue
                buf.extend(chunk)
                if len(buf) > MAX_ARTICLE_BYTES:
                    break
            raw_bytes = bytes(buf)

            # 한국어 인코딩(EUC-KR / CP949 / UTF-8) 자동 판별
            enc = resp.encoding
            if not enc or enc.lower() == "iso-8859-1":
                enc = resp.apparent_encoding or "utf-8"
            try:
                html_text = raw_bytes.decode(enc, errors="replace")
            except LookupError:
                html_text = raw_bytes.decode("utf-8", errors="replace")
    except Exception as exc:
        return {
            "status": "failed",
            "content": "",
            "content_source": "fallback_stub",
            "canonical_url": target_url,
            "published_at": None,
            "attachment_url": None,
            "attachment_name": None,
            "error": str(exc),
        }

    # 4. 페이월/봇차단 페이지 비우회 감지
    head_low = html_text[:6000].lower()
    if any(marker in head_low for marker in _PAYWALL_OR_BOT_MARKERS):
        return {
            "status": "stub",
            "content": "",
            "content_source": "fallback_stub",
            "canonical_url": final_url,
            "published_at": None,
            "attachment_url": None,
            "attachment_name": None,
            "error": "access restricted or bot challenge page",
        }

    # 5. 본문 추출 (민간 언론은 저작권 존중 발췌 상한 적용)
    is_media = (doc_type or "").lower() == "media"
    max_len = MEDIA_EXCERPT_MAX_CHARS if is_media else OFFICIAL_BODY_MAX_CHARS
    body = extract_article_body_from_html(html_text, title=title, max_chars=max_len)

    if is_media and len(body) >= MEDIA_EXCERPT_MAX_CHARS:
        # 문장 경계에서 자연스럽게 발췌 마무리
        cut = body.rfind(".", 0, MEDIA_EXCERPT_MAX_CHARS - 20)
        if cut > 400:
            body = body[: cut + 1] + "\n\n(언론 기사 핵심 발췌 — 전체 기사는 원문 링크에서 확인하십시오.)"
        else:
            body = body[: MEDIA_EXCERPT_MAX_CHARS - 45].rstrip() + "…\n\n(언론 기사 핵심 발췌 — 전체 기사는 원문 링크에서 확인하십시오.)"

    # 6. 공식 기관 페이지일 경우 첨부 공문서 링크 및 등록일 추출
    att_url, att_name = extract_attachment_links_from_html(html_text, final_url)
    pub_dt = None
    try:
        soup = BeautifulSoup(html_text, "html.parser")
        meta_time = soup.select_one(
            'meta[property="article:published_time"], meta[name="pubdate"], meta[name="date"], time[datetime]'
        )
        if meta_time:
            val = meta_time.get("content") or meta_time.get("datetime") or meta_time.get_text(strip=True)
            pub_dt = parse_korean_date(str(val), allow_future=False)
        if pub_dt is None:
            for sel in (".date, .reg_date, .info, .view_info, .board_info", "th, td, dd, span"):
                for el in soup.select(sel)[:30]:
                    txt = el.get_text(" ", strip=True)
                    if len(txt) <= 45:
                        d = parse_korean_date(txt, allow_future=False)
                        if d is not None:
                            pub_dt = d
                            break
                if pub_dt is not None:
                    break
    except Exception:
        pass

    if len(body) >= 380:
        status = "full" if not is_media else "partial"
        c_source = "media_excerpt" if is_media else "html_body"
    elif len(body) >= 140:
        status = "partial"
        c_source = "media_excerpt" if is_media else "html_body"
    else:
        status = "stub"
        c_source = "fallback_stub"

    return {
        "status": status,
        "content": body,
        "content_source": c_source,
        "canonical_url": final_url,
        "published_at": pub_dt,
        "attachment_url": att_url,
        "attachment_name": att_name,
        "error": None,
    }
