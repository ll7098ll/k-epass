"""
워치리스트 알림 규칙 매칭, 안전한 Webhook 비동기 발송 및 맞춤 RSS 2.0 XML 생성 엔진.
"""

from __future__ import annotations

import datetime
import email.utils
import ipaddress
import threading
import urllib.parse
from typing import Any, Iterable, Optional
from xml.sax.saxutils import escape as xml_escape

import requests


def is_safe_webhook_url(url: Optional[str]) -> bool:
    """Webhook SSRF 차단: HTTPS 공개 호스트만 허용(로컬/사설 IP 차단)."""
    if not url or not isinstance(url, str):
        return False
    try:
        parsed = urllib.parse.urlsplit(url.strip())
    except Exception:
        return False
    if parsed.scheme != "https":
        return False
    host = (parsed.hostname or "").lower().strip(".")
    if not host or host in ("localhost", "localhost.localdomain"):
        return False
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
            return False
    except ValueError:
        pass
    return True


def evaluate_watch_rule(doc: Any, rule: Any) -> Optional[str]:
    """단일 문서가 워치리스트 규칙에 부합하면 매칭 사유 문자열을, 아니면 None을 반환합니다."""
    if not getattr(rule, "enabled", True):
        return None

    reasons: list[str] = []
    rule_cat = (getattr(rule, "category", None) or "전체").strip()
    if rule_cat and rule_cat != "전체":
        doc_cat = getattr(doc, "category", "") or ""
        sec_cats = getattr(doc, "secondary_categories", "") or ""
        if doc_cat != rule_cat and rule_cat not in sec_cats:
            return None
        reasons.append(f"분야:{rule_cat}")

    rule_reg = (getattr(rule, "region", None) or "전체").strip()
    if rule_reg and rule_reg != "전체":
        doc_reg = getattr(doc, "region", "") or ""
        if rule_reg == "해외":
            if not (doc_reg.startswith("해외") or doc_reg.startswith("국제기구")):
                return None
        elif rule_reg not in doc_reg:
            return None
        reasons.append(f"지역:{rule_reg}")

    rule_type = (getattr(rule, "doc_type", None) or "전체").strip()
    if rule_type and rule_type != "전체":
        if (getattr(doc, "doc_type", "press") or "press") != rule_type:
            return None
        reasons.append(f"유형:{rule_type}")

    rule_imp = (getattr(rule, "impact_level", None) or "전체").strip().upper()
    if rule_imp and rule_imp != "전체":
        if (getattr(doc, "impact_level", "MEDIUM") or "MEDIUM").upper() != rule_imp:
            return None
        reasons.append(f"영향도:{rule_imp}")

    raw_kws = (getattr(rule, "keywords", None) or "").strip()
    if raw_kws:
        kw_list = [k.strip().lower() for k in raw_kws.split(",") if k.strip()]
        if kw_list:
            hay = " ".join(
                str(getattr(doc, k, "") or "")
                for k in ("title", "translated_title", "content", "attachment_text", "keywords", "source_name")
            ).lower()
            matched_kws = [k for k in kw_list if k in hay]
            if not matched_kws:
                return None
            reasons.append("키워드:" + ",".join(matched_kws[:3]))

    return " · ".join(reasons) if reasons else "전체 정책 알림"


def dispatch_webhook_async(webhook_url: str, title: str, source_name: str, url: str, reason: str) -> bool:
    """Slack / Teams / Discord 호환 JSON 페이로드를 비차단 데몬 스레드로 전송합니다."""
    if not is_safe_webhook_url(webhook_url):
        return False
    text = f"[K-EPASS 워치리스트 알림] ({reason})\n• [{source_name}] {title}\n• 원문: {url}"
    payload = {"text": text, "content": text}

    def _send():
        try:
            requests.post(webhook_url.strip(), json=payload, timeout=5)
        except Exception as exc:
            print(f"[WatchWebhook] Delivery failed (isolated): {exc}")

    threading.Thread(target=_send, daemon=True).start()
    return True


def build_rss_xml(
    docs: Iterable[Any],
    feed_title: str = "K-EPASS 교육정책 실시간 피드",
    feed_description: str = "대한민국 교육부·16개 시도교육청·국책연구·입법·해외 학술 맞춤 교육정책 RSS",
    site_link: str = "http://127.0.0.1:8000/",
) -> str:
    """필터/워치리스트 매칭 정책 문서를 표준 RSS 2.0 XML 문자열로 직렬화합니다."""
    items_xml: list[str] = []
    for doc in docs:
        title = getattr(doc, "translated_title", None) or getattr(doc, "title", "") or "교육정책 문서"
        source = getattr(doc, "source_name", "출처 미상") or "출처 미상"
        url = getattr(doc, "url", "") or site_link
        desc = getattr(doc, "summary_3lines", None) or (getattr(doc, "content", "") or "")[:300]
        cat = getattr(doc, "category", "초중등교육") or "초중등교육"
        pub = getattr(doc, "published_at", None)
        if isinstance(pub, datetime.datetime):
            pub_utc = pub.replace(tzinfo=datetime.timezone.utc) if pub.tzinfo is None else pub.astimezone(datetime.timezone.utc)
            pub_rfc = email.utils.format_datetime(pub_utc)
        else:
            pub_rfc = email.utils.format_datetime(datetime.datetime.now(datetime.timezone.utc))

        items_xml.append(
            "    <item>\n"
            f"      <title>{xml_escape(f'[{source}] {title}')}</title>\n"
            f"      <link>{xml_escape(url)}</link>\n"
            f"      <guid isPermaLink=\"false\">kepass-doc-{getattr(doc, 'id', 0)}</guid>\n"
            f"      <category>{xml_escape(cat)}</category>\n"
            f"      <pubDate>{xml_escape(pub_rfc)}</pubDate>\n"
            f"      <description>{xml_escape(desc)}</description>\n"
            "    </item>"
        )

    now_rfc = email.utils.format_datetime(datetime.datetime.now(datetime.timezone.utc))
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<rss version="2.0">\n'
        "  <channel>\n"
        f"    <title>{xml_escape(feed_title)}</title>\n"
        f"    <link>{xml_escape(site_link)}</link>\n"
        f"    <description>{xml_escape(feed_description)}</description>\n"
        "    <language>ko</language>\n"
        f"    <lastBuildDate>{xml_escape(now_rfc)}</lastBuildDate>\n"
        + "\n".join(items_xml)
        + "\n  </channel>\n</rss>\n"
    )
