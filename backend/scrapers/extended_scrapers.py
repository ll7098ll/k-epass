import datetime
import email.utils
import re
import threading
import time
import urllib.parse
import xml.etree.ElementTree as ET
from typing import Optional

import requests
import urllib3
from bs4 import BeautifulSoup

from scrapers.base_scraper import BaseScraper

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

# Google News RSS 동시 요청 과다(HTTP 429) 방지용 세마포어
_GNEWS_SEM = threading.Semaphore(2)

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept": "application/xml,application/rss+xml,application/atom+xml,text/xml,text/html;q=0.9,*/*;q=0.8",
}

EDU_POLICY_FILTER_KEYWORDS = (
    "교육", "학교", "교원", "교사", "학생", "대학", "입시", "수능", "늘봄", "유보통합",
    "디지털교과서", "에듀테크", "교육청", "교육부", "학습", "교권", "학부모", "장학",
    "진로", "직업교육", "평생학습", "유치원", "보육", "AI교육", "고교학점제",
)


_STRIP_QUERY_PARAMS = {"fbclid", "gclid", "ref"}
_VOLATILE_KR_GOV_PARAMS = {"page", "pageindex", "searchtype", "lev", "optype", "statusyn"}


def normalize_url(url: str) -> str:
    """추적 파라미터(utm_*, fbclid 등)와 교육부/교육청 게시판 휘발성 페이지 파라미터를 제거해 중복 검사의 정확도를 높입니다."""
    if not url:
        return ""
    try:
        parsed = urllib.parse.urlsplit(url.strip())
        host = (parsed.hostname or "").lower()
        is_kr_gov = host.endswith(".go.kr") or host.endswith(".gbe.kr")
        query_pairs = urllib.parse.parse_qsl(parsed.query, keep_blank_values=True)
        filtered = [
            (k, v)
            for (k, v) in query_pairs
            if not k.lower().startswith("utm_")
            and k.lower() not in _STRIP_QUERY_PARAMS
            and not (is_kr_gov and k.lower() in _VOLATILE_KR_GOV_PARAMS)
        ]
        clean_query = urllib.parse.urlencode(filtered)
        return urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, parsed.path, clean_query, ""))
    except Exception:
        return url.strip()


def is_noisy_rss_item(title: str, source_name: str, published_at: Optional[datetime.datetime]) -> bool:
    """Google News RSS에서 유입되는 홈페이지 타이틀·초단문·구형(3년 초과) 잡음을 걸러냅니다."""
    t = (title or "").strip()
    if len(t) < 8:
        return True
    s_clean = re.sub(r"\s*\([^)]*\)\s*", "", source_name or "").strip().lower()
    if s_clean and t.lower() == s_clean:
        return True
    if published_at is not None:
        pub = published_at.astimezone(datetime.timezone.utc).replace(tzinfo=None) if published_at.tzinfo else published_at
        oldest_allowed = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None) - datetime.timedelta(days=365 * 3)
        if pub < oldest_allowed:
            return True
    return False


def _parse_rfc2822_or_iso(date_text: Optional[str]) -> datetime.datetime:
    """RSS pubDate(RFC-2822) 또는 Atom updated(ISO-8601) 날짜를 UTC naive datetime으로 파싱"""
    now = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
    if not date_text:
        return now
    text = date_text.strip()
    try:
        dt = email.utils.parsedate_to_datetime(text)
        if dt.tzinfo is not None:
            dt = dt.astimezone(datetime.timezone.utc).replace(tzinfo=None)
        return dt
    except Exception:
        pass
    try:
        dt = datetime.datetime.fromisoformat(text.replace("Z", "+00:00"))
        if dt.tzinfo is not None:
            dt = dt.astimezone(datetime.timezone.utc).replace(tzinfo=None)
        return dt
    except Exception:
        return now


def _clean_html_text(raw_html: Optional[str]) -> str:
    if not raw_html:
        return ""
    text = BeautifulSoup(raw_html, "html.parser").get_text(" ", strip=True)
    return re.sub(r"\s+", " ", text).strip()


# ---------------------------------------------------------------------------
# 4대 신규 데이터군 채널 레지스트리 (총 14개 채널)
# ---------------------------------------------------------------------------
EXTENDED_SOURCES_REGISTRY = [
    # 1. 국내 국책연구기관 (doc_type = "research")
    {
        "key": "KEDI",
        "name": "한국교육개발원 (KEDI)",
        "doc_type": "research",
        "region": "전국/중앙",
        "department": "국책연구기관 · KEDI",
        "lang": "ko",
        "mode": "google_news_kr",
        "query": '"한국교육개발원" OR "KEDI" (연구 OR 보고서 OR 브리프 OR 교육정책 OR 조사)',
        "limit": 4,
    },
    {
        "key": "KICE",
        "name": "한국교육과정평가원 (KICE)",
        "doc_type": "research",
        "region": "전국/중앙",
        "department": "국책연구기관 · KICE",
        "lang": "ko",
        "mode": "google_news_kr",
        "query": '"한국교육과정평가원" OR "평가원" (수능 OR 교육과정 OR 학업성취도 OR 연구)',
        "limit": 4,
    },
    {
        "key": "KERIS",
        "name": "한국교육학술정보원 (KERIS)",
        "doc_type": "research",
        "region": "전국/중앙",
        "department": "국책연구기관 · KERIS",
        "lang": "ko",
        "mode": "google_news_kr",
        "query": '"한국교육학술정보원" OR "KERIS" (디지털교육 OR AI OR 에듀테크 OR 교과서 OR 연구)',
        "limit": 4,
    },
    {
        "key": "KRIVET",
        "name": "한국직업능력연구원 (KRIVET)",
        "doc_type": "research",
        "region": "전국/중앙",
        "department": "국책연구기관 · KRIVET",
        "lang": "ko",
        "mode": "google_news_kr",
        "query": '"한국직업능력연구원" OR "직능연" (직업교육 OR 진로 OR 평생학습 OR 인재 OR 연구)',
        "limit": 4,
    },

    # 2. 교육 전문 언론·미디어 (doc_type = "media")
    {
        "key": "HANGYO",
        "name": "한국교육신문",
        "doc_type": "media",
        "region": "전국/중앙",
        "department": "교육 전문언론",
        "lang": "ko",
        "mode": "google_news_kr",
        "direct_rss_url": "https://www.hangyo.com/rss/allArticle.xml",
        "query": "site:hangyo.com",
        "limit": 4,
    },
    {
        "key": "EDUPRESS",
        "name": "에듀프레스",
        "doc_type": "media",
        "region": "전국/중앙",
        "department": "교육 전문언론",
        "lang": "ko",
        "mode": "google_news_kr",
        "direct_rss_url": "https://www.edupress.kr/rss/allArticle.xml",
        "query": "site:edupress.kr",
        "limit": 4,
    },
    {
        "key": "UNN",
        "name": "한국대학신문",
        "doc_type": "media",
        "region": "전국/중앙",
        "department": "고등교육 전문언론",
        "lang": "ko",
        "mode": "google_news_kr",
        "direct_rss_url": "https://news.unn.net/rss/allArticle.xml",
        "query": "site:unn.net",
        "limit": 4,
    },
    {
        "key": "VERITAS",
        "name": "베리타스알파",
        "doc_type": "media",
        "region": "전국/중앙",
        "department": "입시·고교 교육언론",
        "lang": "ko",
        "mode": "google_news_kr",
        "direct_rss_url": "https://www.veritas-a.com/rss/allArticle.xml",
        "query": "site:veritas-a.com",
        "limit": 4,
    },

    # 3. 정책·입법·법령 (doc_type = "legislation")
    {
        "key": "KOREA_KR_EDU",
        "name": "대한민국 정책브리핑 (교육)",
        "doc_type": "legislation",
        "region": "전국/중앙",
        "department": "문화체육관광부 정책브리핑",
        "lang": "ko",
        "mode": "korea_kr_rss",
        "rss_url": "https://www.korea.kr/rss/policy.xml",
        "fallback_query": 'site:korea.kr (교육부 OR 늘봄학교 OR 유보통합 OR AI교과서 OR 교육정책)',
        "limit": 5,
    },
    {
        "key": "NA_EDU_COMMITTEE",
        "name": "국회 교육위원회 의안·입법",
        "doc_type": "legislation",
        "region": "전국/중앙",
        "department": "대한민국 국회 교육위원회",
        "lang": "ko",
        "mode": "google_news_kr",
        "query": '"국회 교육위원회" OR "교육위" (법안 OR 개정안 OR 입법예고 OR 통과 OR 의결 OR 국감)',
        "limit": 4,
    },
    {
        "key": "MOE_LAW_NOTICE",
        "name": "교육부 법령·행정예고",
        "doc_type": "legislation",
        "region": "전국/중앙",
        "department": "교육부 법령·제도",
        "lang": "ko",
        "mode": "google_news_kr",
        "query": '"교육부" ("입법예고" OR "행정예고" OR "시행령" OR "개정안" OR "고시" OR "기본계획")',
        "limit": 4,
    },

    # 4. 글로벌 싱크탱크·학술 (doc_type = "academic")
    {
        "key": "ARXIV_EDTECH",
        "name": "arXiv 교육·AI 논문",
        "doc_type": "academic",
        "region": "국제기구/학술",
        "department": "arXiv (cs.CY / cs.AI)",
        "lang": "en",
        "mode": "arxiv_api",
        "limit": 4,
    },
    {
        "key": "WORLDBANK_EDU",
        "name": "World Bank Education",
        "doc_type": "academic",
        "region": "국제기구/WorldBank",
        "department": "World Bank Education Global Practice",
        "lang": "en",
        "mode": "google_news_en",
        "query": '"World Bank" education policy OR report OR learning schools',
        "limit": 3,
    },
    {
        "key": "BROOKINGS_EDU",
        "name": "Brookings 교육정책연구소",
        "doc_type": "academic",
        "region": "해외/미국",
        "department": "Brookings Brown Center on Education Policy",
        "lang": "en",
        "mode": "google_news_en",
        "query": "site:brookings.edu education policy OR schools OR teachers OR AI",
        "limit": 3,
    },
]


class ExtendedSourceScraper(BaseScraper):
    """
    국책연구기관, 교육 전문언론, 정책·입법, 글로벌 싱크탱크·학술(arXiv API) 수집기.
    BaseScraper의 데이터 진위 원칙을 준수하여 실패 시 Mock으로 대체하지 않고 0건을 반환합니다.
    """

    def __init__(self, source_info: dict, mock_mode: bool = False):
        self.source_info = source_info
        self.mock_mode = mock_mode
        self.doc_type = source_info["doc_type"]
        self.region = source_info["region"]
        self.department = source_info.get("department", source_info["name"])
        self.lang = source_info.get("lang", "ko")
        super().__init__(
            source_name=source_info["name"],
            base_url=source_info.get("rss_url", ""),
            mock_key=source_info.get("key"),
        )

    def fetch_latest(self) -> list[dict]:
        if self.mock_mode:
            return self._get_extended_mock_data()

        mode = self.source_info.get("mode", "google_news_kr")
        if mode == "arxiv_api":
            return self._fetch_arxiv()
        if mode == "korea_kr_rss":
            items = self._fetch_korea_kr_rss()
            if items:
                return items
            return self._fetch_google_news(
                self.source_info.get("fallback_query", "site:korea.kr 교육"),
                lang="ko",
            )
        # 1차 공식 직접 피드/게시판이 지정된 경우 우선 시도 후 실패 시 Google News 폴백
        direct_rss = self.source_info.get("direct_rss_url")
        if direct_rss:
            direct_items = self._fetch_direct_rss(direct_rss)
            if direct_items:
                return direct_items
        if self.source_info.get("key") == "MOE_LAW_NOTICE":
            moe_law = self._fetch_moe_law_board()
            if moe_law:
                return moe_law

        if mode == "google_news_en":
            return self._fetch_google_news(self.source_info["query"], lang="en")
        return self._fetch_google_news(self.source_info["query"], lang="ko")

    def _fetch_moe_law_board(self) -> list[dict]:
        """교육부 공식 입법·행정예고 게시판(boardID=337) 1차 직접 수집"""
        from parsers.article_fetcher import fetch_full_article

        list_url = "https://www.moe.go.kr/boardCnts/listRenew.do?boardID=337&m=030302&s=moe"
        limit = int(self.source_info.get("limit", 4))
        try:
            r = requests.get(list_url, headers=HEADERS, verify=False, timeout=9)
            if r.status_code != 200:
                return []
            cookies = getattr(r, "cookies", None)
            soup = BeautifulSoup(r.text, "html.parser")
            posts = []
            for row in soup.select("table tbody tr")[: limit * 2]:
                title_el = row.select_one("td.tal a, td a")
                date_el = row.select_one("td:nth-child(5), td.date")
                if not title_el:
                    continue
                title = re.sub(r"\s+", " ", title_el.get_text(strip=True))
                onclick = title_el.get("onclick", "")
                m = re.search(r"goView\('(\d+)',\s*'(\d+)'", onclick)
                if not m or len(title) < 5:
                    continue
                detail_url = normalize_url(
                    f"https://www.moe.go.kr/boardCnts/viewRenew.do?boardID={m.group(1)}&boardSeq={m.group(2)}&s=moe&m=030302"
                )
                pub_dt = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
                if date_el:
                    d_txt = date_el.get_text(strip=True)
                    try:
                        pub_dt = datetime.datetime.strptime(d_txt[:10], "%Y-%m-%d")
                    except Exception:
                        pass
                fetched = fetch_full_article(
                    detail_url,
                    title=title,
                    doc_type="legislation",
                    source_name=self.source_name,
                    timeout=7,
                    cookies=cookies,
                    referer=list_url,
                )
                body = fetched.get("content") or f"교육부 법령·행정예고: {title}"
                posts.append({
                    "title": title,
                    "content": body,
                    "url": detail_url,
                    "canonical_url": detail_url,
                    "content_source": fetched.get("content_source") or "html_body",
                    "published_at": fetched.get("published_at") or pub_dt,
                    "lang": "ko",
                    "region": self.region,
                    "department": self.department,
                    "doc_type": self.doc_type,
                    "attachment_url": fetched.get("attachment_url"),
                    "attachment_name": fetched.get("attachment_name"),
                })
                if len(posts) >= limit:
                    break
            return posts
        except Exception:
            return []

    def _fetch_direct_rss(self, rss_url: str) -> list[dict]:
        """교육 전문언론/기관 공식 RSS 1차 수집 (+ 원문/발췌 자동 추출)"""
        from parsers.article_fetcher import fetch_full_article

        limit = int(self.source_info.get("limit", 4))
        try:
            r = requests.get(rss_url, headers=HEADERS, verify=False, timeout=8)
            if r.status_code != 200:
                return []
            root = ET.fromstring(r.content)
            items = root.findall(".//item")
            posts = []
            for item in items[: limit * 2]:
                title = (item.findtext("title") or "").strip()
                link = normalize_url(item.findtext("link") or "")
                desc = _clean_html_text(item.findtext("description"))
                pub_dt = _parse_rfc2822_or_iso(item.findtext("pubDate"))
                if not title or not link or is_noisy_rss_item(title, self.source_name, pub_dt):
                    continue
                content = desc
                c_source = "rss_summary" if len(desc) >= 120 else "fallback_stub"
                fetched = fetch_full_article(
                    link,
                    title=title,
                    doc_type=self.doc_type,
                    source_name=self.source_name,
                    timeout=6,
                )
                if fetched.get("content") and len(fetched["content"]) > len(content):
                    content = fetched["content"]
                    c_source = fetched.get("content_source") or "html_body"
                if not content or len(content) < 20:
                    content = f"[{self.source_name}] {title}"
                posts.append({
                    "title": title,
                    "content": content,
                    "url": link,
                    "canonical_url": fetched.get("canonical_url") or link,
                    "content_source": c_source,
                    "published_at": pub_dt,
                    "lang": self.lang,
                    "region": self.region,
                    "department": self.department,
                    "doc_type": self.doc_type,
                    "attachment_url": fetched.get("attachment_url"),
                    "attachment_name": fetched.get("attachment_name"),
                })
                if len(posts) >= limit:
                    break
            return posts
        except Exception:
            return []

    def _fetch_arxiv(self) -> list[dict]:
        """arXiv 공식 Atom API에서 최신 교육/AI(EdTech) 학술 논문 수집"""
        limit = int(self.source_info.get("limit", 4))
        api_url = (
            "https://export.arxiv.org/api/query?"
            "search_query=(cat:cs.CY+OR+cat:cs.AI)+AND+(ti:education+OR+ti:learning+OR+ti:classroom+OR+ti:student)"
            f"&sortBy=submittedDate&sortOrder=descending&max_results={limit}"
        )
        try:
            r = requests.get(api_url, headers=HEADERS, timeout=10)
            if r.status_code != 200:
                return self.fail(f"arXiv API 응답 상태 {r.status_code}")

            root = ET.fromstring(r.content)
            ns = {"atom": "http://www.w3.org/2005/Atom"}
            entries = root.findall("atom:entry", ns)
            posts = []
            for entry in entries[:limit]:
                title_el = entry.find("atom:title", ns)
                summary_el = entry.find("atom:summary", ns)
                id_el = entry.find("atom:id", ns)
                published_el = entry.find("atom:published", ns)

                title = re.sub(r"\s+", " ", (title_el.text or "")).strip() if title_el is not None else ""
                summary = re.sub(r"\s+", " ", (summary_el.text or "")).strip() if summary_el is not None else ""
                url = normalize_url(id_el.text if id_el is not None else "")
                if not title or not url:
                    continue

                authors = [
                    a.find("atom:name", ns).text.strip()
                    for a in entry.findall("atom:author", ns)
                    if a.find("atom:name", ns) is not None and a.find("atom:name", ns).text
                ]
                author_str = ", ".join(authors[:3]) + (" et al." if len(authors) > 3 else "")
                pdf_url = url.replace("/abs/", "/pdf/") if "/abs/" in url else None

                posts.append({
                    "title": title,
                    "content": summary or f"arXiv academic paper: {title}",
                    "url": url,
                    "canonical_url": url,
                    "content_source": "api_full" if len(summary) >= 150 else "rss_summary",
                    "published_at": _parse_rfc2822_or_iso(published_el.text if published_el is not None else None),
                    "lang": "en",
                    "region": self.region,
                    "department": f"arXiv · {author_str}" if author_str else self.department,
                    "doc_type": self.doc_type,
                    "attachment_url": pdf_url,
                    "attachment_name": f"{title[:40]}.pdf" if pdf_url else None,
                })
            return posts or self.fail("arXiv 피드에 유효 항목 없음")
        except Exception as e:
            return self.fail(f"arXiv API 오류: {e}")

    def _fetch_korea_kr_rss(self) -> list[dict]:
        """대한민국 정책브리핑 공식 RSS에서 교육 관련 정책 선별 + 상세 본문/첨부 추출"""
        from parsers.article_fetcher import fetch_full_article

        rss_url = self.source_info.get("rss_url", "https://www.korea.kr/rss/policy.xml")
        limit = int(self.source_info.get("limit", 5))
        try:
            r = requests.get(rss_url, headers=HEADERS, verify=False, timeout=9)
            if r.status_code != 200:
                return []
            root = ET.fromstring(r.content)
            items = root.findall(".//item")
            posts = []
            for item in items:
                title = (item.findtext("title") or "").strip()
                link = normalize_url(item.findtext("link") or "")
                desc = _clean_html_text(item.findtext("description"))
                combined = f"{title} {desc}"
                if not any(kw in combined for kw in EDU_POLICY_FILTER_KEYWORDS):
                    continue
                if not title or not link:
                    continue
                content = desc
                c_source = "rss_summary" if len(desc) >= 150 else "fallback_stub"
                fetched = fetch_full_article(
                    link,
                    title=title,
                    doc_type=self.doc_type,
                    source_name=self.source_name,
                    timeout=7,
                )
                if fetched.get("content") and len(fetched["content"]) > len(content):
                    content = fetched["content"]
                    c_source = fetched.get("content_source") or "html_body"
                posts.append({
                    "title": title,
                    "content": content or f"대한민국 정책브리핑 교육 정책 소식: {title}",
                    "url": link,
                    "canonical_url": fetched.get("canonical_url") or link,
                    "content_source": c_source,
                    "published_at": _parse_rfc2822_or_iso(item.findtext("pubDate")),
                    "lang": "ko",
                    "region": self.region,
                    "department": self.department,
                    "doc_type": self.doc_type,
                    "attachment_url": fetched.get("attachment_url"),
                    "attachment_name": fetched.get("attachment_name"),
                })
                if len(posts) >= limit:
                    break
            return posts
        except Exception:
            return []

    def _fetch_google_news(self, query: str, lang: str = "ko") -> list[dict]:
        """Google News RSS 기반 도메인/기관 특화 실시간 수집 + 원문 해석/추출"""
        from parsers.article_fetcher import fetch_full_article

        limit = int(self.source_info.get("limit", 4))
        dated_query = query if "when:" in query else f"{query} when:30d"
        encoded_q = urllib.parse.quote(dated_query)
        if lang == "ko":
            url = f"https://news.google.com/rss/search?q={encoded_q}&hl=ko&gl=KR&ceid=KR:ko"
        else:
            url = f"https://news.google.com/rss/search?q={encoded_q}&hl=en&gl=US&ceid=US:en"

        try:
            r = None
            for attempt in range(2):
                with _GNEWS_SEM:
                    time.sleep(0.35 if attempt == 0 else 1.5)
                    r = requests.get(url, headers=HEADERS, verify=False, timeout=9)
                if r.status_code != 429:
                    break
            if r is None or r.status_code != 200:
                status = r.status_code if r is not None else "N/A"
                return self.fail(f"RSS 응답 상태 {status}")

            root = ET.fromstring(r.content)
            items = root.findall(".//item")
            posts = []
            for item in items[: limit * 3]:
                raw_title = (item.findtext("title") or "").strip()
                title = re.sub(r"\s*-\s*[^-]+$", "", raw_title).strip()
                link = normalize_url(item.findtext("link") or "")
                desc = _clean_html_text(item.findtext("description"))
                pub_dt = _parse_rfc2822_or_iso(item.findtext("pubDate"))
                if not title or not link or is_noisy_rss_item(title, self.source_name, pub_dt):
                    continue

                content = desc if len(desc) >= 20 else f"[{self.source_name}] {title}"
                canonical_url = link
                c_source = "rss_summary" if len(desc) >= 120 else "fallback_stub"
                att_url = None
                att_name = None

                fetched = fetch_full_article(
                    link,
                    title=title,
                    doc_type=self.doc_type,
                    source_name=self.source_name,
                    timeout=6,
                )
                if fetched.get("canonical_url"):
                    canonical_url = fetched["canonical_url"]
                if fetched.get("content") and len(fetched["content"]) > len(content):
                    content = fetched["content"]
                    c_source = fetched.get("content_source") or "html_body"
                if fetched.get("attachment_url"):
                    att_url = fetched["attachment_url"]
                    att_name = fetched.get("attachment_name")

                posts.append({
                    "title": title,
                    "content": content,
                    "url": link,
                    "canonical_url": canonical_url,
                    "content_source": c_source,
                    "published_at": pub_dt,
                    "lang": lang,
                    "region": self.region,
                    "department": self.department,
                    "doc_type": self.doc_type,
                    "attachment_url": att_url,
                    "attachment_name": att_name,
                })
                if len(posts) >= limit:
                    break
            return posts or self.fail("RSS 피드에 항목 없음")
        except Exception as e:
            return self.fail(f"RSS 오류: {e}")

    def _get_extended_mock_data(self) -> list[dict]:
        now = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
        return [{
            "title": f"[{self.source_name}] 교육정책 동향 시연 문서",
            "content": f"{self.source_name}에서 발표한 최신 교육정책 분석 및 현장 적용 연구 시연 데이터입니다.",
            "url": f"https://example.org/mock/{self.source_info['key'].lower()}/{int(now.timestamp())}",
            "published_at": now,
            "lang": self.lang,
            "region": self.region,
            "department": self.department,
            "doc_type": self.doc_type,
            "is_sample": True,
        }]


def get_extended_scrapers(
    enabled_groups: Optional[set[str]] = None,
    mock_mode: bool = False,
) -> list[ExtendedSourceScraper]:
    """활성화된 소스 그룹(research, media, legislation, academic)에 해당하는 확장 수집기 반환"""
    scrapers = []
    for src in EXTENDED_SOURCES_REGISTRY:
        if enabled_groups is not None and src["doc_type"] not in enabled_groups:
            continue
        scrapers.append(ExtendedSourceScraper(source_info=src, mock_mode=mock_mode))
    return scrapers
