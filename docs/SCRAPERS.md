# K-EPASS 수집 엔진 및 28개 채널 레퍼런스

K-EPASS 백엔드 수집 엔진(`backend/scrapers/`)은 대한민국 중앙 교육행정기관, 전국 16개 시도교육청, 그리고 해외 11개 교육선진국 및 국제기구 등 총 **28개 채널**에서 교육정책 보도자료를 수집합니다.

---

## 1. 중앙 행정기관 (1개 채널)

| 기관명 | 구현 클래스 | 수집 방식 | 추출 항목 |
| :--- | :--- | :--- | :--- |
| **대한민국 교육부** (`moe.go.kr`) | `KrMinistryOfficialScraper` (`kr_scraper.py`) | 공식 보도자료 게시판 HTML 직접 파싱 + 상세 페이지 크롤링 | 제목, 등록일, 담당부서, 원문 본문, 상세 URL, 첨부파일(`.hwpx`/`.pdf`) 링크 및 파일명 |

---

## 2. 전국 16개 시도교육청 (16개 채널)

`get_all_16_regional_scrapers()`는 모든 시도교육청에 대해 3계층 복원력 구조의 `KrOfficialRegionalScraper`(`kr_official_regional_scraper.py`)를 인스턴스화합니다.

- **Tier 1 (직접 공식 HTML 파싱)**: 교육청 공식 보도자료 게시판 및 상세 페이지를 직접 파싱하여 원문과 첨부파일을 추출합니다.
- **Tier 2 (Playwright 헤드리스 브라우저)**: NetFunnel/동적 렌더링 보안 페이지에 대해 Chromium 헤드리스 브라우저로 우회 수집합니다.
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

---

## 3. 해외 교육선진국 및 국제기구 (11개 채널)

`GlobalGovScraper`(`global_scraper.py`)는 `GLOBAL_SOURCES_REGISTRY`에 등록된 11개 해외 기관에서 영문/다국어 정책 소식을 수집하며, 수집된 문서는 `lang != "ko"`로 표기되어 파이프라인에서 `TranslationAgent`의 영한 번역 단계를 거칩니다.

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

## 4. 수집기 확장 가이드

새로운 기관이나 시도교육청 Tier 1 직접 파서를 추가할 때는 다음 규약을 따릅니다.

1. `backend/scrapers/base_scraper.py`의 `BaseScraper`를 상속하거나, 시도교육청 직접 파서라면 `KrOfficialRegionalScraper`에 `_scrape_<region>()` 메서드를 추가합니다.
2. 각 수집 항목은 다음 딕셔너리 스키마를 준수합니다.

```python
{
    "title": "보도자료 제목",
    "content": "본문 텍스트",
    "url": "https://... (중복 제거 고유 키)",
    "published_at": datetime.datetime.now(),
    "lang": "ko",                 # 해외 문서는 "en" 등
    "region": "지역명",            # 예: "대전", "해외/프랑스"
    "department": "담당 부서명",
    "attachment_url": None,       # 선택
    "attachment_name": None,      # 선택
}
```

3. 네트워크 타임아웃(`timeout=6~15`)과 예외 처리 후 안전한 폴백(Tier 3 RSS 또는 `get_mock_data()`)을 유지하여 단일 사이트 장애가 전체 28개 채널 파이프라인을 중단시키지 않도록 보장하세요.
