<div align="center">

![K-EPASS · 교육정책 분석평가 지원시스템 Banner](./docs/assets/banner.svg)

# K-EPASS · 교육정책 분석평가 지원시스템 (v3.1)

**J.A.R.V.I.S. 스타일 듀얼 테마 통합 상황실 · 60fps 대한민국 16시도/글로벌/3D 글로브 전략 지도 · 42개 채널 실시간 수집 · 1차 공문서(HWPX/PDF) 파싱 · 비교분석 스튜디오 · 네이티브 HWPX/DOCX 보고서 · 로컬 AI/MCP 플랫폼**  
*Korea Educational Policy Analysis & Support System (v3.1 · Dual-Theme OPS Center · 60fps Tactical Map · FTS5 · HWPX/PDF · Compare Studio · Watchlist · Opt-in Local AI & MCP · Zero API Key Default)*

[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-SSE_APScheduler-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-19_Vite_8_Tailwind_v4-20232A?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev/)
[![Map](https://img.shields.io/badge/Tactical_Map-d3--geo_60fps_Offline-0EA5E9?style=flat-square)](./ARCHITECTURE.md)
[![Engine](https://img.shields.io/badge/Engine-Zero_API_Key_Local-1D4ED8?style=flat-square)](./ARCHITECTURE.md)
[![Channels](https://img.shields.io/badge/Channels-42_Sources_(5_Groups)-059669?style=flat-square)](./docs/SCRAPERS.md)
[![CI](https://github.com/ll7098ll/k-epass/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ll7098ll/k-epass/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-2563EB?style=flat-square&logo=githubpages&logoColor=white)](https://ll7098ll.github.io/k-epass/)
[![License: MIT](https://img.shields.io/badge/License-MIT-1D4ED8?style=flat-square)](./LICENSE)

[🌐 라이브 웹 대시보드](https://ll7098ll.github.io/k-epass/) · [✨ 핵심 기능](#-핵심-기능) · [🔄 아키텍처](#-아키텍처-및-워크플로) · [📊 42개 수집 채널](#-42개-수집-채널-5대-데이터군) · [🚀 빠른 시작](#-빠른-시작-quick-start) · [📚 개발 문서 허브](#-개발-문서-허브) · [📁 프로젝트 구조](#-프로젝트-구조-directory-structure)

</div>

---

## ✨ 핵심 기능

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/assets/icons/f1.svg" width="32" align="left" hspace="10" alt="듀얼 테마 통합 상황실 및 60fps 3시점 전략 지도" />
      <strong>J.A.R.V.I.S. 듀얼 테마 상황실 &amp; 60fps 3시점 전략 지도</strong><br/><br/>
      <code>DAYLIGHT LAB</code>(라이트 기본) ↔ <code>OBSIDIAN OPS</code>(다크) 홍채 전환을 지원하며, 외부 지도 키 없이 <code>d3-geo</code> + Canvas 2D로 <strong>대한민국 16시도(대구+군위·광주전남 통합 반영)</strong> · <strong>글로벌 평면</strong> · <strong>3D 회전 글로브</strong>, 래디얼 HUD, 42채널 LED 센서, 타임라인 리플레이를 60fps로 관제합니다.
    </td>
    <td width="50%" valign="top">
      <img src="./docs/assets/icons/f2.svg" width="32" align="left" hspace="10" alt="42개 채널 5대 데이터군 실시간 오토세이브 및 FTS5" />
      <strong>42개 채널 오토세이브 · FTS5 &amp; 1차 공문서(HWPX/PDF) 파싱</strong><br/><br/>
      교육부·16개 시도교육청·해외 11개국·국책연구·교육언론·입법·arXiv 총 42개 채널을 <code>APScheduler</code> + <code>SSE(/api/stream)</code>로 수집·매 채널 텔레메트리 송출하고, SQLite FTS5(<code>trigram</code>) 검색 및 첨부 <code>.hwpx</code>/<code>.pdf</code> 텍스트·예산·일정 추출을 Zero API Key로 수행합니다.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/assets/icons/f3.svg" width="32" align="left" hspace="10" alt="60fps 키워드 지식 연결망 스튜디오 및 6대 챕터 보고서" />
      <strong>비교분석 스튜디오 · 60fps 연결망 &amp; 네이티브 HWPX/DOCX</strong><br/><br/>
      급상승 의제(Burst)·16개 시도 확산 히트맵·국내 vs 해외 대조·5단계 정책 생애주기·일정 캘린더·60fps 연결망(PNG 저장)을 제공하고, 상황실 필터와 연동된 6대 챕터 보고서를 네이티브 <code>.hwpx</code>/<code>.docx</code> 공문서 및 A4 백지 인쇄로 즉시 출력합니다.
    </td>
    <td width="50%" valign="top">
      <img src="./docs/assets/icons/f4.svg" width="32" align="left" hspace="10" alt="워크스페이스 · 워치리스트 · 선택형 로컬 AI 및 MCP" />
      <strong>워크스페이스 · 워치리스트 · <code>⌘K</code> 콘솔 &amp; 선택형 로컬 AI · MCP</strong><br/><br/>
      SQLite 스크랩 폴더·검토 메모, 카드/테이블/스플릿 3모드 피드, <code>⌘K</code> 슬래시 명령(<code>/focus</code>·<code>/map</code>·<code>/theme</code>·<code>/ask</code>), 워치리스트 경보(SSE·Webhook·맞춤 RSS), 선택형 로컬 Ollama 및 6도구 <strong>MCP 서버(<code>backend/mcp_server.py</code>)</strong>를 지원합니다.
    </td>
  </tr>
</table>

---

## 🔄 아키텍처 및 워크플로

<div align="center">

![K-EPASS Architecture & Workflow](./docs/assets/architecture.svg)

</div>

<br/>

사용자가 **수집 제어 센터**에서 수동 수집을 실행하거나 `APScheduler` 자동수집 주기가 도래하면, FastAPI 백그라운드 파이프라인이 `ThreadPoolExecutor(max_workers=6)`로 활성화된 최대 42개 채널을 병렬 수집하며 매 채널 완료마다 `collection_progress`(상태·응답지연·수집 건수) SSE 이벤트를 송출합니다. URL 정규화(`normalize_url`) 및 14일 동일 출처/제목 이중 중복 체크를 거친 뒤, `TranslationAgent`(해외 국가/기관 태깅)와 `ClassifierAgent`(12대 영역·학교급·영향도·원문 발췌·키워드 추출)를 통과해 SQLite WAL(`education_policy.db`)에 건별 커밋하며 `RealtimeEventBus`를 통해 SSE(`GET /api/stream`)로 상황실 지도 패킷·42채널 LED 매트릭스·실시간 전광판에 즉시 푸시합니다. 상세 구조도와 시퀀스 다이어그램은 [**시스템 아키텍처 (ARCHITECTURE.md) ↗**](./ARCHITECTURE.md)에서 확인할 수 있습니다.

---

## 📊 42개 수집 채널 (5대 데이터군)

| 데이터군 (`doc_type`) | 채널 수 | 대상 기관 | 수집 방식 |
| :--- | :---: | :--- | :--- |
| **공식 보도자료 (`press`)** | **28** | 대한민국 교육부(`moe.go.kr`), 전국 16개 시도교육청(3계층: HTML·Playwright·RSS), 해외 11개국·OECD·UNESCO | 직접 HTML 파싱, Playwright 동적 수집, 공식 Atom/RSS 피드 |
| **국책연구기관 (`research`)** | **4** | 한국교육개발원(KEDI), 한국교육과정평가원(KICE), 한국교육학술정보원(KERIS), 한국직업능력연구원(KRIVET) | 기관별 정책·연구 보고서 특화 RSS 수집 |
| **교육 전문언론 (`media`)** | **4** | 한국교육신문, 에듀프레스, 한국대학신문, 베리타스알파 | 교육 전문 매체 도메인 특화 실시간 RSS 수집 |
| **정책·입법 (`legislation`)** | **3** | 대한민국 정책브리핑(교육), 국회 교육위원회 의안·입법, 교육부 법령·행정예고 | 정책브리핑 공식 RSS(교육 키워드 필터 + 폴백) 및 입법 피드 |
| **해외·학술 (`academic`)** | **3** | arXiv 교육·AI 논문(`cs.CY`/`cs.AI`), World Bank Education, Brookings 교육정책연구소 | arXiv 공식 Atom API(PDF 링크 포함) 및 글로벌 싱크탱크 RSS |

→ 전체 42개 채널 명세 및 수집기 확장 규약: [**수집 엔진 레퍼런스 (docs/SCRAPERS.md) ↗**](./docs/SCRAPERS.md)

---

## 🧠 로컬 규칙 · 텍스트 마이닝 분석 엔진

외부 LLM API 호출·비용·할당량 제한 없이 순수 Python 표준 라이브러리만으로 100% 사실 기반 로컬 분석을 수행합니다.

| 분석 모듈 (`backend/agents/`) | 역할 | 연동 API |
| :--- | :--- | :--- |
| `classifier_agent.py` | **12대 교육정책 영역**·직교 권역(`scope`)+보조 실질 도메인·복합 영향도(0~100)·예산/마감일·원문/첨부 발췌 | `POST /api/collect`, `POST /api/keywords/reindex` |
| `keyword_engine.py` | 보일러플레이트 정제, 도메인 복합용어 사전, 한·영 교차 브리지, 급상승 의제(Burst/스파크라인), TF-IDF·동시출현 군집 | `GET /api/analytics/insights`, `POST /api/keywords/reindex` |
| `compare_engine.py` | 16개 시도 히트맵·4개 지역 비교, 국내 vs 해외 대조, 5단계 정책 생애주기, TF-IDF 유사 정책 Top K | `GET /api/analytics/compare/*`, `/lifecycle`, `/related` |
| `report_agent.py` & `doc_exporter.py` | 원문 인용(`[원문](url)`)·전기간 대비 증감 표 포함 **6대 챕터(Ⅰ~Ⅵ)** 보고서 및 네이티브 `.hwpx`/`.docx` 내보내기 | `POST /api/reports/generate`, `GET /api/reports/{id}/export` |
| `watch_engine.py` | 워치리스트 규칙 매칭, SSRF 검증 Webhook 비동기 발송, 맞춤 RSS 2.0 XML 생성 | `/api/watch/*`, `GET /api/rss` |
| `llm_adapter.py` & `mcp_server.py` | 선택형 로컬 AI(Ollama/OpenAI 호환, 기본 `none`) 번역·요약·인용 RAG 및 JSON-RPC 2.0 stdio MCP 서버(6 도구) | `/api/ai/*`, [`docs/MCP_SERVER.md`](./docs/MCP_SERVER.md) |

> **12대 교육정책 영역**: `AI/디지털 교육` · `대입·수능·평가` · `교육과정·수업` · `고등교육·대학` · `진로·직업·평생` · `유아·돌봄·복지` · `특수·다문화·포용` · `교원·연수·인사` · `교권/안전` · `교육행정·재정·자치` · `글로벌 교육동향` · `초중등교육`

---

## 🚀 빠른 시작 (Quick Start)

설치 없이 바로 체험하려면 **GitHub Pages 자동 갱신 대시보드**([https://ll7098ll.github.io/k-epass/](https://ll7098ll.github.io/k-epass/))에 접속하세요. `.github/workflows/collector.yml`이 30분 간격 상주 루프·자동 릴레이·매시 17분 워치독으로 42개 채널을 수집해 영속 **`data` 브랜치**(및 `actions/cache` 보조 백업)에 누적 DB와 정적 JSON을 저장하고, `.github/workflows/deploy-pages.yml`이 최신 스냅샷을 자동 배포합니다.

로컬 PC에서 실시간 SSE 오토세이브·수동 수집·DB 영구 저장을 모두 사용하려면 아래 방법으로 실행하세요. 이 저장소에는 클론 직후 통합 상황실 지도·지식 연결망·보고서를 바로 탐색할 수 있도록 **초기 샘플 SQLite 데이터베이스(`education_policy.db`, 정책 문서 426건 · 동향 보고서 16건)**가 포함되어 있습니다. 별도의 API 키 설정 없이 바로 실행됩니다.

### 방법 1. Windows 원클릭 실행 (권장)

```bat
git clone https://github.com/ll7098ll/k-epass.git
cd k-epass
run_system.bat
```

`.venv` 생성 → Python 패키지 설치 → 프론트엔드 최초 1회 빌드 → FastAPI 단일 포트 서버(`http://localhost:8000`) 실행 및 브라우저 자동 오픈까지 한 번에 수행합니다.

### 방법 2. 수동 실행 / 개발 모드 (Windows · macOS · Linux)

```bash
# 1. Python 가상환경 생성 및 백엔드 실행 (Port 8000)
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r backend/requirements.txt

# (선택) 부산시교육청 등 동적 게시판 직접 수집 시
# playwright install chromium

cd backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

```bash
# 2. 새 터미널에서 프론트엔드 개발 서버 실행 (Vite HMR)
cd frontend
npm install
npm run dev
```

- **단일 포트 프로덕션 실행**: `cd frontend && npm run build` 후 `http://localhost:8000` 접속
- **Swagger / OpenAPI 문서**: `http://localhost:8000/docs`

> **🔐 로컬 전용 보안 및 데이터 진위 원칙**
> - 기본 실행은 로컬 전용(`127.0.0.1:8000`)으로 바인딩되어 외부 네트워크 접근을 차단하며, 어떤 외부 AI API로도 문서를 전송하지 않습니다. · [**보안 정책 ↗**](./SECURITY.md)
> - 스크레이퍼는 수집 실패 시 가짜 mock 데이터를 생성하지 않고 `[]`를 반환하며, 요약·보고서 역시 허구 문장 없이 수집된 원문 발췌와 사실 기반 집계만 출력합니다.

---

## 🖥️ 주요 화면 및 실무 기능 (4대 작전 모듈)

| 작전 모듈 / 기능 영역 | 지원 내용 |
| :--- | :--- |
| **지휘 셸 · 듀얼 테마 & `⌘K` 콘솔** | `상황실(1)` · `정책 피드(2)` · `분석실(3)` · `보고서(4)` 4대 모듈(`CommandBar` · 모바일 4탭 `BottomMobileNav` · 하단 `LiveIntelTicker`), **`DAYLIGHT LAB` 라이트 기본 ↔ `OBSIDIAN OPS` 다크** 홍채 전환(`T`), `MOTION/PAUSED` 정지 스위치, 선택형 `SFX`, `⌘K` 슬래시 명령(`/focus`·`/map`·`/theme`·`/ask`), 원핸드 단축키(`1`–`4`, `M`, `T`, `[`, `]`, `F`, `Esc`) |
| **1. 통합 상황실 (`OpsCenterView`)** | `d3-geo` + Canvas 2D **60fps 3시점 전략 지도**: **대한민국 16시도(기본, 대구+군위 통합 · 광주전남 통합 반영)** ↔ **글로벌 평면** ↔ **3D 회전 글로브**, 타깃 락온 5방향 **래디얼 HUD**(`피드`·`지식망`·`시도/해외비교`·`보고서`·`워치`), 타임라인 웨이브폼 & `REPLAY` 재생, 42채널 7×6 LED 센서 매트릭스(호버 레이저 핑), 접이식 좌/우 텔레메트리·인텔 도크 |
| **2. 정책 피드 (`PolicyFeedView`)** | **카드 · 테이블 · 스플릿 리더** 3모드 전환, SQLite FTS5(`trigram`) 전문 검색, 12대 분야·5대 문서유형·지역/해외·기간(7/30/90/365일)·정렬, 첨부 HWPX/PDF 1차 본문 보강, SQLite 스크랩 폴더/검토 메모, CSV(UTF-8 BOM) 내보내기 |
| **3. 심층 분석실 (`InsightsView` · `CompareStudio`)** | 워드클라우드 ↔ 60fps HTML5 Canvas 지식 연결망(깊이 탐색·타임랩스·하이브리드 문서 노드·PNG 저장) + 급상승 의제(Burst)·16개 시도 확산 히트맵·국내 vs 해외 비교·5단계 정책 생애주기·일정 캘린더 (상황실 타깃 락온 직행 점프 지원) |
| **4. 공문서 보고서실 (`ReportsView`)** | `[상황실 현재 필터 불러오기]` 동기화, 테마·기간·스크랩 기반 6대 챕터(Ⅰ~Ⅵ) 보고서 생성, 클릭 가능한 원문 인용, 자동 목차(TOC), Markdown · 네이티브 `.hwpx`/`.docx` 내보내기, 다크모드용 `[용지 보기]` 토글 및 A4 인쇄 최적화(`print.css`) |
| **수집 · 워치리스트 · 로컬 AI 모달** | `CollectModal`(5대 데이터군·`APScheduler` 주기·SSE 진행률·채널 헬스), `WatchModal`(키워드 알림 규칙·Webhook·맞춤 RSS 2.0), `AiAssistantModal`(선택형 로컬 Ollama/OpenAI 호환 요약·번역·인용 RAG) |

---

## 📁 프로젝트 구조 (Directory Structure)

```text
k-epass/
├─ backend/                                # FastAPI 백엔드 서버
│  ├─ agents/                              # 로컬 규칙·텍스트 마이닝·비교·알림·선택형 AI 엔진 (7모듈)
│  │  ├─ classifier_agent.py               # 12대 영역·직교 권역·학교급·영향도·예산/일정·원문 발췌
│  │  ├─ compare_engine.py                 # 16개 시도 히트맵·국내 vs 해외 비교·5단계 생애주기·유사 정책
│  │  ├─ keyword_engine.py                 # 한영 브리지·Burst·TF-IDF·동시출현 연결망·군집·인사이트
│  │  ├─ llm_adapter.py                    # 선택형 로컬 AI 어댑터 (Ollama/OpenAI 호환, 기본 none)
│  │  ├─ report_agent.py                   # 6대 챕터(Ⅰ~Ⅵ) 사실 기반 동향 보고서 및 원문 인용
│  │  ├─ translate_agent.py                # 해외 문서 국가/기관 키워드 태깅
│  │  └─ watch_engine.py                   # 키워드 워치리스트 매칭·SSRF 검증 Webhook·맞춤 RSS 2.0
│  ├─ exporters/                           # 네이티브 공문서 내보내기
│  │  └─ doc_exporter.py                   # 보고서 .hwpx / .docx 네이티브 공문서 생성기
│  ├─ parsers/                             # 1차 공문서 첨부 파서
│  │  └─ attachment_parser.py              # HWPX/PDF 첨부 텍스트·예산·마감일 추출 및 SSRF 방어
│  ├─ scrapers/                            # 42개 채널 수집 엔진 (5대 데이터군)
│  │  ├─ base_scraper.py                   # 수집기 공통 베이스 및 데이터 진위 규약
│  │  ├─ kr_scraper.py                     # 교육부 공식 수집기 + 16개 시도교육청 레지스트리
│  │  ├─ kr_official_regional_scraper.py   # 시도교육청 3계층(HTML/Playwright/RSS) 수집기
│  │  ├─ global_scraper.py                 # 해외 11개국·OECD·UNESCO 수집기
│  │  ├─ extended_scrapers.py              # 14개 확장 채널 (연구·언론·입법·arXiv/학술)
│  │  └─ open_api_scrapers.py              # 공공 Open API 연동 보조 수집기
│  ├─ tests/                               # 백엔드 자동 단위·통합 테스트 (9파일 · unittest 54건 + pytest 10건)
│  ├─ database.py                          # SQLAlchemy ORM(10테이블), FTS5(trigram), SQLite WAL, 자동 마이그레이션
│  ├─ event_bus.py                         # 스레드 안전 SSE 실시간 이벤트 브로드캐스터
│  ├─ export_static_site.py                # GitHub Pages 정적 JSON 스냅샷 생성기 (region_metrics 포함)
│  ├─ launcher.py                          # Windows 단독 실행파일(.exe) 진입점 (포트 자동 탐색·브라우저 오픈)
│  ├─ main.py                              # 45개 REST/SSE API, APScheduler, 단일 포트 SPA 서빙
│  ├─ mcp_server.py                        # 외부 AI 에이전트용 JSON-RPC 2.0 stdio MCP 서버 (6도구)
│  └─ requirements.txt
├─ frontend/                               # React 19 + Vite 8 + Tailwind v4 + Base UI + d3-geo
│  ├─ src/
│  │  ├─ api/                              # 로컬 API 클라이언트(client.js) + 정적 Pages 어댑터(staticApi.js)
│  │  ├─ constants/categories.js           # 12대 정책 분야·문서유형·지역·테마 상수
│  │  ├─ data/geo/                         # 오프라인 전략 지도 자산 (kr-provinces-topo.json · geoRegistry.js)
│  │  ├─ hooks/                            # useThemeMode, useMotionControl, useHudAudio, useAnimatedNumber
│  │  ├─ lib/cn.js                         # clsx + tailwind-merge 클래스 유틸
│  │  ├─ components/
│  │  │  ├─ ops/                           # 통합 상황실 (OpsCenterView, TacticalMapStage, mapRenderer, RadialTargetHud, TimelineScrubber, TelemetryDock, ChannelHealthMatrix, IntelStreamDock)
│  │  │  ├─ analytics/                     # InsightsView, CompareStudio, WordCloud, 60fps Canvas Graph 엔진(graph/)
│  │  │  ├─ brand/                         # K-Beacon Prism 브랜드 CI (BrandLogo.jsx)
│  │  │  ├─ feed/                          # PolicyFeedView(카드/테이블/스플릿), PolicyCard, PolicyDetailModal
│  │  │  ├─ layout/                        # CommandBar, LiveIntelTicker, BottomMobileNav, CommandPalette(⌘K)
│  │  │  ├─ panels/                        # CollectModal, WatchModal, AiAssistantModal, ReportsView, MarkdownViewer
│  │  │  └─ ui/                            # Base UI + CVA 디자인 프리미티브 (Button, Dialog 등)
│  │  ├─ styles/                           # tokens.css(듀얼 OKLCH/OKLAB), hud.css, graph.css, markdown.css, print.css
│  │  └─ App.jsx                           # 전역 상태, SSE 텔레메트리·지도 펄스 연동, 4대 작전 모듈, 단축키
│  └─ package.json
├─ docs/                                   # 개발 문서 허브 및 시각화 자산
│  ├─ assets/                              # K-Beacon Prism 배너, 아키텍처 워크플로, 기능 아이콘
│  ├─ README.md                            # 전체 문서 목차 허브
│  ├─ API.md                               # 45개 REST/SSE API 상세 명세서 (v3.1)
│  ├─ USER_GUIDE.md                        # 실무 사용자 매뉴얼 · 상황실/단축키 가이드 및 FAQ
│  ├─ SCRAPERS.md                          # 42개 수집 채널(5대 데이터군) 및 확장 규약
│  ├─ DEVELOPMENT.md                       # 로컬 개발·검증·확장 안내서
│  ├─ DEPLOYMENT.md                        # 30분 상주 수집(data 브랜치)·단일 포트·Docker·Nginx 배포 가이드
│  └─ MCP_SERVER.md                        # 로컬 stdio MCP 서버(6도구) 연동 가이드
├─ .github/
│  ├─ workflows/                           # ci.yml, collector.yml(30분 상주+릴레이), deploy-pages.yml
│  └─ scripts/collector_loop.sh            # 30분 주기 수집·data 브랜치 영속화 루프 스크립트
├─ ARCHITECTURE.md                         # 시스템 구조도, SSE/오토세이브 시퀀스, 10테이블+FTS5 DB 스키마
├─ education_policy.db                     # 초기 샘플 SQLite DB (정책 문서 426건, 동향 보고서 16건)
├─ run_system.bat                          # Windows 원클릭 실행 스크립트
├─ build_exe.bat                           # Windows 단독 실행파일(release/K-EPASS.exe) 빌드 스크립트
└─ CONTRIBUTING.md · SECURITY.md · CODE_OF_CONDUCT.md · CHANGELOG.md · LICENSE
```

---

## 📚 개발 문서 허브

* 📖 [**전체 문서 목차 (docs/README.md)**](./docs/README.md) : K-EPASS 문서 체계 한눈에 보기
* 🏛️ [**시스템 아키텍처 (ARCHITECTURE.md)**](./ARCHITECTURE.md) : Mermaid 시스템 구조도, 60fps 전략 지도/SSE 시퀀스, SQLite WAL 10개 테이블 + FTS5 스키마
* 🧩 [**REST & SSE API 명세서 (docs/API.md)**](./docs/API.md) : v3.1 45개 엔드포인트, 매 채널 SSE 이벤트 포맷, `region_metrics` 통계 JSON 및 cURL 예시
* 🧭 [**사용자 가이드 (docs/USER_GUIDE.md)**](./docs/USER_GUIDE.md) : 통합 상황실 지도 관제, 듀얼 테마·단축키·`⌘K` 슬래시 콘솔, 3모드 피드, 지식 연결망·비교분석 스튜디오, 6대 챕터 보고서·FAQ
* 🌐 [**42개 수집 채널 레퍼런스 (docs/SCRAPERS.md)**](./docs/SCRAPERS.md) : 5대 데이터군(보도자료·국책연구·교육언론·정책입법·해외학술) 수집 명세 및 확장 규약
* 🛠️ [**개발 안내서 (docs/DEVELOPMENT.md)**](./docs/DEVELOPMENT.md) : 로컬 개발 환경, 백엔드 테스트·Oxlint·Vite 빌드 검증, 정적 스냅샷 검증, 수집기·지도·키워드 엔진·UI 확장 절차
* 🚢 [**배포 가이드 (docs/DEPLOYMENT.md)**](./docs/DEPLOYMENT.md) : GitHub Pages 30분 상주 수집(`data` 브랜치) 및 자동 스냅샷 배포, 단일 포트 운영, Docker 컨테이너, Nginx HTTPS + SSE 리버스 프록시 구성, SQLite WAL 백업
* 🤖 [**로컬 MCP 서버 가이드 (docs/MCP_SERVER.md)**](./docs/MCP_SERVER.md) : 외부 AI 에이전트(Claude Desktop·Cursor·Antigravity)용 6개 도구 stdio MCP 서버 연동 가이드
* 🤝 [**기여 가이드 (CONTRIBUTING.md)**](./CONTRIBUTING.md) · 🛡️ [**보안 정책 (SECURITY.md)**](./SECURITY.md) · 📜 [**행동 강령 (CODE_OF_CONDUCT.md)**](./CODE_OF_CONDUCT.md) · 📝 [**변경 이력 (CHANGELOG.md)**](./CHANGELOG.md)

---

## 📄 라이선스 (License)

이 프로젝트는 [MIT License](./LICENSE)에 따라 자유롭게 사용, 수정, 배포할 수 있습니다.
