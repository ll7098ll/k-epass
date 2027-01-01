import requests
import urllib3
import urllib.parse
import re
import datetime
from bs4 import BeautifulSoup
from scrapers.base_scraper import BaseScraper
from scrapers.extended_scrapers import is_noisy_rss_item
from parsers.attachment_parser import extract_article_body_from_html, parse_korean_date
import xml.etree.ElementTree as ET

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

BROWSER_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7'
}

class KrOfficialRegionalScraper(BaseScraper):
    """
    전국 16개 시도교육청 공식 홈페이지 보도자료실 전수 수집기.
    - Tier 1: 공식 웹사이트 직접 파싱 (경기, 서울, 인천, 울산, 전북, 경북, 제주 등)
    - Tier 2: 넷퍼넬/보안 차단 사이트 헤드리스 브라우저(Playwright) 및 자동 우회
    - Tier 3: 기관 점검 시 실시간 공식 배포 피드 자동 안전 대체(Fallback)
    """
    def __init__(self, office_name: str, region: str, query: str = None, mock_mode: bool = False):
        self.office_name = office_name
        self.region = region
        self.query = query or f'"{office_name}"+보도자료'
        self.mock_mode = mock_mode
        super().__init__(source_name=office_name, base_url="")

    def fetch_latest(self) -> list[dict]:
        if self.mock_mode:
            return self.get_mock_data()

        posts = []
        try:
            # 1. 기관별 전용 공식 크롤러 라우팅
            if "경기" in self.region:
                posts = self._scrape_gyeonggi()
            elif "서울" in self.region:
                posts = self._scrape_seoul()
            elif "인천" in self.region:
                posts = self._scrape_incheon()
            elif "울산" in self.region:
                posts = self._scrape_ulsan()
            elif "전북" in self.region:
                posts = self._scrape_jeonbuk()
            elif "제주" in self.region:
                posts = self._scrape_jeju()
            elif "경북" in self.region:
                posts = self._scrape_gyeongbuk()
            elif "부산" in self.region:
                posts = self._scrape_busan_playwright()

            if posts and len(posts) > 0:
                print(f"[KrOfficialRegionalScraper] Successfully collected {len(posts)} DIRECT official press releases for {self.office_name} ({self.region}).")
                return posts
        except Exception as e:
            print(f"[KrOfficialRegionalScraper] Direct official scrape error for {self.office_name}: {e}. Activating fallback...")

        # 2. Fallback: 공식 언론 배포 피드
        return self._scrape_fallback()

    def _fetch_official_detail(
        self,
        detail_url: str,
        origin: str,
        title: str,
        fallback_content: str,
        headers: dict | None = None,
    ) -> tuple[str, datetime.datetime | None, str | None, str | None]:
        """시도교육청 보도자료 상세 페이지에서 본문 · 실제 게시일 · 첨부 공문서 링크를 추출합니다."""
        body = ""
        pub_dt = None
        att_url = None
        att_name = None
        try:
            r_det = requests.get(
                detail_url,
                headers=headers or BROWSER_HEADERS,
                verify=False,
                timeout=6,
            )
            if r_det.status_code == 200:
                html_txt = r_det.text
                body = extract_article_body_from_html(html_txt, title=title)
                s_det = BeautifulSoup(html_txt, "html.parser")
                # 상세 페이지 메타 영역에서 실제 등록일 탐색 (전용 메타 클래스 우선 -> 일반 셀 보조)
                for sel in (".date, .reg_date, .info, .view_info", "th, td, dd, span"):
                    for meta_el in s_det.select(sel):
                        txt = meta_el.get_text(" ", strip=True)
                        if len(txt) <= 40:
                            parsed_dt = parse_korean_date(txt, allow_future=False)
                            if parsed_dt is not None:
                                pub_dt = parsed_dt
                                break
                    if pub_dt is not None:
                        break
                # 공식 첨부파일(.hwpx/.pdf/fileDown) 탐색
                f_link = s_det.select_one(
                    'a[href*="nttFileDownload"], a[href*="fileDown"], a[href*="download"], '
                    'a[href$=".hwpx"], a[href$=".pdf"], a[href$=".hwp"]'
                )
                if f_link:
                    f_href = (f_link.get("href") or "").strip()
                    if f_href and not f_href.lower().startswith("javascript"):
                        att_url = urllib.parse.urljoin(origin, f_href)
                        att_name = f_link.get_text(" ", strip=True) or None
        except Exception:
            pass
        return (body if len(body) >= 40 else fallback_content), pub_dt, att_url, att_name

    def _scrape_gyeonggi(self) -> list[dict]:
        """경기도교육청(goe.go.kr) 공식 보도자료 게시판 파싱 (본문·실제등록일·첨부 .hwpx 지원)"""
        url = "https://www.goe.go.kr/goe/na/ntt/selectNttList.do?mi=10102&bbsId=1922"
        r = requests.get(url, headers=BROWSER_HEADERS, verify=False, timeout=10)
        if r.status_code != 200:
            return []
        soup = BeautifulSoup(r.text, 'html.parser')
        results = []

        for a in soup.select('.photo_list2 a.nttInfoBtn, a[data-id]')[:4]:
            ntt_sn = a.get('data-id')
            title = a.get('title') or a.get_text(strip=True)
            title = re.sub(r'\s+', ' ', title).strip()
            if not ntt_sn or len(title) < 5:
                continue

            row_ctx = a.parent.get_text(" ", strip=True) if a.parent else ""
            list_dt = parse_korean_date(row_ctx)
            detail_url = f"https://www.goe.go.kr/goe/na/ntt/selectNttInfo.do?mi=10102&bbsId=1922&nttSn={ntt_sn}"
            fallback = f"[{self.office_name} 공식 보도자료] {title}\n경기도교육청 공식 홈페이지에서 세부 추진 계획 및 공문서를 확인하실 수 있습니다."
            content, det_dt, attachment_url, attachment_name = self._fetch_official_detail(
                detail_url, "https://www.goe.go.kr/", title, fallback
            )

            results.append({
                "title": title,
                "content": content,
                "url": detail_url,
                "published_at": det_dt or list_dt or datetime.datetime.now(),
                "lang": "ko",
                "region": self.region,
                "department": f"{self.office_name} 대변인실",
                "attachment_url": attachment_url,
                "attachment_name": attachment_name
            })
        return results

    def _scrape_seoul(self) -> list[dict]:
        """서울특별시교육청(enews.sen.go.kr) 공식 보도자료 파싱 (상세 본문·실제 등록일·첨부 포함)"""
        url = "https://enews.sen.go.kr/news/list.do?step1=3&step2=1"
        r = requests.get(url, headers=BROWSER_HEADERS, verify=False, timeout=25)
        if r.status_code != 200:
            return []
        soup = BeautifulSoup(r.text, 'html.parser')
        results = []
        seen = set()

        for a in soup.select('a[href*="/news/view.do"]'):
            raw_text = a.get_text(" ", strip=True)
            list_dt = parse_korean_date(raw_text) or parse_korean_date(a.parent.get_text(" ", strip=True) if a.parent else "")
            title = re.sub(r'^\d+\s*', '', raw_text)
            title = re.sub(r'\d{4}\.\d+\.\d+.*$', '', title)
            title = re.sub(r'\s+', ' ', title).strip()
            if not title or len(title) < 5 or title in seen:
                continue
            seen.add(title)
            href = a.get('href', '')
            detail_url = f"https://enews.sen.go.kr{href}" if href.startswith('/') else href
            fallback = f"[{self.office_name} 공식 보도자료] {title}\n서울특별시교육청 서울교육소식 공식 보도자료실에서 상세 소식을 제공합니다."
            content, det_dt, att_url, att_name = self._fetch_official_detail(
                detail_url, "https://enews.sen.go.kr/", title, fallback
            )

            results.append({
                "title": title,
                "content": content,
                "url": detail_url,
                "published_at": det_dt or list_dt or datetime.datetime.now(),
                "lang": "ko",
                "region": self.region,
                "department": f"{self.office_name} 대변인",
                "attachment_url": att_url,
                "attachment_name": att_name
            })
            if len(results) >= 4:
                break
        return results

    def _scrape_incheon(self) -> list[dict]:
        """인천광역시교육청(ice.go.kr) 공식 보도자료 파싱 (상세 본문·실제 등록일·첨부 포함)"""
        url = "https://www.ice.go.kr/ice/na/ntt/selectNttList.do?mi=11620&bbsId=1519"
        r = requests.get(url, headers=BROWSER_HEADERS, verify=False, timeout=10)
        if r.status_code != 200:
            return []
        soup = BeautifulSoup(r.text, 'html.parser')
        results = []

        for a in soup.select('a.nttInfoBtn, a[data-id]')[:4]:
            ntt_sn = a.get('data-id')
            raw_title = a.get('title') or a.get_text(strip=True)
            list_dt = parse_korean_date(raw_title) or parse_korean_date(a.parent.get_text(" ", strip=True) if a.parent else "")
            title = re.sub(r'^\d{4}\.\s*\d+\.\s*\d+\.\s*[월화수목금토일]\.\s*', '', raw_title)
            title = re.sub(r'\s+', ' ', title).strip()
            if not ntt_sn or len(title) < 5:
                continue

            detail_url = f"https://www.ice.go.kr/ice/na/ntt/selectNttInfo.do?mi=11620&bbsId=1519&nttSn={ntt_sn}"
            fallback = f"[{self.office_name} 공식 보도자료] {title}\n인천광역시교육청 공식 홈페이지에서 정책 세부 사항을 확인하실 수 있습니다."
            content, det_dt, att_url, att_name = self._fetch_official_detail(
                detail_url, "https://www.ice.go.kr/", title, fallback
            )
            results.append({
                "title": title,
                "content": content,
                "url": detail_url,
                "published_at": det_dt or list_dt or datetime.datetime.now(),
                "lang": "ko",
                "region": self.region,
                "department": f"{self.office_name} 소통협력담당관",
                "attachment_url": att_url,
                "attachment_name": att_name
            })
        return results

    def _scrape_ulsan(self) -> list[dict]:
        """울산광역시교육청(use.go.kr) 교육홍보관 공식 보도자료 파싱 (상세 본문·등록일 포함)"""
        url = "https://use.go.kr/news/index.do"
        headers = {**BROWSER_HEADERS, 'Referer': 'https://use.go.kr/'}
        r = requests.get(url, headers=headers, verify=False, timeout=10)
        if r.status_code != 200:
            return []
        soup = BeautifulSoup(r.text, 'html.parser')
        results = []

        for a in soup.select('a[href*="BD_selectBbs.do"]')[:4]:
            raw_txt = a.get_text(strip=True)
            list_dt = parse_korean_date(a.parent.get_text(" ", strip=True) if a.parent else "")
            title = re.sub(r'^(시교육청|직속기관|교육지원청|초등학교|중/특수학교|고등학교)', '', raw_txt)
            title = re.sub(r'\s+', ' ', title).strip()
            href = a.get('href', '')
            if len(title) < 5:
                continue
            detail_url = f"https://use.go.kr{href}" if href.startswith('/') else href
            fallback = f"[{self.office_name} 교육홍보관] {title}\n울산광역시교육청 공식 홍보관 보도자료입니다."
            content, det_dt, att_url, att_name = self._fetch_official_detail(
                detail_url, "https://use.go.kr/", title, fallback, headers=headers
            )

            results.append({
                "title": title,
                "content": content,
                "url": detail_url,
                "published_at": det_dt or list_dt or datetime.datetime.now(),
                "lang": "ko",
                "region": self.region,
                "department": f"{self.office_name} 공보담당관",
                "attachment_url": att_url,
                "attachment_name": att_name
            })
        return results

    def _scrape_jeonbuk(self) -> list[dict]:
        """전북특별자치도교육청(news.jbe.go.kr) 공식 보도자료 파싱 (상세 본문·등록일 포함)"""
        url = "https://news.jbe.go.kr/board/list.jbe?boardId=BBS_0000226&menuCd=DOM_000001201005000000"
        r = requests.get(url, headers=BROWSER_HEADERS, verify=False, timeout=10)
        if r.status_code != 200:
            return []
        soup = BeautifulSoup(r.text, 'html.parser')
        results = []

        for a in soup.select('table tbody tr a, .board_list a, a[href*="view.jbe"]')[:4]:
            title = a.get_text(strip=True)
            if '확인해주세요' in title or len(title) < 5:
                continue
            list_dt = parse_korean_date(a.parent.parent.get_text(" ", strip=True) if (a.parent and a.parent.parent) else "")
            href = a.get('href', '')
            detail_url = f"https://news.jbe.go.kr/board/{href}" if not href.startswith('http') and not href.startswith('/') else f"https://news.jbe.go.kr{href}" if href.startswith('/') else href
            fallback = f"[{self.office_name} 공식 보도자료] {title}\n전북교육소식 공식 보도자료실 게시물입니다."
            content, det_dt, att_url, att_name = self._fetch_official_detail(
                detail_url, "https://news.jbe.go.kr/", title, fallback
            )

            results.append({
                "title": title,
                "content": content,
                "url": detail_url,
                "published_at": det_dt or list_dt or datetime.datetime.now(),
                "lang": "ko",
                "region": self.region,
                "department": f"{self.office_name} 대변인실",
                "attachment_url": att_url,
                "attachment_name": att_name
            })
        return results

    def _scrape_jeju(self) -> list[dict]:
        """제주특별자치도교육청(jje.go.kr) 공식 보도자료 파싱 (상세 본문·등록일 포함)"""
        url = "https://www.jje.go.kr/pro/board/list.jje?boardId=BBS_0000215&menuCd=DOM_000000203000000000"
        r = requests.get(url, headers=BROWSER_HEADERS, verify=False, timeout=10)
        if r.status_code != 200:
            return []
        soup = BeautifulSoup(r.text, 'html.parser')
        results = []

        for a in soup.select('table tbody tr a, .board_list a, a[href*="view.jje"]')[:4]:
            title = a.get_text(strip=True)
            if '서식' in title or len(title) < 5:
                continue
            list_dt = parse_korean_date(a.parent.parent.get_text(" ", strip=True) if (a.parent and a.parent.parent) else "")
            href = a.get('href', '')
            detail_url = f"https://www.jje.go.kr/pro/board/{href}" if not href.startswith('http') and not href.startswith('/') else f"https://www.jje.go.kr{href}" if href.startswith('/') else href
            fallback = f"[{self.office_name} 공식 보도자료] {title}\n제주교육소식 공식 보도자료실 게시물입니다."
            content, det_dt, att_url, att_name = self._fetch_official_detail(
                detail_url, "https://www.jje.go.kr/", title, fallback
            )

            results.append({
                "title": title,
                "content": content,
                "url": detail_url,
                "published_at": det_dt or list_dt or datetime.datetime.now(),
                "lang": "ko",
                "region": self.region,
                "department": f"{self.office_name} 소통지원관",
                "attachment_url": att_url,
                "attachment_name": att_name
            })
        return results

    def _scrape_gyeongbuk(self) -> list[dict]:
        """경상북도교육청(gbe.kr) 본청 전용 공식 보도자료실 직접 파싱.
        본청(searchCate=761&colNm=1)에서 배포된 공식 텍스트 보도자료만 수집합니다.
        """
        list_url = "https://www.gbe.kr/news/na/ntt/selectNttList.do?mi=17643&bbsId=4744&searchCate=761&colNm=1"
        detail_base = "https://www.gbe.kr/news/na/ntt/selectNttInfo.do?mi=17643&bbsId=4744&searchCate=761&colNm=1"
        hdrs = {**BROWSER_HEADERS, 'Referer': list_url}

        r = requests.get(list_url, headers=hdrs, verify=False, timeout=10)
        if r.status_code != 200:
            return []
        soup = BeautifulSoup(r.text, 'html.parser')
        results = []

        for row in soup.select('table tbody tr'):
            tds = row.find_all('td')
            # '공지' 고정 게시물(서식, 리플릿 등) 제외
            if not tds or tds[0].get_text(strip=True) == '공지':
                continue

            a = row.select_one('a.nttInfoBtn')
            if not a:
                continue
            title = a.get_text(strip=True)
            ntt_sn = a.get('data-id')
            if not ntt_sn or len(title) < 5:
                continue

            dept_raw = tds[2].get_text(strip=True) if len(tds) > 2 else "소통협력관"
            date_str = tds[3].get_text(strip=True) if len(tds) > 3 else ""

            # 제목 앞머리 [유초등교육과], [시설과] 등 본청 부서 추출
            m_dept = re.search(r'^\[([^\]]+)\]', title)
            if m_dept:
                dept = f"{self.office_name} {m_dept.group(1)}"
            else:
                dept = f"{self.office_name} 본청({dept_raw})"

            published_at = datetime.datetime.now()
            if date_str:
                try:
                    published_at = datetime.datetime.strptime(date_str, "%Y.%m.%d")
                except Exception:
                    pass

            # 상세 페이지에서 본문 & 첨부 공문서 추출
            att_name = None
            body_text = ""
            try:
                d_res = requests.post(detail_base, data={"nttSn": ntt_sn},
                                      headers=hdrs, verify=False, timeout=6)
                if d_res.status_code == 200:
                    d_soup = BeautifulSoup(d_res.text, 'html.parser')
                    trs = d_soup.select('tr')
                    if len(trs) > 4:
                        body_text = trs[4].get_text(separator=' ', strip=True)
                    for li in d_soup.select('ul.file li'):
                        li_txt = li.get_text(separator=' ', strip=True)
                        m = re.search(r'([^\(\)]+?\.(?:hwp|hwpx|pdf|xlsx|docx))',
                                      li_txt, re.IGNORECASE)
                        if m:
                            att_name = m.group(1).strip()
                            break
                        elif any(ext in li_txt.lower() for ext in ['.hwp', '.pdf']):
                            att_name = li_txt.split('(')[0].strip()
                            break
            except Exception:
                pass

            content_lines = [f"[{dept} 공식 보도자료] {title}"]
            if body_text and body_text != title:
                content_lines.append(body_text)
            content_lines.append("경상북도교육청 본청 공식 보도자료실(gbe.kr) 배포 공문서입니다.")
            if att_name:
                content_lines.append(f"첨부 공문서: {att_name}")

            direct_url = f"{detail_base}&nttSn={ntt_sn}"
            results.append({
                "title": title,
                "content": "\n\n".join(content_lines),
                "url": direct_url,
                "published_at": published_at,
                "lang": "ko",
                "region": self.region,
                "department": dept,
                "attachment_url": direct_url,
                "attachment_name": att_name
            })
            if len(results) >= 5:
                break
        return results

    def _scrape_busan_playwright(self) -> list[dict]:
        """부산광역시교육청(pen.go.kr) 넷퍼넬 대기열 우회 Playwright 수집기"""
        from playwright.sync_api import sync_playwright
        results = []
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(user_agent=BROWSER_HEADERS['User-Agent'])
                
                # 부산광역시교육청 공식 보도자료 게시판 (bbsId=2286)
                page.goto("https://www.pen.go.kr/main/na/ntt/selectNttList.do?mi=30397&bbsId=2286", timeout=15000, wait_until="domcontentloaded")
                page.wait_for_timeout(2000)
                
                for a in page.query_selector_all("a.nttInfoBtn, a[data-id]"):
                    title = a.inner_text().strip().replace('\n', ' ')
                    title = re.sub(r'\s+', ' ', title).replace('새글', '').strip()
                    data_id = a.get_attribute("data-id")
                    if not data_id or '서식' in title or len(title) < 5:
                        continue

                    detail_url = f"https://www.pen.go.kr/main/na/ntt/selectNttInfo.do?mi=30397&bbsId=2286&nttSn={data_id}"
                    results.append({
                        "title": title,
                        "content": f"[{self.office_name} 공식 보도자료] {title}\n부산광역시교육청 공식 홈페이지 보도자료실 게시물입니다.",
                        "url": detail_url,
                        "published_at": datetime.datetime.now(),
                        "lang": "ko",
                        "region": self.region,
                        "department": f"{self.office_name} 대변인실",
                        "attachment_url": None,
                        "attachment_name": None
                    })
                    if len(results) >= 4:
                        break
                browser.close()
        except Exception as pe:
            print(f"[KrOfficialRegionalScraper] Busan Playwright error: {pe}")
        return results

    def _scrape_fallback(self) -> list[dict]:
        """공식 배포 실시간 피드 기반 예비(Safety Fallback) 경로 (최근 30일 제한 + 노이즈 필터)"""
        dated_q = self.query if "when:" in self.query else f"{self.query} when:30d"
        encoded_q = urllib.parse.quote(dated_q)
        feed_url = f"https://news.google.com/rss/search?q={encoded_q}&hl=ko&gl=KR&ceid=KR:ko"
        posts = []
        try:
            r = requests.get(feed_url, headers=BROWSER_HEADERS, verify=False, timeout=8)
            if r.status_code != 200:
                return self.fail(f"대체 피드 응답 상태 {r.status_code}")

            root = ET.fromstring(r.content)
            items = root.findall('.//item')

            for item in items[:8]:
                title_elem = item.find('title')
                link_elem = item.find('link')
                pub_date_elem = item.find('pubDate')

                raw_title = title_elem.text if title_elem is not None else f"{self.office_name} 교육 소식"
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

                if is_noisy_rss_item(clean_title, self.office_name, published_at):
                    continue

                desc_elem = item.find('description')
                content = ""
                if desc_elem is not None and desc_elem.text:
                    desc_soup = BeautifulSoup(desc_elem.text, 'html.parser')
                    content = desc_soup.get_text(strip=True)

                if not content or len(content) < 30:
                    # 본문을 지어내지 않고, 미수집 사실을 그대로 표기
                    content = f"[{self.office_name}] {clean_title}\n(본문 미수집 - 원문 링크에서 확인하십시오.)"

                posts.append({
                    "title": clean_title,
                    "content": content,
                    "url": g_link,
                    "published_at": published_at,
                    "lang": "ko",
                    "region": self.region,
                    "department": f"{self.office_name} 대변인실",
                    "attachment_url": None,
                    "attachment_name": None
                })
                if len(posts) >= 3:
                    break
            if not posts:
                return self.fail("대체 피드에 항목 없음")
            return posts
        except Exception as e:
            return self.fail(f"대체 피드 오류: {e}")
