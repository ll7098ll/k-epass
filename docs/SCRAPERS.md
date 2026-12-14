# K-EPASS 수집 엔진 및 42개 채널(5대 데이터군) 레퍼런스

K-EPASS 백엔드 수집 엔진(`backend/scrapers/`)은 대한민국 중앙·지방 교육행정기관, 해외 11개국·국제기구의 **공식 보도자료 28개 채널**에 더해, **국책연구기관(4)·교육 전문언론(4)·정책/입법(3)·해외/학술(3) 14개 확장 채널**을 통합하여 총 **42개 채널 · 5대 데이터군**을 병렬 수집합니다.

---

## 0. 5대 데이터군 요약 (`ALL_SOURCE_GROUPS`)

| 데이터군 (`doc_type`) | 채널 수 | 구현 모듈 | 비고 |
| :--- | :---: | :--- | :--- |
| `press` (공식 보도자료) | 28 | `kr_scraper.py`, `kr_official_regional_scraper.py`, `global_scraper.py` | 교육부 1 + 16개 시도교육청 + 해외 11개 기관 |
| `research` (국책연구기관) | 4 | `extended_scrapers.py` | KEDI · KICE · KERIS · KRIVET |
| `media` (교육 전문언론) | 4 | `extended_scrapers.py` | 한국교육신문 · 에듀프레스 · 한국대학신문 · 베리타스알파 |
| `legislation` (정책·입법) | 3 | `extended_scrapers.py` | 정책브리핑(교육) · 국회 교육위 · 교육부 법령예고 |
| `academic` (해외·학술) | 3 | `extended_scrapers.py` | arXiv 교육/AI Atom API · World Bank · Brookings |

---

## 1. 공식 보도자료 (`press`, 28개 채널)

### 1.1 중앙 행정기관 (1개 채널)

| 기관명 | 구현 클래스 | 수집 방식 | 추출 항목 |
| :--- | :--- | :--- | :--- |
| **대한민국 교육부** (`moe.go.kr`) | `KrMinistryOfficialScraper` (`kr_scraper.py`) | 공식 보도자료 게시판 HTML 직접 파싱 + 상세 페이지 크롤링 | 제목, 등록일, 담당부서, 원문 본문, 상세 URL, 첨부파일(`.hwpx`/`.pdf`) 링크 및 파일명 |

### 1.2 전국 16개 시도교육청 (16개 채널)

`get_all_16_regional_scrapers()`는 3계층 복원력 구조의 `KrOfficialRegionalScraper`(`kr_official_regional_scraper.py`)를 생성합니다.

- **Tier 1 (직접 공식 HTML 파싱)**: 교육청 공식 보도자료 게시판 및 상세 페이지를 직접 파싱해 원문과 첨부파일을 추출합니다.
- **Tier 2 (Playwright 헤드리스 브라우저)**: NetFunnel·동적 렌더링 보안 페이지에 대해 Chromium 헤드리스 브라우저로 우회 수집합니다.
- **Tier 3 (공식 보도자료 RSS 피드 폴백)**: 전용 직접 파서가 없는 교육청 또는 Tier 1/2 점검·오류 시 Google News RSS 기반 공식 보도자료 피드로 자동 전환합니다.

| # | 교육청명 | 관할 지역 (`region`) | 기본 수집 계층 | 공식 대상 URL / 비고 |
| :-: | :--- | :--- | :--- | :--- |
| 1 | 경기도교육청 | `경기` | Tier 1 (직접 HTML) | `https://www.goe.go.kr/goe/na/ntt/selectNttList.do?mi=10102&bbsId=1922` |
| 2 | 서울시교육청 | `서울` | Tier 1 (직접 HTML) | `https://enews.sen.go.kr/news/list.do?step1=3&step2=1` |
| 3 | 인천시교육청 | `인천` | Tier 1 (직접 HTML) | `https://www.ice.go.kr/ice/na/ntt/selectNttList.do?mi=11620&bbsId=1519` |
| 4 | 울산시교육청 | `울산` | Tier 1 (직접 HTML) | `https://use.go.kr/news/index.do` |
| 5 | 전북교육청 | `전북` | Tier 1 (직접 HTML) | `https://news.jbe.go.kr/board/list.jbe?boardId=BBS_0000226` |
| 6 | 제주도교육청 | `제주` | Tier 1 (직접 HTML) | `https://www.jje.go.kr/pro/board/list.jje?boardId=BBS_0000215` |
| 7 | 경북교육청 | `경북` | Tier 1 (직접 HTML) | `https://www.gbe.kr/news/na/ntt/selectNttList.do?mi=17643&bbsId=4744` |
| 8 | 부산시교육청 | `부산` | Tier 2 (Playwright) | `https://www.pen.go.kr/main/na/ntt/selectNttList.do?mi=30397&bbsId=2286` |
| 9 | 대구시교육청 | `대구` | Tier 3 (RSS 피드) | `"대구시교육청"+보도자료` |
| 10 | 대전시교육청 | `대전` | Tier 3 (RSS 피드) | `"대전시교육청"+보도자료` |
| 11 | 세종시교육청 | `세종` | Tier 3 (RSS 피드) | `"세종시교육청"+보도자료` |
| 12 | 강원도교육청 | `강원` | Tier 3 (RSS 피드) | `"강원도교육청"+보도자료` |
| 13 | 충북교육청 | `충북` | Tier 3 (RSS 피드) | `"충북교육청"+보도자료` |
| 14 | 충남교육청 | `충남` | Tier 3 (RSS 피드) | `"충남교육청"+보도자료` |
| 15 | 광주전남통합교육청 | `광주·전남` | Tier 3 (RSS 피드) | `("광주전남" 교육청 OR "광주시교육청" OR "전남교육청")+보도자료` |
| 16 | 경남교육청 | `경남` | Tier 3 (RSS 피드) | `"경남교육청"+보도자료` |

### 1.3 해외 교육선진국 및 국제기구 (11개 채널)

`GlobalGovScraper`(`global_scraper.py`)는 `GLOBAL_SOURCES_REGISTRY`에 등록된 11개 해외 기관에서 영문/다국어 정책 소식을 수집하며, 원문을 변조 없이 보존하고 `TranslationAgent`가 국가/기관 키워드 태그를 자동 부여합니다.

| # | 기관명 | 국가/기구 | 지역 태그 (`region`) | 수집 방식 |
| :-: | :--- | :--- | :--- | :--- |
| 1 | 영국 교육부 (DfE) | 영국 | `해외/영국` | 공식 Atom 피드 (`gov.uk/.../department-for-education.atom`) |
| 2 | 미국 교육부 (ED) | 미국 | `해외/미국` | 공식 보도자료 RSS 쿼리 |
| 3 | OECD 교육국 (OECD) | OECD | `국제기구/OECD` | PISA·교육정책 RSS 쿼리 |
| 4 | 유네스코 교육 (UNESCO) | 유네스코 | `국제기구/UNESCO` | Global Education RSS 쿼리 |
| 5 | 호주 연방 교육부 | 호주 | `해외/호주` | 연방 교육정책 RSS 쿼리 |
| 6 | 싱가포르 교육부 (MOE) | 싱가포르 | `해외/싱가포르` | 학교·교육과정 RSS 쿼리 |
| 7 | 일본 문부과학성 (MEXT) | 일본 | `해외/일본` | 문부과학성·MEXT RSS 쿼리 |
| 8 | 캐나다 교육협의회 | 캐나다 | `해외/캐나다` | 교육정책 RSS 쿼리 |
| 9 | 핀란드 교육청 (EDUFI) | 핀란드 | `해외/핀란드` | 국가교육청 RSS 쿼리 |
| 10 | 독일 교육연구부 (BMBF) | 독일 | `해외/독일` | BMBF 정책 RSS 쿼리 |
| 11 | 에스토니아 교육부 | 에스토니아 | `해외/에스토니아` | 디지털 교육정책 RSS 쿼리 |

---

## 2. 4대 확장 데이터군 (`extended_scrapers.py`, 14개 채널)

`ExtendedSourceScraper`와 `EXTENDED_SOURCES_REGISTRY`는 Google News RSS 세마포어(`_GNEWS_SEM`, 동시 2요청 페이싱으로 HTTP 429 방지), `korea.kr` 공식 RSS(장애 시 도메인 필터 폴백), `arXiv` 공식 Atom API를 지원합니다.

| # | 데이터군 (`doc_type`) | 채널명 | 지역 태그 | 수집 방식 |
| :-: | :--- | :--- | :--- | :--- |
| 29 | `research` | 한국교육개발원 (KEDI) | `전국/중앙` | 기관·보고서 특화 RSS |
| 30 | `research` | 한국교육과정평가원 (KICE) | `전국/중앙` | 수능·교육과정·성취도 특화 RSS |
| 31 | `research` | 한국교육학술정보원 (KERIS) | `전국/중앙` | 디지털교육·AI·에듀테크 특화 RSS |
| 32 | `research` | 한국직업능력연구원 (KRIVET) | `전국/중앙` | 직업·진로·평생학습 특화 RSS |
| 33 | `media` | 한국교육신문 | `전국/중앙` | `site:hangyo.com` 도메인 RSS |
| 34 | `media` | 에듀프레스 | `전국/중앙` | `site:edupress.kr` 도메인 RSS |
| 35 | `media` | 한국대학신문 | `전국/중앙` | `site:unn.net` 도메인 RSS |
| 36 | `media` | 베리타스알파 | `전국/중앙` | `site:veritas-a.com` 도메인 RSS |
| 37 | `legislation` | 대한민국 정책브리핑 (교육) | `전국/중앙` | `korea.kr/rss/policy.xml` 교육 키워드 선별 (+ 폴백) |
| 38 | `legislation` | 국회 교육위원회 의안·입법 | `전국/중앙` | 법안·개정안·입법예고·의결 특화 RSS |
| 39 | `legislation` | 교육부 법령·행정예고 | `전국/중앙` | 입법·행정예고·시행령·고시 특화 RSS |
| 40 | `academic` | arXiv 교육·AI 논문 | `국제기구/학술` | arXiv 공식 Atom API (`cs.CY`/`cs.AI`) + PDF 첨부 링크 |
| 41 | `academic` | World Bank Education | `국제기구/WorldBank` | 글로벌 교육정책 리포트 영문 RSS |
| 42 | `academic` | Brookings 교육정책연구소 | `해외/미국` | `site:brookings.edu` 교육정책 영문 RSS |

---

## 3. 데이터 진위 · URL 정규화 · 수집기 확장 규약

1. **데이터 진위 원칙 (`BaseScraper.fail`)**: 네트워크 오류·차단·파싱 실패 시 가짜 mock 데이터를 절대 반환하지 않고 `[]`(0건)를 반환합니다. Mock 시연 데이터는 `mock_mode=True`일 때만 `is_sample=True` 플래그와 함께 반환됩니다.
2. **URL 정규화 및 이중 중복 차단**: `normalize_url()`이 `utm_*`, `fbclid`, `gclid`, `ref` 파라미터와 URL 프래그먼트를 제거하며, `main.py`는 URL `UNIQUE` 조회 + 최근 14일 동일 `(source_name, title)` 조회로 중복 적재를 차단합니다.
3. **신규 채널 추가 방법**:
   - 확장 데이터군(`research`/`media`/`legislation`/`academic`) 채널은 `backend/scrapers/extended_scrapers.py`의 `EXTENDED_SOURCES_REGISTRY`에 항목을 추가합니다.
   - 전용 HTML 파서가 필요한 경우 `BaseScraper`를 상속하거나 `KrOfficialRegionalScraper`에 `_scrape_<region>()`을 추가합니다.
   - 반환 딕셔너리 표준 스키마:
     ```python
     {
         "title": "문서 제목",
         "content": "본문 텍스트",
         "url": "https://... (중복 제거 고유 키)",
         "published_at": datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None),
         "lang": "ko",                 # 해외 문서는 "en" 등
         "region": "전국/중앙",         # 예: "대전", "해외/미국", "국제기구/학술"
         "department": "담당 부서/기관",
         "doc_type": "press",          # press | research | media | legislation | academic
         "attachment_url": None,       # 선택
         "attachment_name": None,      # 선택
     }
     ```
