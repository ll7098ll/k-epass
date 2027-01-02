import xml.etree.ElementTree as ET
import urllib.parse
import requests
import datetime
import urllib3
import re
from bs4 import BeautifulSoup
from scrapers.base_scraper import BaseScraper
from scrapers.extended_scrapers import is_noisy_rss_item

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
}

GLOBAL_SOURCES_REGISTRY = [
    # 1. 영미권 & 국제기구
    {"key": "UK DfE", "name": "영국 교육부 (DfE)", "country": "영국", "region": "해외/영국", "type": "atom"},
    {"key": "US ED", "name": "미국 교육부 (ED)", "country": "미국", "region": "해외/미국", "query": '"U.S. Department of Education" press release education'},
    {"key": "OECD Education", "name": "OECD 교육국 (OECD)", "country": "OECD", "region": "국제기구/OECD", "query": 'OECD education PISA policy'},
    {"key": "UNESCO", "name": "유네스코 교육 (UNESCO)", "country": "유네스코", "region": "국제기구/UNESCO", "query": 'UNESCO education policy "Global Education"'},
    
    # 2. 아시아-태평양 교육 선진국
    {"key": "Australia ED", "name": "호주 연방 교육부", "country": "호주", "region": "해외/호주", "query": '"Department of Education" Australia education policy OR "Australian Government" schools'},
    {"key": "Singapore MOE", "name": "싱가포르 교육부 (MOE)", "country": "싱가포르", "region": "해외/싱가포르", "query": '"Ministry of Education" Singapore MOE school curriculum'},
    {"key": "Japan MEXT", "name": "일본 문부과학성 (MEXT)", "country": "일본", "region": "해외/일본", "query": '"文部科学省" OR "MEXT" education policy OR "Ministry of Education" Japan'},
    
    # 3. 북미 & 유럽 교육 혁신 선진국
    {"key": "Canada EDU", "name": "캐나다 교육협의회", "country": "캐나다", "region": "해외/캐나다", "query": '"Ministry of Education" Canada education policy schools'},
    {"key": "Finland EDUFI", "name": "핀란드 교육청 (EDUFI)", "country": "핀란드", "region": "해외/핀란드", "query": '"Finnish National Agency for Education" OR "Ministry of Education" Finland'},
    {"key": "Germany BMBF", "name": "독일 교육연구부 (BMBF)", "country": "독일", "region": "해외/독일", "query": '"Federal Ministry of Education and Research" Germany BMBF'},
    {"key": "Estonia EDU", "name": "에스토니아 교육부", "country": "에스토니아", "region": "해외/에스토니아", "query": '"Ministry of Education and Research" Estonia education digital'}
]

class GlobalGovScraper(BaseScraper):
    """
    글로벌 주요 선진국 및 국제기구의 교육정책 동향 실시간 수집기
    """
    def __init__(self, source_info: dict, mock_mode: bool = False):
        self.source_info = source_info
        self.mock_mode = mock_mode
        self.region = source_info["region"]
        super().__init__(source_name=source_info["name"], base_url="", mock_key=source_info.get("key"))

    def fetch_latest(self) -> list[dict]:
        if self.mock_mode:
            return self.get_mock_data()

        if self.source_info.get("type") == "atom":
            return self._fetch_uk_atom()
        else:
            return self._fetch_rss_query()

    def _fetch_uk_atom(self) -> list[dict]:
        """영국 교육부(DfE) 공식 Atom 피드 + gov.uk Content API 전문 수집"""
        from parsers.article_fetcher import fetch_full_article

        url = "https://www.gov.uk/government/organisations/department-for-education.atom"
        posts = []
        try:
            r = requests.get(url, headers=HEADERS, verify=False, timeout=10)
            if r.status_code != 200:
                return self.fail(f"Atom 응답 상태 {r.status_code}")

            root = ET.fromstring(r.content)
            ns = {'atom': 'http://www.w3.org/2005/Atom'}
            entries = root.findall('atom:entry', ns)

            for entry in entries[:3]:
                title_el = entry.find('atom:title', ns)
                summary_el = entry.find('atom:summary', ns)
                updated_el = entry.find('atom:updated', ns)
                link_el = entry.find('atom:link', ns)

                title = title_el.text if title_el is not None else "UK DfE Policy Update"
                summary = summary_el.text if summary_el is not None else ""
                link = link_el.get('href') if link_el is not None else ""

                published_at = datetime.datetime.now()
                if updated_el is not None and updated_el.text:
                    try:
                        published_at = datetime.datetime.fromisoformat(updated_el.text.replace('Z', '+00:00'))
                    except Exception:
                        pass

                content = summary
                c_source = "rss_summary" if len(summary) >= 120 else "fallback_stub"
                if link:
                    fetched = fetch_full_article(
                        link,
                        title=title,
                        doc_type="press",
                        source_name=self.source_name,
                        timeout=7,
                    )
                    if fetched.get("content") and len(fetched["content"]) > len(content):
                        content = fetched["content"]
                        c_source = fetched.get("content_source") or "api_full"

                posts.append({
                    "title": title,
                    "content": content or f"Official policy announcement from UK Department for Education regarding {title}.",
                    "url": link or "https://www.gov.uk/government/organisations/department-for-education",
                    "canonical_url": link or "https://www.gov.uk/government/organisations/department-for-education",
                    "content_source": c_source,
                    "published_at": published_at,
                    "lang": "en",
                    "region": self.region,
                    "department": "UK DfE"
                })

            return posts or self.fail("Atom 피드에 항목 없음")
        except Exception as e:
            return self.fail(f"Atom 오류: {e}")

    def _fetch_rss_query(self) -> list[dict]:
        """Google News RSS 기반 글로벌 교육기관 실시간 보도자료 수집 (+ 원문 해석/추출)"""
        from parsers.article_fetcher import fetch_full_article

        query = self.source_info.get("query", "education policy")
        dated_query = query if "when:" in query else f"{query} when:30d"
        encoded_q = urllib.parse.quote(dated_query)
        url = f"https://news.google.com/rss/search?q={encoded_q}&hl=en&gl=US&ceid=US:en"
        posts = []
        try:
            r = requests.get(url, headers=HEADERS, verify=False, timeout=8)
            if r.status_code != 200:
                return self.fail(f"RSS 응답 상태 {r.status_code}")

            root = ET.fromstring(r.content)
            items = root.findall('.//item')

            for item in items[:6]:  # 노이즈 필터링 고려해 6건 중 최신 2건 추출
                title_elem = item.find('title')
                link_elem = item.find('link')
                pub_date_elem = item.find('pubDate')
                desc_elem = item.find('description')

                title = title_elem.text if title_elem is not None else f"{self.source_info['name']} 교육 발표"
                title = re.sub(r'\s*-\s*[^-]+$', '', title).strip()

                link = link_elem.text if link_elem is not None else ""
                published_at = datetime.datetime.now()
                if pub_date_elem is not None and pub_date_elem.text:
                    try:
                        published_at = datetime.datetime.strptime(pub_date_elem.text, "%a, %d %b %Y %H:%M:%S %Z")
                    except Exception:
                        pass

                if not link or is_noisy_rss_item(title, self.source_name, published_at):
                    continue

                content = ""
                if desc_elem is not None and desc_elem.text:
                    content = BeautifulSoup(desc_elem.text, 'html.parser').get_text(strip=True)

                canonical_url = link
                c_source = "rss_summary" if len(content) >= 120 else "fallback_stub"
                fetched = fetch_full_article(
                    link,
                    title=title,
                    doc_type="press",
                    source_name=self.source_name,
                    timeout=6,
                )
                if fetched.get("canonical_url"):
                    canonical_url = fetched["canonical_url"]
                if fetched.get("content") and len(fetched["content"]) > len(content):
                    content = fetched["content"]
                    c_source = fetched.get("content_source") or "html_body"

                if not content:
                    content = f"Educational policy and reform update from {self.source_info['name']} ({self.source_info['country']}) regarding {title}."
                    c_source = "fallback_stub"

                posts.append({
                    "title": title,
                    "content": content,
                    "url": link,
                    "canonical_url": canonical_url,
                    "content_source": c_source,
                    "published_at": published_at,
                    "lang": "en",
                    "region": self.region,
                    "department": f"{self.source_info['country']} 교육당국"
                })
                if len(posts) >= 2:
                    break

            return posts or self.fail("RSS 피드에 항목 없음")
        except Exception as e:
            return self.fail(f"RSS 오류: {e}")

def get_all_global_scrapers(mock_mode: bool = False) -> list[GlobalGovScraper]:
    """11개 주요 글로벌 국가 및 국제기구 수집기 인스턴스 반환"""
    return [
        GlobalGovScraper(source_info=src, mock_mode=mock_mode)
        for src in GLOBAL_SOURCES_REGISTRY
    ]
