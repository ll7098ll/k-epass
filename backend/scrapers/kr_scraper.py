import requests
import datetime
import urllib3
import re
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
from scrapers.base_scraper import BaseScraper
from scrapers.kr_official_regional_scraper import KrOfficialRegionalScraper

from parsers.attachment_parser import extract_article_body_from_html
from parsers.article_fetcher import extract_attachment_links_from_html

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7'
}

class KrMinistryOfficialScraper(BaseScraper):
    """
    대한민국 교육부(moe.go.kr) 공식 보도자료 게시판 실시간 수집기.
    제목, 등록일, 담당부서, 상세 페이지 전문 본문, 원문 첨부파일(.hwpx/.pdf/.hwp) 링크까지 정확하게 추출합니다.
    """
    def __init__(self, mock_mode: bool = False):
        super().__init__(
            source_name="교육부",
            base_url="https://www.moe.go.kr/boardCnts/listRenew.do?boardID=294&m=020402&s=moe"
        )
        self.mock_mode = mock_mode

    def fetch_latest(self) -> list[dict]:
        if self.mock_mode:
            return self.get_mock_data()

        posts = []
        try:
            res = requests.get(self.base_url, headers=HEADERS, verify=False, timeout=10)
            if res.status_code != 200:
                return self.fail(f"목록 응답 상태 {res.status_code}")

            list_cookies = getattr(res, "cookies", None)
            soup = BeautifulSoup(res.text, 'html.parser')
            rows = soup.select('table tbody tr')

            for row in rows[:8]:  # 최신 8개 추출
                title_el = row.select_one('td.tal a, td a')
                date_el = row.select_one('td:nth-child(5), td.date')

                if not title_el:
                    continue

                title = title_el.get_text(strip=True)
                title = re.sub(r'\s+', ' ', title)
                onclick = title_el.get('onclick', '')
                
                # goView('294', '107210', ...) 정규식 추출
                seq_match = re.search(r"goView\('(\d+)',\s*'(\d+)'", onclick)
                if seq_match:
                    board_id = seq_match.group(1)
                    board_seq = seq_match.group(2)
                    detail_url = f"https://www.moe.go.kr/boardCnts/viewRenew.do?boardID={board_id}&boardSeq={board_seq}&lev=0&searchType=null&statusYN=W&page=1&s=moe&m=020402&opType=N"
                else:
                    detail_url = self.base_url + "#" + str(hash(title))

                # 날짜 파싱
                published_at = datetime.datetime.now()
                if date_el and date_el.get_text(strip=True):
                    try:
                        d_str = date_el.get_text(strip=True)
                        published_at = datetime.datetime.strptime(d_str, "%Y-%m-%d")
                    except Exception:
                        pass

                department = "홍보담당관"
                attachment_url = None
                attachment_name = None
                content = f"교육부 공식 보도자료: {title}\n교육부 공식 웹사이트에서 전체 보도자료 원문 및 첨부 공문서를 열람하실 수 있습니다."
                content_source = "fallback_stub"

                try:
                    if seq_match:
                        det_headers = {**HEADERS, "Referer": self.base_url}
                        r_detail = requests.get(
                            detail_url,
                            headers=det_headers,
                            cookies=list_cookies,
                            verify=False,
                            timeout=8,
                        )
                        if r_detail.status_code == 200:
                            s_detail = BeautifulSoup(r_detail.text, 'html.parser')
                            
                            for td in s_detail.select('td, th'):
                                if '담당' in td.get_text():
                                    next_td = td.find_next_sibling('td')
                                    if next_td:
                                        department = next_td.get_text(strip=True)
                                        break

                            attachment_url, attachment_name = extract_attachment_links_from_html(
                                r_detail.text, detail_url
                            )
                            if not attachment_url:
                                file_link = s_detail.select_one('a[href*="fileDown"], a[onclick*="down"]')
                                if file_link:
                                    href = (file_link.get('href') or '').strip()
                                    if href and not href.lower().startswith('javascript'):
                                        attachment_url = f"https://www.moe.go.kr{href}" if href.startswith('/') else href
                                        attachment_name = file_link.get_text(strip=True) or None

                            extracted_body = extract_article_body_from_html(
                                r_detail.text, title=title, max_chars=8000
                            )
                            if len(extracted_body) >= 40:
                                content = extracted_body
                                content_source = "html_body"
                except Exception as de:
                    print(f"[KrMinistryOfficialScraper] Detail fetch error for {title}: {de}")

                posts.append({
                    "title": title,
                    "content": content,
                    "url": detail_url,
                    "canonical_url": detail_url,
                    "content_source": content_source,
                    "published_at": published_at,
                    "lang": "ko",
                    "region": "전국/중앙",
                    "department": department,
                    "attachment_url": attachment_url,
                    "attachment_name": attachment_name
                })

            if not posts:
                return self.fail("목록에서 게시물을 찾지 못함 (페이지 구조 변경 가능성)")
            print(f"[KrMinistryOfficialScraper] Successfully collected {len(posts)} official MOE documents.")
            return posts

        except Exception as e:
            return self.fail(str(e))


ALL_16_REGIONAL_OFFICES = [
    {"name": "서울시교육청", "region": "서울", "query": '"서울시교육청"+보도자료'},
    {"name": "경기도교육청", "region": "경기", "query": '"경기도교육청"+보도자료'},
    {"name": "인천시교육청", "region": "인천", "query": '"인천시교육청"+보도자료'},
    {"name": "부산시교육청", "region": "부산", "query": '"부산시교육청"+보도자료'},
    {"name": "대구시교육청", "region": "대구", "query": '"대구시교육청"+보도자료'},
    {"name": "대전시교육청", "region": "대전", "query": '"대전시교육청"+보도자료'},
    {"name": "울산시교육청", "region": "울산", "query": '"울산시교육청"+보도자료'},
    {"name": "세종시교육청", "region": "세종", "query": '"세종시교육청"+보도자료'},
    {"name": "강원도교육청", "region": "강원", "query": '"강원도교육청"+보도자료'},
    {"name": "충북교육청", "region": "충북", "query": '"충북교육청"+보도자료'},
    {"name": "충남교육청", "region": "충남", "query": '"충남교육청"+보도자료'},
    {"name": "전북교육청", "region": "전북", "query": '"전북교육청"+보도자료'},
    {"name": "광주전남통합교육청", "region": "광주·전남", "query": '("광주전남" 교육청 OR "광주시교육청" OR "전남교육청")+보도자료'},
    {"name": "경북교육청", "region": "경북", "query": '"경북교육청"+보도자료'},
    {"name": "경남교육청", "region": "경남", "query": '"경남교육청"+보도자료'},
    {"name": "제주도교육청", "region": "제주", "query": '"제주도교육청"+보도자료'}
]

class KrLocalOfficeScraper(BaseScraper):
    """
    16개 시도 교육청(광주·전남 통합 포함) 실시간 보도자료 수집기.
    해당 교육청의 최신 배포 보도자료를 실시간으로 수집합니다.
    """
    def __init__(self, source_name: str = "서울시교육청", region: str = "서울", query: str = None, mock_mode: bool = False):
        search_query = query if query else f'"{source_name}"+보도자료'
        super().__init__(
            source_name=source_name,
            base_url=f"https://news.google.com/rss/search?q={search_query}&hl=ko&gl=KR&ceid=KR:ko"
        )
        self.region = region
        self.mock_mode = mock_mode

    def fetch_latest(self) -> list[dict]:
        if self.mock_mode:
            return self.get_mock_data()

        posts = []
        try:
            r = requests.get(self.base_url, headers=HEADERS, verify=False, timeout=8)
            if r.status_code != 200:
                return self.fail(f"피드 응답 상태 {r.status_code}")

            root = ET.fromstring(r.content)
            items = root.findall('.//item')

            for item in items[:3]:  # 각 교육청별 최신 3건씩 수집
                title_elem = item.find('title')
                link_elem = item.find('link')
                pub_date_elem = item.find('pubDate')

                raw_title = title_elem.text if title_elem is not None else f"{self.source_name} 교육 소식"
                clean_title = re.sub(r'\s*-\s*[^-]+$', '', raw_title).strip()

                g_link = link_elem.text if link_elem is not None else ""
                if not g_link:
                    continue

                published_at = datetime.datetime.now()
                if pub_date_elem is not None and pub_date_elem.text:
                    try:
                        published_at = datetime.datetime.strptime(pub_date_elem.text, "%a, %d %b %Y %H:%M:%S %Z")
                    except Exception:
                        pass

                desc_elem = item.find('description')
                content = ""
                if desc_elem is not None and desc_elem.text:
                    desc_soup = BeautifulSoup(desc_elem.text, 'html.parser')
                    content = desc_soup.get_text(strip=True)

                if not content or len(content) < 30:
                    # 본문을 지어내지 않고, 미수집 사실을 그대로 표기
                    content = f"[{self.source_name}] {clean_title}\n(본문 미수집 - 원문 링크에서 확인하십시오.)"

                posts.append({
                    "title": clean_title,
                    "content": content,
                    "url": g_link,
                    "published_at": published_at,
                    "lang": "ko",
                    "region": self.region,
                    "department": f"{self.source_name} 대변인실",
                    "attachment_url": None,
                    "attachment_name": None
                })

            if not posts:
                return self.fail("피드에 항목 없음")

            print(f"[KrLocalOfficeScraper] Collected {len(posts)} articles for {self.source_name} ({self.region}).")
            return posts

        except Exception as e:
            return self.fail(str(e))

def get_all_16_regional_scrapers(mock_mode: bool = False) -> list[BaseScraper]:
    """16개 전체 시도 교육청 공식 누리집 보도자료실 직수집기 인스턴스 목록 반환"""
    return [
        KrOfficialRegionalScraper(
            office_name=off["name"],
            region=off["region"],
            query=off["query"],
            mock_mode=mock_mode
        )
        for off in ALL_16_REGIONAL_OFFICES
    ]

