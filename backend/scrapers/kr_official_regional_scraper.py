import requests
import urllib3
import urllib.parse
import re
import datetime
from bs4 import BeautifulSoup
from scrapers.base_scraper import BaseScraper
from scrapers.extended_scrapers import is_noisy_rss_item
from parsers.attachment_parser import extract_article_body_from_html, parse_korean_date
from parsers.article_fetcher import extract_attachment_links_from_html, fetch_full_article
import xml.etree.ElementTree as ET

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

BROWSER_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
    'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7'
}

# 추가 시도교육청 공식 보도자료실 직접 수집 설정 (1차 공식 HTML 시도 -> 장애/차단 시 자동 RSS 폴백)
EXTRA_DIRECT_REGIONAL_BOARDS: dict[str, dict] = {
    "대구": {
        "list_url": "https://www.dge.go.kr/main/na/ntt/selectNttList.do?mi=5186&bbsId=1047",
        "detail_tpl": "https://www.dge.go.kr/main/na/ntt/selectNttInfo.do?mi=5186&bbsId=1047&nttSn={ntt_sn}",
        "origin": "https://www.dge.go.kr/",
        "dept": "대구시교육청 대변인실",
    },
    "대전": {
        "list_url": "https://www.dje.go.kr/boardCnts/list.do?boardID=54&m=030202&s=dje",
        "origin": "https://www.dje.go.kr/",
        "dept": "대전시교육청 공보관실",
    },
    "세종": {
        "list_url": "https://www.sje.go.kr/sje/na/ntt/selectNttList.do?mi=52112&bbsId=108",
        "detail_tpl": "https://www.sje.go.kr/sje/na/ntt/selectNttInfo.do?mi=52112&bbsId=108&nttSn={ntt_sn}",
        "origin": "https://www.sje.go.kr/",
        "dept": "세종시교육청 소통담당관",
    },
    "강원": {
        "list_url": "https://www.gwe.go.kr/main/bbs/list.do?key=bTIzMDcyMDE1MzcyMjI=",
        "origin": "https://www.gwe.go.kr/",
        "dept": "강원도교육청 대변인실",
    },
    "충북": {
        "list_url": "https://www.cbe.go.kr/cbe/na/ntt/selectNttList.do?mi=11716&bbsId=1798",
        "detail_tpl": "https://www.cbe.go.kr/cbe/na/ntt/selectNttInfo.do?mi=11716&bbsId=1798&nttSn={ntt_sn}",
        "origin": "https://www.cbe.go.kr/",
        "dept": "충북교육청 공보관실",
    },
    "충남": {
        "list_url": "https://www.cne.go.kr/boardCnts/list.do?boardID=53&m=030101&s=cne",
        "origin": "https://www.cne.go.kr/",
        "dept": "충남교육청 소통담당관",
    },
    "경남": {
        "list_url": "https://www.gne.go.kr/index.gne?menuCd=DOM_000000135001001000",
        "origin": "https://www.gne.go.kr/",
        "dept": "경남교육청 홍보담당관",
    },
}


class KrOfficialRegionalScraper(BaseScraper):
    """
    전국 16개 시도교육청 공식 홈페이지 보도자료실 전수 수집기 (v3.5).
    - Tier 1: 공식 웹사이트 직접 파싱 (경기, 서울, 인천, 울산, 전북, 제주, 경북 + eGovFrame 시도교육청)
    - Tier 2: 넷퍼넬/보안 차단 사이트 헤드리스 브라우저(Playwright) 상세 페이지 본문 수집
    - Tier 3: 기관 점검 시 실시간 공식 배포 피드 + 원문 추출기 자동 안전 대체(Fallback)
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
            else:
                for reg_key, cfg in EXTRA_DIRECT_REGIONAL_BOARDS.items():
                    if reg_key in self.region:
                        posts = self._scrape_generic_official_board(cfg)
                        break

            if posts and len(posts) > 0:
                print(f"[KrOfficialRegionalScraper] Successfully collected {len(posts)} DIRECT official press releases for {self.office_name} ({self.region}).")
                return posts
        except Exception as e:
            print(f"[KrOfficialRegionalScraper] Direct official scrape error for {self.office_name}: {e}. Activating fallback...")

        # 2. Fallback: 공식 언론 배포 피드 (+ 원문 해석/추출)
        return self._scrape_fallback()

    def _fetch_official_detail(
        self,
        detail_url: str,
        origin: str,
        title: str,
        fallback_content: str,
        headers: dict | None = None,
        cookies=None,
    ) -> tuple[str, datetime.datetime | None, str | None, str | None]:
        """시도교육청 보도자료 상세 페이지에서 본문(최대 8,000자) · 실제 게시일 · 첨부 공문서 링크를 추출합니다."""
        body = ""
        pub_dt = None
        att_url = None
        att_name = None
        try:
            req_headers = {**(headers or BROWSER_HEADERS)}
            req_headers.setdefault("Referer", origin)
            r_det = requests.get(
                detail_url,
                headers=req_headers,
                cookies=cookies,
                verify=False,
                timeout=8,
            )
            if r_det.status_code == 200:
                html_txt = r_det.text
                body = extract_article_body_from_html(html_txt, title=title, max_chars=8000)
                s_det = BeautifulSoup(html_txt, "html.parser")
                # 상세 페이지 메타 영역에서 실제 등록일 탐색 (전용 메타 클래스 우선 -> 일반 셀 보조)
                for sel in (".date, .reg_date, .info, .view_info, .board_info", "th, td, dd, span"):
                    for meta_el in s_det.select(sel)[:35]:
                        txt = meta_el.get_text(" ", strip=True)
                        if len(txt) <= 45:
                            parsed_dt = parse_korean_date(txt, allow_future=False)
                            if parsed_dt is not None:
                                pub_dt = parsed_dt
                                break
                    if pub_dt is not None:
                        break
                # 공식 첨부파일(.hwpx > .pdf > .hwp > .docx) 우선 탐색
                att_url, att_name = extract_attachment_links_from_html(html_txt, detail_url)
        except Exception:
            pass
        return (body if len(body) >= 40 else fallback_content), pub_dt, att_url, att_name

    def _scrape_generic_official_board(self, cfg: dict) -> list[dict]:
        """표준 eGovFrame / 관공서 보도자료 게시판 공통 직접 수집기."""
        list_url = cfg["list_url"]
        origin = cfg["origin"]
        detail_tpl = cfg.get("detail_tpl")
        dept = cfg.get("dept", f"{self.office_name} 대변인실")
        hdrs = {**BROWSER_HEADERS, "Referer": origin}
        r = requests.get(list_url, headers=hdrs, verify=False, timeout=9)
        if r.status_code != 200:
            return []
        cookies = getattr(r, "cookies", None)
        soup = BeautifulSoup(r.text, "html.parser")
        results: list[dict] = []
        seen: set[str] = set()

        anchors = soup.select(
            'a.nttInfoBtn, a[data-id], table tbody tr td a[href*="view"], '
            'table tbody tr td a[href*="selectNttInfo"], .board_list a'
        )
        for a in anchors:
            raw_title = a.get("title") or a.get_text(" ", strip=True)
            title = re.sub(r"\s+", " ", raw_title).replace("새글", "").strip()
            if len(title) < 6 or title in seen or "공지" == title or "서식" in title:
                continue
            ntt_sn = a.get("data-id")
            href = (a.get("href") or "").strip()
            if ntt_sn and detail_tpl:
                detail_url = detail_tpl.format(ntt_sn=ntt_sn)
            elif href and not href.lower().startswith(("javascript:", "#")):
                detail_url = urllib.parse.urljoin(origin, href)
            else:
                continue
            seen.add(title)
            row_txt = a.parent.parent.get_text(" ", strip=True) if (a.parent and a.parent.parent) else ""
            list_dt = parse_korean_date(row_txt)
            fallback = f"[{self.office_name} 공식 보도자료] {title}\n{self.office_name} 공식 보도자료실 게시물입니다."
            content, det_dt, att_url, att_name = self._fetch_official_detail(
                detail_url, origin, title, fallback, headers=hdrs, cookies=cookies
            )
            results.append({
                "title": title,
                "content": content,
                "url": detail_url,
                "canonical_url": detail_url,
                "content_source": "html_body" if content != fallback else "fallback_stub",
                "published_at": det_dt or list_dt or datetime.datetime.now(),
                "lang": "ko",
                "region": self.region,
                "department": dept,
                "attachment_url": att_url,
                "attachment_name": att_name,
            })
            if len(results) >= 4:
                break
        return results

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

            # 상세 페이지에서 본문 & 실제 첨부 공문서 링크 추출
            direct_url = f"{detail_base}&nttSn={ntt_sn}"
            att_url = None
            att_name = None
            body_text = ""
            try:
                d_res = requests.post(
                    detail_base,
                    data={"nttSn": ntt_sn},
                    headers=hdrs,
                    verify=False,
                    timeout=8,
                )
                if d_res.status_code == 200:
                    body_text = extract_article_body_from_html(d_res.text, title=title, max_chars=8000)
                    att_url, att_name = extract_attachment_links_from_html(d_res.text, direct_url)
                    if not body_text or len(body_text) < 40:
                        d_soup = BeautifulSoup(d_res.text, 'html.parser')
                        trs = d_soup.select('tr')
                        if len(trs) > 4:
                            body_text = trs[4].get_text(separator='\n', strip=True)
                    if not att_name:
                        d_soup = BeautifulSoup(d_res.text, 'html.parser')
                        for li in d_soup.select('ul.file li'):
                            li_txt = li.get_text(separator=' ', strip=True)
                            m = re.search(r'([^\(\)]+?\.(?:hwp|hwpx|pdf|xlsx|docx))', li_txt, re.IGNORECASE)
                            if m:
                                att_name = m.group(1).strip()
                                break
            except Exception:
                pass

            if body_text and len(body_text) >= 40 and body_text != title:
                content = body_text
                c_source = "html_body"
            else:
                content_lines = [f"[{dept} 공식 보도자료] {title}"]
                if body_text and body_text != title:
                    content_lines.append(body_text)
                content_lines.append("경상북도교육청 본청 공식 보도자료실(gbe.kr) 배포 공문서입니다.")
                if att_name:
                    content_lines.append(f"첨부 공문서: {att_name}")
                content = "\n\n".join(content_lines)
                c_source = "fallback_stub"

            results.append({
                "title": title,
                "content": content,
                "url": direct_url,
                "canonical_url": direct_url,
                "content_source": c_source,
                "published_at": published_at,
                "lang": "ko",
                "region": self.region,
                "department": dept,
                "attachment_url": att_url,
                "attachment_name": att_name
            })
            if len(results) >= 5:
                break
        return results

    def _scrape_busan_playwright(self) -> list[dict]:
        """부산광역시교육청(pen.go.kr) Playwright 목록+상세 본문/첨부 수집기"""
        from playwright.sync_api import sync_playwright
        results = []
        try:
            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(user_agent=BROWSER_HEADERS['User-Agent'])

                page.goto(
                    "https://www.pen.go.kr/main/na/ntt/selectNttList.do?mi=30397&bbsId=2286",
                    timeout=15000,
                    wait_until="domcontentloaded",
                )
                page.wait_for_timeout(1800)

                candidates: list[tuple[str, str]] = []
                for a in page.query_selector_all("a.nttInfoBtn, a[data-id]"):
                    title = a.inner_text().strip().replace('\n', ' ')
                    title = re.sub(r'\s+', ' ', title).replace('새글', '').strip()
                    data_id = a.get_attribute("data-id")
                    if not data_id or '서식' in title or len(title) < 5:
                        continue
                    detail_url = f"https://www.pen.go.kr/main/na/ntt/selectNttInfo.do?mi=30397&bbsId=2286&nttSn={data_id}"
                    candidates.append((title, detail_url))
                    if len(candidates) >= 4:
                        break

                for title, detail_url in candidates:
                    content = f"[{self.office_name} 공식 보도자료] {title}\n부산광역시교육청 공식 홈페이지 보도자료실 게시물입니다."
                    c_source = "fallback_stub"
                    pub_dt = datetime.datetime.now()
                    att_url = None
                    att_name = None
                    try:
                        page.goto(detail_url, timeout=10000, wait_until="domcontentloaded")
                        page.wait_for_timeout(700)
                        det_html = page.content()
                        extracted = extract_article_body_from_html(det_html, title=title, max_chars=8000)
                        if len(extracted) >= 40:
                            content = extracted
                            c_source = "html_body"
                        att_url, att_name = extract_attachment_links_from_html(det_html, detail_url)
                        det_soup = BeautifulSoup(det_html, "html.parser")
                        for meta_el in det_soup.select(".date, .reg_date, .info, td, dd, span")[:30]:
                            txt = meta_el.get_text(" ", strip=True)
                            if len(txt) <= 45:
                                parsed_dt = parse_korean_date(txt, allow_future=False)
                                if parsed_dt is not None:
                                    pub_dt = parsed_dt
                                    break
                    except Exception:
                        pass

                    results.append({
                        "title": title,
                        "content": content,
                        "url": detail_url,
                        "canonical_url": detail_url,
                        "content_source": c_source,
                        "published_at": pub_dt,
                        "lang": "ko",
                        "region": self.region,
                        "department": f"{self.office_name} 대변인실",
                        "attachment_url": att_url,
                        "attachment_name": att_name,
                    })
                browser.close()
        except Exception as pe:
            print(f"[KrOfficialRegionalScraper] Busan Playwright error: {pe}")
        return results

    def _scrape_fallback(self) -> list[dict]:
        """공식 배포 실시간 피드 기반 예비(Safety Fallback) 경로 (최근 30일 제한 + 노이즈 필터 + 원문 해석)"""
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

                canonical_url = g_link
                c_source = "rss_summary"
                att_url = None
                att_name = None
                fetched = fetch_full_article(
                    g_link,
                    title=clean_title,
                    doc_type="press",
                    source_name=self.office_name,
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

                if not content or len(content) < 30:
                    content = f"[{self.office_name}] {clean_title}\n(본문 미수집 - 원문 링크에서 확인하십시오.)"
                    c_source = "fallback_stub"

                posts.append({
                    "title": clean_title,
                    "content": content,
                    "url": g_link,
                    "canonical_url": canonical_url,
                    "content_source": c_source,
                    "published_at": published_at,
                    "lang": "ko",
                    "region": self.region,
                    "department": f"{self.office_name} 대변인실",
                    "attachment_url": att_url,
                    "attachment_name": att_name,
                })
                if len(posts) >= 3:
                    break
            if not posts:
                return self.fail("대체 피드에 항목 없음")
            return posts
        except Exception as e:
            return self.fail(f"대체 피드 오류: {e}")
