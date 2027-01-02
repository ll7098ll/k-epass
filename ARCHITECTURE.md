# 🏛️ K-EPASS (교육정책 분석평가 지원시스템) 시스템 아키텍처

K-EPASS는 **대한민국 교육부**, **전국 16개 시도교육청**, **해외 11개국·국제기구**, 그리고 **국책연구기관·교육 전문언론·정책/입법·글로벌 학술(arXiv 등)** 총 **42개 채널(5대 데이터군)**의 교육정책 자료를 `APScheduler` 기반 실시간 오토세이브로 수집하고, 외부 AI API 키 없이 순수 Python 규칙·키워드 연결망 엔진으로 분석·시각화·보고서 발간을 수행하는 로컬 퍼스트 교육정책 분석평가 지원시스템입니다.

<div align="center">

![K-EPASS Architecture & Workflow](./docs/assets/architecture.svg)

</div>

---

## 1. 시스템 구조도

```mermaid
flowchart TB
    subgraph ExternalSources ["외부 데이터 수집 채널 (총 42개 · 5대 데이터군)"]
        direction TB
        Press["공식 보도자료 press (28)\n교육부 · 16개 시도교육청(3계층) · 해외 11개국/OECD/UNESCO"]
        Research["국책연구기관 research (4)\nKEDI · KICE · KERIS · KRIVET"]
        Media["교육 전문언론 media (4)\n한국교육신문 · 에듀프레스 · 한국대학신문 · 베리타스알파"]
        Legislation["정책·입법 legislation (3)\n정책브리핑(교육) · 국회 교육위 · 교육부 법령예고"]
        Academic["해외·학술 academic (3)\narXiv 교육/AI Atom API · World Bank · Brookings"]
    end

    subgraph BackendSystem ["Backend (FastAPI / Python · Port 8000)"]
        direction TB
        MainAPI["FastAPI 서버 (main.py)\n45개 REST/SSE API + Single-Port SPA 서빙"]
        Scheduler["APScheduler (BackgroundScheduler)\n주기 자동수집 (기본 20분, 5~180분)"]
        EventBus["RealtimeEventBus (event_bus.py)\n스레드 안전 SSE 브로드캐스터 (/api/stream)"]

        subgraph ScraperEngine ["병렬 수집 엔진 (scrapers/) · ThreadPoolExecutor(6)"]
            KrScraper["kr_scraper.py\n교육부 + 16개 시도교육청 레지스트리"]
            KrRegional["kr_official_regional_scraper.py\n3계층(HTML / Playwright / RSS)"]
            GlobalScraper["global_scraper.py\n해외 11개국·국제기구 Atom/RSS"]
            ExtScraper["extended_scrapers.py\n14개 확장 채널 + normalize_url"]
        end

        subgraph AnalysisEngine ["로컬 규칙·텍스트 마이닝·비교·출력·선택형 AI 엔진 (Zero API Key 기본)"]
            Parsers["parsers/attachment_parser.py\nHWPX/PDF 1차 본문 추출 · SSRF 방어 · 스토리 그룹핑"]
            ClassifierAgent["ClassifierAgent\n직교 분류(scope+실질도메인)·영향도(0~100)·예산/일정"]
            KeywordEngine["keyword_engine.py & compare_engine.py\n한영 브리지 · Burst · 시도/해외 비교 · 5단계 생애주기 · 유사문서"]
            ReportExporter["ReportAgent & exporters/doc_exporter.py\n6대 챕터(Ⅰ~Ⅵ) 보고서 · 네이티브 .hwpx / .docx 출력"]
            WatchAiMcp["watch_engine · llm_adapter · mcp_server\n워치리스트/RSS · 선택형 Ollama · MCP 6도구 stdio"]
        end

        subgraph Storage ["데이터베이스 (SQLite WAL + FTS5 trigram)"]
            DB[("education_policy.db\n10개 핵심 테이블 + FTS5 전문 검색 가상 테이블")]
        end
    end

    subgraph FrontendSystem ["Frontend (React 19 / Vite 8 / Tailwind v4 / Base UI / d3-geo)"]
        direction TB
        AppShell["App.jsx (전역 상태 · SSE 텔레메트리 · 4대 작전 모듈 · 단축키 · ⌘K)"]

        subgraph Views ["4대 작전 모듈 & 제어 모달"]
            Ops["1. 통합 상황실 (OpsCenterView · 기본)\n60fps 대한민국 16시도/글로벌/3D 글로브 · 래디얼 HUD · 타임라인 리플레이 · 42CH LED"]
            Feed["2. 정책 피드 (PolicyFeedView)\nFTS5 검색·카드/테이블/스플릿 3모드·12대 분야·5대 유형·워크스페이스·CSV"]
            Trends["3. 심층 분석실 (InsightsView · CompareStudio)\n워드클라우드 · 60fps 연결망 · 시도 히트맵 · 국내vs해외 · 생애주기"]
            Reports["4. 공문서 보고서실 (ReportsView)\n상황실 필터 동기화 · 6대 챕터 · 용지 보기 · MD/HWPX/DOCX/A4 인쇄"]
            Modals["지휘 셸 & 모달\nCommandBar · LiveIntelTicker · CommandPalette · Collect/Watch/Ai/Detail 모달"]
        end

        subgraph LocalState ["브라우저 로컬 저장소"]
            LocalStorage[("localStorage\n스크랩 보관함 · 듀얼 테마(light 기본/dark/system) · 모션/SFX 설정")]
        end
    end

    ExternalSources -->|HTTP / Atom / RSS / Playwright| ScraperEngine
    Scheduler --> MainAPI
    ScraperEngine --> MainAPI
    MainAPI --> AnalysisEngine
    MainAPI --> Storage
    MainAPI --> EventBus
    EventBus -->|SSE text/event-stream| AppShell
    FrontendSystem <-->|REST API (/api/*)| MainAPI
    AppShell --> Ops
    AppShell --> Feed
    AppShell --> Trends
    AppShell --> Reports
    AppShell --> Modals
    AppShell <--> LocalState
```

---

## 2. 실시간 오토세이브 및 SSE 데이터 처리 흐름

`APScheduler` 자동수집 주기가 도래하거나 사용자가 **수집 제어 센터(`CollectModal`)**에서 수동 수집을 실행하면 다음 2단계 파이프라인으로 처리됩니다.

```mermaid
sequenceDiagram
    autonumber
    actor User as 사용자
    participant Front as Frontend (React + EventSource + 60fps Map)
    participant API as FastAPI + APScheduler
    participant Scrapers as 42개 수집 엔진 (ThreadPool 6)
    participant Engine as 로컬 분석 엔진 (agents/)
    participant DB as SQLite WAL DB
    participant SSE as RealtimeEventBus (/api/stream)

    Front->>SSE: GET /api/stream (SSE 구독 연결)
    SSE-->>Front: event: connected (현재 설정·실행 상태·다음 주기)

    User->>Front: [지금 수집] 클릭 (또는 APScheduler 주기 트리거)
    Front->>API: POST /api/collect
    API-->>Front: 즉시 응답 (백그라운드 수집 시작, 중복 실행 잠금)
    API->>SSE: publish(collection_started)

    API->>Scrapers: 활성 데이터군(최대 42개 채널) 병렬 I/O 수집
    Scrapers-->>API: 채널별 원시 문서 배치 반환 (실패 소스는 0건 반환 · 기록)
    API->>SSE: publish(collection_progress — 매 채널 doc_type/status/latency_ms/fetched_count)
    SSE-->>Front: 42CH LED 스캔 점등 · 지도 레이저 핑 즉시 표시

    loop 문서별 순차 처리 (건별 오토세이브 커밋)
        API->>DB: normalize_url() URL + 최근 14일 출처/제목 이중 중복 검사
        alt 신규 문서
            API->>Engine: TranslationAgent(국가 태깅) + ClassifierAgent(12대 영역·발췌·키워드)
            Engine-->>API: 구조화 분석 결과 반환 (analysis_source="rule")
            API->>DB: PolicyDocument 커밋 (오류 시 rollback 후 계속)
            API->>SSE: publish(doc_saved, serialized_doc)
            SSE-->>Front: 지도 시그널 아크·소나 펄스 · 전광판 · 피드 즉시 갱신
        end
    end

    API->>DB: CollectionRun 실행 이력 완료 기록
    API->>SSE: publish(collection_finished, next_run_at)
    SSE-->>Front: 완료 토스트 및 통계(region_metrics)/동향 갱신
```

---

## 3. 디렉토리 구조

```text
k-epass/
├── backend/                                 # FastAPI 백엔드 서버
│   ├── agents/                              # 로컬 규칙·텍스트 마이닝·비교·알림·선택형 AI 엔진 (7모듈)
│   │   ├── classifier_agent.py              # 12대 영역·직교 권역·6대 학교급·영향도·예산/일정·원문 발췌
│   │   ├── compare_engine.py                # 16개 시도 히트맵·국내 vs 해외 비교·5단계 생애주기·유사 정책
│   │   ├── keyword_engine.py                # 한영 브리지·Burst·보일러플레이트 정제·TF-IDF·동시출현·군집
│   │   ├── llm_adapter.py                   # 선택형 로컬 AI 어댑터 (Ollama/OpenAI 호환, 기본 none)
│   │   ├── report_agent.py                  # 6대 챕터(Ⅰ~Ⅵ) 사실 기반 동향 보고서 및 원문 인용 생성
│   │   ├── translate_agent.py               # 해외 문서 원문 보존 + 국가/기관 키워드 태깅
│   │   └── watch_engine.py                  # 키워드 워치리스트 매칭·SSRF 검증 Webhook·맞춤 RSS 2.0
│   ├── exporters/                           # 네이티브 공문서 내보내기
│   │   └── doc_exporter.py                  # 보고서 .hwpx / .docx 네이티브 공문서 생성기
│   ├── parsers/                             # 1차 공문서 첨부 파서
│   │   └── attachment_parser.py             # HWPX/PDF 첨부 본문·예산·마감일 추출 및 SSRF 방어
│   ├── scrapers/                            # 42개 채널 수집 엔진 (5대 데이터군)
│   │   ├── base_scraper.py                  # 수집기 베이스 클래스 및 데이터 진위 규약
│   │   ├── kr_scraper.py                    # 교육부 직접 수집 + 16개 시도교육청 레지스트리
│   │   ├── kr_official_regional_scraper.py  # 시도교육청 3계층(HTML / Playwright / RSS)
│   │   ├── global_scraper.py                # 해외 11개국 및 OECD·UNESCO 수집기
│   │   ├── extended_scrapers.py             # 14개 확장 채널(연구·언론·입법·arXiv/학술) + normalize_url
│   │   └── open_api_scrapers.py             # 공공 Open API 연동 보조 수집기
│   ├── tests/                               # 자동 단위·통합 테스트 (9파일 · unittest 54건 + pytest 10건)
│   │   ├── test_data_integrity.py           # 스크레이퍼 진위·규칙 분류·보고서 테스트
│   │   ├── test_keyword_network_and_insights.py # 키워드·동시출현·12대 분류·인사이트 API 테스트
│   │   ├── test_autosave_and_extended.py    # WAL·URL정규화·14개 확장채널·SSE·오토세이브 API 테스트
│   │   ├── test_m1_upgrades.py              # FTS5·HWPX/PDF 첨부 파싱·직교 분류·채널 헬스 테스트
│   │   ├── test_m2_intelligence.py          # 시도 비교·국내vs해외·정책 생애주기·유사 정책 테스트
│   │   ├── test_m3_workbench_and_export.py  # 워크스페이스·워치리스트·RSS·HWPX/DOCX 출력 테스트
│   │   ├── test_m4_ai_and_mcp.py            # 선택형 로컬 AI 어댑터 및 stdio MCP 서버 6도구 테스트
│   │   ├── test_security_and_client.py      # 로컬 CORS 화이트리스트·수집 상태 테스트
│   │   └── test_static_export.py            # GitHub Pages 정적 스냅샷 내보내기 검증
│   ├── database.py                          # SQLAlchemy ORM(10테이블), FTS5(trigram), SQLite WAL, 자동 마이그레이션
│   ├── event_bus.py                         # 스레드 안전 SSE 이벤트 브로드캐스터
│   ├── export_static_site.py                # GitHub Pages 정적 JSON 스냅샷 생성기 (region_metrics 포함)
│   ├── launcher.py                          # PyInstaller 단독 실행파일(.exe) 진입점
│   ├── main.py                              # 45개 REST/SSE API, APScheduler, SPA 단일 포트 서빙
│   ├── mcp_server.py                        # 외부 AI 에이전트용 JSON-RPC 2.0 stdio MCP 서버 (6도구)
│   └── requirements.txt
│
├── frontend/                                # React 19 + Vite 8 + Tailwind v4 + Base UI + d3-geo
│   ├── public/
│   │   └── favicon.svg                      # K-Beacon Prism 브랜드 파비콘
│   ├── src/
│   │   ├── api/                             # 로컬 API 클라이언트(client.js) + 정적 어댑터(staticApi.js)
│   │   ├── constants/categories.js          # 12대 분야·5대 문서유형·지역·보고서 테마 상수
│   │   ├── data/geo/                        # 오프라인 전략 지도 지리 데이터 (Zero API Key)
│   │   │   ├── kr-provinces-topo.json       # 대한민국 16개 시도 위상 병합 TopoJSON (대구+군위, 광주·전남 통합)
│   │   │   └── geoRegistry.js               # 16개 시도교육청·중앙·해외 11개국·국제기구·42채널 좌표/라벨 방향 레지스트리
│   │   ├── hooks/                           # J.A.R.V.I.S. 셸 훅
│   │   │   ├── useThemeMode.js              # 듀얼 테마(light 기본/dark/system) + View Transitions 홍채 전환
│   │   │   ├── useMotionControl.js          # WCAG 2.2.2 실시간 모션 정지(MOTION/PAUSED) 및 OS 모션 감지
│   │   │   ├── useHudAudio.js               # 선택형 Web Audio HUD 효과음 합성기 (기본 OFF)
│   │   │   └── useAnimatedNumber.js         # 텔레메트리 카운터 부드러운 숫자 트위닝
│   │   ├── lib/cn.js                        # clsx + tailwind-merge 유틸리티
│   │   ├── components/
│   │   │   ├── ops/                         # 통합 상황실 (OPS CENTER · 기본 화면)
│   │   │   │   ├── OpsCenterView.jsx        # 3컬럼 접이식 상황실 컨테이너 · 전체화면 홀로그램 제어
│   │   │   │   ├── TacticalMapStage.jsx     # 3시점(대한민국/글로벌/3D 글로브) 인터랙션 · 드래그/줌/순찰
│   │   │   │   ├── mapRenderer.js           # 60fps 고DPI Canvas 2D 투영·레이더·아크·2-Pass 충돌회피 라벨 엔진
│   │   │   │   ├── RadialTargetHud.jsx      # 지역 락온 5방향 원형 퀵액션 메뉴 (피드/지식망/비교/보고서/워치)
│   │   │   │   ├── TimelineScrubber.jsx     # 하단 시계열 웨이브폼 & REPLAY 미션 재생 컨트롤
│   │   │   │   ├── TelemetryDock.jsx        # 좌측 텔레메트리 KPI · 4대 시그널 · 분야 분포 도크
│   │   │   │   ├── ChannelHealthMatrix.jsx  # 42채널 7×6 실시간 LED 센서 매트릭스 (호버 지도 레이저 핑)
│   │   │   │   └── IntelStreamDock.jsx      # 우측 실시간 인텔 스트림 ↔ TARGET LOCKED 지역 브리핑 도크
│   │   │   ├── analytics/                   # 심층 분석실 · 비교분석 · 지식 연결망 스튜디오
│   │   │   │   ├── InsightsView.jsx         # 다차원 필터 + KPI + 워드클라우드/그래프/비교분석 전환
│   │   │   │   ├── CompareStudio.jsx        # 16개 시도 히트맵·국내vs해외·5단계 생애주기·일정 캘린더
│   │   │   │   ├── KeywordWordCloud.jsx     # 인터랙티브 워드클라우드
│   │   │   │   ├── KeywordNetworkGraph.jsx  # 60fps Canvas 연결망 컨테이너·인스펙터·전체화면
│   │   │   │   └── graph/                   # 명령형 60fps 물리/렌더 엔진 (React re-render 분리)
│   │   │   │       ├── graphConfig.js       # 그래프 모델 빌더·테마·기본 설정
│   │   │   │       ├── graphSimulation.js   # Force-Directed 물리 시뮬레이션
│   │   │   │       ├── graphCamera.js       # 줌·팬·핀치·flyTo 카메라 컨트롤러
│   │   │   │       ├── graphRenderer.js     # 고DPI HTML5 Canvas 렌더러
│   │   │   │       ├── GraphSettingsPanel.jsx # 물리력·라벨·표시 옵션 제어 패널
│   │   │   │       └── GraphTimelapseBar.jsx  # 시계열 키워드 전개 타임랩스 재생 바
│   │   │   ├── brand/
│   │   │   │   └── BrandLogo.jsx            # K-Beacon Prism CI 마크 및 워드마크
│   │   │   ├── feed/
│   │   │   │   ├── PolicyFeedView.jsx       # FTS5 검색·카드/테이블/스플릿 3모드·다차원 필터·CSV
│   │   │   │   ├── PolicyCard.jsx           # 정책 카드 (유형·분야·영향도·요약·스크랩)
│   │   │   │   └── PolicyDetailModal.jsx    # 원문·첨부파일·키워드·검토 메모·A4 인쇄 상세 모달
│   │   │   ├── layout/
│   │   │   │   ├── CommandBar.jsx           # 지휘 상단바 (4대 작전 모듈·검색·수집·알림·AI·모션·SFX·듀얼테마)
│   │   │   │   ├── LiveIntelTicker.jsx      # 하단 실시간 정책 시그널 전광판 (호버/포커스 일시정지)
│   │   │   │   ├── BottomMobileNav.jsx      # 모바일 하단 4탭 내비게이션
│   │   │   │   └── CommandPalette.jsx       # J.A.R.V.I.S. ⌘K 슬래시 콘솔 (/focus·/map·/theme·/ask)
│   │   │   ├── panels/
│   │   │   │   ├── CollectModal.jsx         # 오토세이브 설정·5대 데이터군·실시간 진행률·채널 헬스
│   │   │   │   ├── WatchModal.jsx           # 키워드 워치리스트 규칙·알림함·맞춤 RSS 2.0
│   │   │   │   ├── AiAssistantModal.jsx     # 선택형 로컬 AI 코파일럿 및 MCP 연동 설정
│   │   │   │   ├── ReportsView.jsx          # 상황실 필터 연동·보고서 생성·TOC·용지 보기·HWPX/DOCX/인쇄
│   │   │   │   └── MarkdownViewer.jsx       # 표·개조식 마크다운 렌더러
│   │   │   └── ui/                          # Base UI + CVA 디자인 프리미티브
│   │   │       ├── Badge.jsx · Button.jsx · Controls.jsx · Dialog.jsx
│   │   │       └── Select.jsx · Skeleton.jsx · Tooltip.jsx
│   │   ├── styles/
│   │   │   ├── tokens.css                   # DAYLIGHT LAB(기본) / OBSIDIAN OPS(다크) OKLCH/OKLAB 토큰 · 홍채 전환
│   │   │   ├── hud.css                      # 상황실 HUD 패널·코너 브래킷·3컬럼 접이식 그리드·전광판·래디얼 스타일
│   │   │   ├── graph.css                    # 지식 연결망 캔버스/인스펙터 스타일
│   │   │   ├── markdown.css                 # 보고서 마크다운 타이포그래피
│   │   │   └── print.css                    # A4 공문 인쇄 전용 스타일 (`@media print`, HUD 자동 격리)
│   │   ├── App.jsx                          # 전역 상태·SSE 텔레메트리 연동·4대 작전 모듈·원핸드 단축키
│   │   ├── index.css                        # Tailwind v4 진입점
│   │   └── main.jsx
│   ├── vite.config.js                       # Tailwind v4 플러그인, Rolldown 코드 스플리팅(vendor-geo 포함), /api 프록시
│   └── package.json
│
├── .github/
│   ├── workflows/                           # ci.yml, collector.yml(30분 상주+릴레이), deploy-pages.yml
│   └── scripts/collector_loop.sh            # 30분 주기 수집·data 브랜치 영속화 루프 스크립트
├── docs/                                    # 기술·운영·사용자·MCP 문서 허브 및 SVG 자산
├── run_system.bat                           # Windows 원클릭 실행 스크립트
├── build_exe.bat                            # Windows 단독 실행파일(.exe) PyInstaller 빌드 스크립트
└── education_policy.db                      # SQLite WAL 데이터베이스 (샘플 426건·보고서 16건)
```

---

## 4. 프론트엔드 주요 아키텍처

### 4.1 4대 작전 모듈 · 듀얼 테마 & J.A.R.V.I.S. `⌘K` 콘솔
- 기존 3탭 구조를 **`1. 상황실(ops, 기본)` · `2. 정책 피드(feed)` · `3. 분석실(trends)` · `4. 보고서(reports)`** 4대 작전 모듈로 확장했습니다.
- **듀얼 테마 디자인 시스템 (`tokens.css`, `useThemeMode.js`)**: 주간 정밀 연구실 콘셉트의 **`DAYLIGHT LAB`(라이트 기본)**과 야간 지휘실 콘셉트의 **`OBSIDIAN OPS`(다크)**를 OKLCH/OKLAB(`color-mix(in oklab, ...)`) 토큰으로 설계했습니다. `index.html` 인라인 스크립트로 초기 깜빡임(FOUC)을 차단하고, View Transitions 홍채(Iris) 애니메이션으로 전환합니다.
- 데스크톱은 지휘 상단바(`CommandBar`) + 하단 실시간 전광판(`LiveIntelTicker`), 모바일(`≤768px`)은 하단 4탭(`BottomMobileNav`)을 제공합니다.
- **`⌘K` 슬래시 콘솔 & 원핸드 단축키**: `CommandPalette`에서 `/focus <지역>`, `/map kr|world|globe`, `/theme light|dark|system`, `/ask <질문>`을 실행할 수 있으며, 전역 단축키(`1`–`4`, `M`, `T`, `[`, `]`, `F`, `Esc`)로 마우스 없이 상황실을 제어합니다.
- **번들 최적화**: `OpsCenterView`, `InsightsView`, `ReportsView`, `CollectModal`, `CommandPalette`와 지리 번들(`vendor-geo`: `d3-geo` · `topojson-client` · `world-atlas`)을 `React.lazy()` + Vite 8 Rolldown 코드 스플리팅으로 분리했습니다.

### 4.2 60fps 오프라인 전략 지도 엔진 (`components/ops/` & `data/geo/`)
- 외부 지도 API 키나 타일 서버 없이 `d3-geo` + `topojson-client` + 로컬 TopoJSON을 HTML5 Canvas 2D로 60fps 고DPI 렌더링합니다.
- **3시점 투영 전환**:
  - **대한민국 16시도 (`korea`, 기본)**: `geoMercator` 투영 + `kr-provinces-topo.json`. 250개 시군구 TopoJSON을 `topojson.mergeArcs()`로 위상 병합하여 **대구광역시 + 군위군 통합**(경북에서 분리) 및 **광주·전남 통합 권역** 폴리곤을 정확히 반영했습니다.
  - **글로벌 평면 (`world`)**: `geoNaturalEarth1` 투영 + `world-atlas/countries-110m.json` 기반 해외 11개국·OECD·UNESCO·World Bank·arXiv 대권항로 시그널 아크.
  - **3D 회전 글로브 (`globe`)**: `geoOrthographic` 투영 + 드래그 관성 회전·`flyTo` 타깃 추적·자동 순찰(Auto-Patrol).
- **실시간 텔레메트리 & 인터랙션**: SSE `collection_progress` / `doc_saved` 수신 시 해당 지역으로 레이저 핑·소나 펄스·이동 패킷이 발사되며, 2-Pass 방향성 AABB 충돌회피 라벨, 타깃 락온 5방향 **래디얼 HUD(`RadialTargetHud`)**, 시계열 웨이브폼 & `REPLAY` 미션 재생(`TimelineScrubber`), 42채널 7×6 LED 매트릭스(`ChannelHealthMatrix`)를 연동합니다.

### 4.3 60fps HTML5 Canvas 지식 연결망 엔진 (`components/analytics/graph/`)
- React 상태 리렌더링을 완전히 분리한 명령형 3모듈(`ForceGraphSimulation`, `GraphCamera`, `GraphCanvasRenderer`)로 60fps 물리 시뮬레이션과 고DPI 렌더링을 수행합니다.
- 노드 검색, 클릭 시 `flyTo` 카메라 포커스, 로컬 이웃 깊이 탐색(1~2-hop), 시계열 타임랩스 재생(`GraphTimelapseBar`), 하이브리드 문서 노드(`include_docs=true`), 전체화면 인스펙터, 클릭 시 원문 `PolicyDetailModal` 드릴다운을 지원합니다.

### 4.4 다차원 필터링 및 12대 정책 영역
- **12대 분야**: `AI/디지털 교육`, `대입·수능·평가`, `교육과정·수업`, `고등교육·대학`, `진로·직업·평생`, `유아·돌봄·복지`, `특수·다문화·포용`, `교원·연수·인사`, `교권/안전`, `교육행정·재정·자치`, `글로벌 교육동향`, `초중등교육`
- **5대 문서 유형 (`doc_type`)**: `press`(보도자료), `research`(국책연구), `media`(교육언론), `legislation`(정책·입법), `academic`(해외·학술)
- **지역/출처**: `전국/중앙`, 16개 시도교육청(`대구` 군위 통합 · `광주·전남` 통합 포함), `해외`(해외%/국제기구%)
- **기간·정렬·검색**: 최근 7/30/90/365일, 최신순/중요도순/오래된순/관련도순, SQLite FTS5(`trigram`) 전문 검색(260ms 디바운스 + `AbortController`)

### 4.5 GitHub Pages 정적 스냅샷 모드 (`VITE_STATIC_MODE=true`)
- `.github/workflows/collector.yml`이 **상주 루프 + 릴레이** 방식으로 30분 간격(:00/:30) 수집을 수행합니다. 한 번 기동되면 약 5.4시간 동안 `.github/scripts/collector_loop.sh`로 42개 채널을 수집해 결과 DB·JSON 스냅샷(`stats.json` 내 `region_metrics` 포함)을 `data` 브랜치에 커밋하고 `deploy-pages.yml`을 디스패치하며, 예산 소진 직전 `workflow_dispatch(chain=true)`로 자기 자신을 재실행합니다. 매시 17분 schedule은 릴레이가 끊겼을 때만 새 루프를 띄우는 워치독입니다.
- `.github/workflows/deploy-pages.yml`은 `main` 푸시·디스패치·수동 실행 시 `data` 브랜치의 최신 `public-data/*.json` 스냅샷을 `frontend/public/data/`로 불러오고(없으면 캐시/샘플 DB에서 추출) 정적 번들을 빌드합니다.
- 추출된 `frontend/public/data/*.json` 스냅샷과 정적 번들(`frontend/dist`, 로컬 TopoJSON ES 모듈 번들 포함)이 GitHub Pages(`https://ll7098ll.github.io/k-epass/`)로 자동 배포되며, 워크플로 재실행 시 기존 중복 `github-pages` 아티팩트를 정리합니다.
- 프론트엔드의 `frontend/src/api/staticApi.js`는 `cache: 'no-cache'`로 최신 JSON 스냅샷을 불러와 통합 상황실 3시점 지도·비교분석 스튜디오·워크스페이스·워치리스트·클라이언트 보고서 생성까지 백엔드 없이 100% 처리합니다.

---

## 5. 백엔드 수집 · 분석 · 실시간 스트리밍 모듈

### 5.1 42개 채널 병렬 수집 엔진 (`backend/scrapers/`)
- `run_collection_pipeline()`은 `ThreadPoolExecutor(max_workers=6)`로 활성화된 소스 그룹의 네트워크 I/O를 병렬 수행한 뒤, SQLite 쓰기 경합을 막기 위해 순차 루프에서 문서 단위로 커밋합니다.
- `normalize_url()`이 `utm_*`, `fbclid`, `gclid`, `ref` 추적 파라미터와 프래그먼트를 제거하고, URL UNIQUE 체크 + 최근 14일 동일 `(source_name, title)` 이중 중복 체크를 수행합니다.
- 수집 실패 시 가짜 mock 데이터를 절대 생성하지 않고 `[]`를 반환하며(`BaseScraper.fail`), 실패 기관 목록을 `CollectionRun.failed_sources_json`에 투명하게 기록합니다.

### 5.2 로컬 규칙·키워드 마이닝 엔진 (`backend/agents/`)
- **`ClassifierAgent`**: 단어 경계 정규식 기반 12대 분야 분류, 6대 학교급 판정, 영향도(`HIGH`/`MEDIUM`/`LOW`), 수혜 타깃, 안내 문구·반복 배너를 제외한 본문 원문 발췌(`summary_3lines`), 키워드 추출을 수행합니다.
- **`keyword_engine.py`**: 외부 NLP 패키지 없이 순수 Python으로 보일러플레이트 정제, 교육정책 도메인 복합용어 사전(`DOMAIN_LEXICON`), 한국어 조사 정제, TF-IDF 가중치, 동시출현 그래프, 가중 레이블 전파 군집 탐지, 중심성, 사실 기반 인사이트 요약을 500건 기준 150ms 이내로 계산합니다.
- **`ReportAgent`**: `analyze_keyword_landscape()`와 다차원 통계를 결합해 **6대 챕터(Ⅰ. 요약 / Ⅱ. 주요 키워드 / Ⅲ. 분야별 현황 / Ⅳ. 주요 정책 / Ⅴ. 국내 자료 목록 / Ⅵ. 국외 자료 목록)** 마크다운 보고서를 생성합니다.
- **`TranslationAgent`**: 해외 문서 원문을 변조 없이 보존하면서 국가·국제기구 키워드 태그를 추출합니다.

---

## 6. 데이터베이스 구조 (`education_policy.db`, SQLite WAL)

애플리케이션 기동 시 SQLite 연결마다 `PRAGMA journal_mode=WAL;`, `PRAGMA synchronous=NORMAL;`, `PRAGMA busy_timeout=5000;`을 적용해 백그라운드 오토세이브 쓰기와 프론트엔드 조회 동시성을 확보합니다. `init_db()`는 10개 테이블(+ FTS5 가상 테이블)과 누락 컬럼·인덱스를 자동 마이그레이션합니다. 아래는 핵심 4개 테이블이며, v3에서 `channel_health`, `workspace_collections`, `workspace_bookmarks`, `watch_rules`, `watch_notifications`, `ai_provider_config`가 추가되었습니다.

### 6.1 `policy_documents` (정책 문서)
| 필드명 | 타입 | 기본값 / 제약 | 설명 |
| :--- | :--- | :--- | :--- |
| `id` | `Integer` | PK, Index | 문서 식별자 |
| `title` | `String(500)` | Not Null | 원본 제목 |
| `content` | `Text` | Not Null | 원문 내용 |
| `source_name` | `String(100)` | Not Null | 발행 기관 (교육부, KEDI, arXiv 등) |
| `url` | `String(1000)` | Unique, Not Null | 정규화된 원문 URL (중복 방지 키) |
| `published_at` | `DateTime` | `utc_now`, Index | 발행 일시 (UTC naive) |
| `lang` | `String(10)` | `"ko"` | 원문 언어 코드 (`ko`, `en` 등) |
| `translated_title` | `String(500)` | Nullable | 번역 제목 (레거시 호환 필드) |
| `translated_content` | `Text` | Nullable | 번역 본문 (레거시 호환 필드) |
| `category` | `String(100)` | Index, Nullable | 12대 교육정책 영역 |
| `keywords` | `String(500)` | Nullable | 쉼표 구분 핵심 키워드 |
| `region` | `String(50)` | `"전국/중앙"`, Index | 관할 지역 (`서울`, `경기`, `해외/영국`, `국제기구/학술` 등) |
| `department` | `String(100)` | Nullable | 담당 부서 / 기관 / 저자 |
| `school_level` | `String(50)` | `"전체"`, Index | 대상 학교급 (6종) |
| `summary_3lines` | `Text` | Nullable | 본문 핵심 문장 원문 발췌 |
| `attachment_url` | `String(1000)` | Nullable | 첨부 공문서(`.hwpx`/`.pdf`) 다운로드 URL |
| `attachment_name` | `String(500)` | Nullable | 첨부파일 명칭 |
| `impact_level` | `String(20)` | `"MEDIUM"` | 정책 영향도 (`HIGH`, `MEDIUM`, `LOW`) |
| `target_audience` | `String(200)` | Nullable | 핵심 수혜 대상 태그 |
| `analysis_source` | `String(20)` | `"rule"`, Index | 분석 출처 (`rule` / 레거시 `llm`) |
| `is_sample` | `Boolean` | `False` | `mock=true` 시연 데이터 여부 |
| `doc_type` | `String(40)` | `"press"`, Index | 데이터군 (`press`, `research`, `media`, `legislation`, `academic`) |
| `created_at` | `DateTime` | `utc_now` | DB 적재 일시 |

### 6.2 `policy_reports` (동향 분석 보고서)
| 필드명 | 타입 | 기본값 / 제약 | 설명 |
| :--- | :--- | :--- | :--- |
| `id` | `Integer` | PK, Index | 보고서 식별자 |
| `report_date` | `String(50)` | Not Null | 작성 기준일 (`YYYY-MM-DD`) |
| `title` | `String(500)` | Not Null | 보고서 제목 (예: `[전체 종합 교육정책 보고서] 2026-12-14`) |
| `content` | `Text` | Not Null | 6대 챕터(Ⅰ~Ⅵ) 사실 기반 마크다운 본문 |
| `report_source` | `String(20)` | `"rule"` | 생성 출처 (`rule`) |
| `created_at` | `DateTime` | `utc_now` | 생성 일시 |

### 6.3 `auto_collect_config` (실시간 자동수집 설정, 단일 행 `id=1`)
| 필드명 | 타입 | 기본값 / 제약 | 설명 |
| :--- | :--- | :--- | :--- |
| `id` | `Integer` | PK (`1`) | 단일 설정 레코드 식별자 |
| `enabled` | `Boolean` | `True` | `APScheduler` 자동수집 활성화 여부 |
| `interval_minutes` | `Integer` | `20` | 수집 주기(분, `5` ~ `180`) |
| `enabled_groups` | `String(200)` | `"press,research,media,legislation,academic"` | 활성 데이터군 목록 (쉼표 구분) |
| `updated_at` | `DateTime` | `utc_now` | 최근 설정 변경 시각 |

### 6.4 `collection_runs` (자동·수동 수집 실행 이력)
| 필드명 | 타입 | 기본값 / 제약 | 설명 |
| :--- | :--- | :--- | :--- |
| `id` | `Integer` | PK, Index | 실행 이력 식별자 |
| `trigger` | `String(20)` | `"auto"` | 실행 주체 (`auto` / `manual`) |
| `status` | `String(20)` | `"running"` | 실행 상태 (`running` / `success` / `error`) |
| `started_at` | `DateTime` | `utc_now`, Index | 시작 시각 |
| `finished_at` | `DateTime` | Nullable | 종료 시각 |
| `added_count` | `Integer` | `0` | 신규 저장 문서 수 |
| `scanned_sources` | `Integer` | `0` | 탐색 완료 채널 수 |
| `failed_count` | `Integer` | `0` | 실패/0건 채널 수 |
| `failed_sources_json` | `Text` | `"[]"` | 실패 기관명 JSON 배열 |
| `error_message` | `Text` | Nullable | 예기치 않은 오류 메시지 |

---

## 7. 단일 포트 서빙 구조 (Single-Port Serving)

`backend/main.py`는 `frontend/dist` 디렉토리가 존재할 경우 `/assets` 정적 파일과 SPA 라우팅(`index.html`)을 FastAPI 포트(`8000`)에서 직접 서빙합니다.

- `/api/*` 경로는 FastAPI REST/SSE 라우터가 우선 처리하며, 미등록 `/api/*` 경로는 `404`를 반환합니다.
- 정적 파일 요청은 `os.path.realpath()`로 `frontend/dist` 경계 내부인지 검증하여 경로 탈출(Path Traversal)을 차단합니다.
- 그 외 프론트엔드 경로는 `frontend/dist/index.html`로 폴백하여 별도의 웹 서버 없이 `http://localhost:8000` 단일 주소로 전체 서비스를 운영할 수 있습니다.
