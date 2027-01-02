# Changelog

All notable changes to **K-EPASS (Korea Educational Policy Analysis & Support System)** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [3.1.0] - 2027-01-02

### Added
- **J.A.R.V.I.S. 스타일 듀얼 테마 통합 상황실(OPS CENTER) UI/UX 전면 리디자인**
  - **듀얼 테마 디자인 시스템 (`DAYLIGHT LAB` 기본 ↔ `OBSIDIAN OPS` 다크)**: `tokens.css`와 `hud.css`를 OKLCH/OKLAB(`color-mix(in oklab, ...)`) 기반으로 전면 개편하고, `index.html` zero-FOUC 인라인 부트스트랩과 View Transitions 홍채(Iris) 전환, 3단 테마 선택(`light` 기본 / `dark` / `system`, 단축키 `T`)을 구현.
  - **4대 작전 모듈 셸 (`CommandBar.jsx`, `LiveIntelTicker.jsx`, `BottomMobileNav.jsx`)**: 기존 3탭을 **1. 상황실(`ops`, 기본)** · **2. 정책 피드(`feed`)** · **3. 분석실(`trends`)** · **4. 보고서(`reports`)** 4대 작전 모듈로 확장. 상단 지휘 바, 하단 실시간 인텔 전광판, 모바일 4탭 하단 내비게이션, URL 딥링크(`?view=&map=&region=`) 제공.
  - **WCAG 2.2.2 모션 정지 & 선택형 HUD 사운드 (`useMotionControl.js`, `useHudAudio.js`, `useAnimatedNumber.js`)**: 상단 `MOTION/PAUSED` 스위치로 레이더·패킷·전광판을 즉시 일시정지할 수 있으며, Web Audio API 합성 효과음(`SFX`, 기본 OFF)과 A4 공문 인쇄(`print.css`) 시 HUD 자동 격리를 지원.
- **60fps 오프라인 전략 지도 엔진 (`d3-geo` + `topojson-client` + `world-atlas` + HTML5 Canvas 2D, `components/ops/`)**
  - **3시점 전략 지도 (`TacticalMapStage.jsx`, `mapRenderer.js`, `geoRegistry.js`)**: **대한민국 16개 시도 기본 관제 지도(`korea`)** ↔ **글로벌 전술 평면 지도(`world`)** ↔ **3D 회전 홀로그램 글로브(`globe`)** 실시간 전환(단축키 `M` / 지도 탭 / `⌘K /map`), 드래그 패닝·줌·`flyTo` 관성 카메라·자동 순찰(Auto-Patrol)·전체화면 홀로그램(`F`) 지원.
  - **현행 행정구역 정밀 TopoJSON (`frontend/src/data/geo/kr-provinces-topo.json`)**: 250개 시군구 TopoJSON을 `topojson.mergeArcs()`로 위상 병합하여 **대구광역시 + 군위군 통합**(경북에서 분리) 및 **광주·전남 통합 권역**(내부 경계선 제거) 폴리곤을 정확히 반영. 외부 지도 API 키 없이 100% 오프라인·GitHub Pages 정적 모드 동작(`vendor-geo` 청크 분리).
  - **전술 인터랙션 & 텔레메트리 도크**: 2-Pass 방향성 AABB 충돌회피 라벨, 레이더 스윕·대권항로 시그널 아크·이동 패킷, 지역 락온 시 5방향 원형 퀵액션 **래디얼 HUD(`RadialTargetHud.jsx`: 피드/지식망/시도·해외비교/보고서/워치)**, 하단 웨이브폼 & `REPLAY` 미션 재생(**`TimelineScrubber.jsx`**), 42채널 7×6 LED 센서 매트릭스(**`ChannelHealthMatrix.jsx`**, 호버 시 지도 레이저 핑), 좌/우 접이식 도크(**`TelemetryDock.jsx`**, **`IntelStreamDock.jsx`**, 단축키 `[`/`]`).
- **기존 실무 뷰 업그레이드 & J.A.R.V.I.S. `⌘K` 슬래시 콘솔**
  - **정책 피드 3모드 (`PolicyFeedView.jsx`)**: 기존 카드형 외에 고밀도 **테이블 뷰** 및 좌측 리스트 + 우측 인라인 원문 리더 **스플릿 뷰** 추가.
  - **분석실 딥 점프 (`InsightsView.jsx`, `CompareStudio.jsx`)**: 상황실 타깃 락온에서 `지식망`·`시도비교`·`해외비교` 탭 및 선택 지역으로 즉시 이동 지원.
  - **보고서실 상황실 동기화 & 용지 미리보기 (`ReportsView.jsx`)**: `[상황실 현재 필터 불러오기]` 버튼 및 다크 테마에서도 A4 백지 서식을 확인하는 `[용지 보기]` 토글 추가.
  - **J.A.R.V.I.S. `⌘K` 콘솔 & 원핸드 단축키 (`CommandPalette.jsx`, `App.jsx`)**: `/focus <지역>`, `/map kr|world|globe`, `/theme light|dark|system`, `/ask <질문>` 슬래시 명령과 전역 단축키(`1`–`4`, `M`, `T`, `[`, `]`, `F`, `Esc`) 지원.
- **백엔드 실시간 텔레메트리 확장 (`backend/main.py`, `backend/export_static_site.py`)**
  - `GET /api/stream`의 `collection_progress` 이벤트를 매 채널 완료마다 송출하고 `doc_type`, `status`, `latency_ms`, `fetched_count` 필드를 추가해 42채널 LED 매트릭스 및 지도 펄스와 실시간 연동.
  - `GET /api/stats` 및 GitHub Pages 정적 스냅샷 `stats.json`에 권역별 건수·`HIGH` 건수·평균 영향도·최신 시각을 담은 `region_metrics` 추가.
  - `GET /api/documents` `limit` 상한을 `200` → `1000`으로 확대하여 상황실 지도 전체 코퍼스 집계의 정확도 확보.

### Removed
- `CommandBar.jsx`로 대체된 구버전 상단 헤더(`frontend/src/components/layout/TopHeader.jsx`) 제거.

---

## [3.0.1] - 2026-12-18

### Fixed
- **GitHub 자동 수집 30분 간격 보장 (`.github/workflows/collector.yml`, `.github/scripts/collector_loop.sh`)**: GitHub `schedule` 이벤트 지연으로 실제 수집이 4~7시간 간격으로만 돌던 문제를 "상주 루프 + 자가 릴레이 + 매시 워치독" 구조로 교체. 매 `:00`/`:30` 수집, 신규 문서 발생 시(또는 2시간마다) Pages 자동 재배포.
- **누적 DB 영속화**: 7일 미사용 시 퇴거될 수 있던 `actions/cache` 단독 저장을 `data` 브랜치(단일 커밋 강제 푸시, 히스토리 비대화 없음) 주 저장소 + 캐시 보조 백업으로 변경. 사이클마다 `integrity_check` 실패 시 직전 DB로 자동 롤백.
- `deploy-pages.yml`은 수집 없이 `data` 브랜치 스냅샷만 빌드·배포(단일 작성자 원칙), 정적 스냅샷에 다음 수집 예정 시각(`next_run_at`) 표시.

---

## [3.0.0] - 2026-12-16

### Added
- **M1 · 검색 · 1차 본문/첨부 공문서 파싱 · 데이터 신뢰도 기반 (v2.1)**
  - **SQLite FTS5 (`trigram`) 전문 검색 엔진 & 오프셋 페이지네이션 (`backend/database.py`, `backend/main.py`)**: 제목·번역제목·본문·첨부본문·키워드 통합 색인, `AND`/`-제외`/`"구문"` 불리언 검색, `relevance` 정렬, `X-Total-Count` 헤더 및 `include_meta=true` 페이지네이션(`더 보기`), `KEPASS_ENABLE_FTS5` 플래그 지원
  - **1차 첨부 공문서(HWPX/PDF) 파서 (`backend/parsers/attachment_parser.py`)**: 순수 Python OWPML XML(`.hwpx`) 및 `pypdf`(`.pdf`) 텍스트 추출, SSRF 사설 IP 차단·공식 도메인 화이트리스트·15MB/50MB Zip Bomb 가드레일, 예산(`budget_text`)·시행/마감일(`deadline_date`) 자동 추출, `POST /api/attachments/enrich` 일괄 보강 API
  - **채널 헬스 모니터링 & 교차 출처 스토리 그룹핑 (`channel_health`, `story_group_id`)**: 42개 채널별 성공률·응답지연·연속 실패 횟수 추적(`GET /api/channels/health`), 7일 유사 제목 스토리 클러스터링, 7개 시도교육청 상세 본문/날짜/첨부 추출 보강, Google News RSS `when:30d`·노이즈 필터·`.go.kr` 변동 파라미터 제거, 영문 출처명 정규화(`US ED`→`미국 교육부 (ED)` 등)
  - **미연결 기능 전면 복구**: `school_level`·`impact_level` 필터, `trends.signals` 4대 핵심 시그널 카드, 보고서 생성 범위(`region`·`doc_type`·`days_ago`) 및 삭제(`DELETE /api/reports/{id}`), `PolicyCard`/`PolicyDetailModal` 첨부·예산·일정·관련 기사 배지 연결
- **M2 · 정책 인텔리전스 & 비교 스튜디오 (v2.5)**
  - **직교 다차원 분류 & 복합 영향도 점수화 (`backend/agents/classifier_agent.py`)**: 권역 축(`scope`: `central`/`regional`/`global`)과 실질 도메인(`secondary_categories`, 해외 문서 80.5% 실질 도메인 매핑) 분리, 0~100 복합 영향도 점수(`impact_score`) 및 산출 사유(`impact_reasons`)
  - **한·영 교차 브리지 & 급상승 의제(Burst) 엔진 (`backend/agents/keyword_engine.py`)**: 10대 한·영 교육정책 개념 쌍 브리지 엣지, 최근 7일 vs 3주 기준 `burst_z`·`wow_pct`·7일 스파크라인(`burst_keywords`)
  - **비교·생애주기·유사문서 분석 엔진 (`backend/agents/compare_engine.py`, `CompareStudio.jsx`)**: 17개 기관(교육부+16개 시도교육청) × 11대 정책 확산 히트맵 및 최대 4개 지역 나란히 비교(`/api/analytics/compare/regions`), 국내 vs 해외 동일 주제 대조 보드(`/api/analytics/compare/global`), 5단계 정책 생애주기 타임라인(`/api/analytics/lifecycle`), TF-IDF 코사인 유사 정책 Top K(`/api/documents/{id}/related`), 지식 연결망 PNG 내보내기
- **M3 · 실무 워크벤치 · 네이티브 공문서 출력 · 워치리스트 · 선택형 Open API (v2.8)**
  - **네이티브 공문서 내보내기 (`backend/exporters/doc_exporter.py`)**: 순수 Python OWPML `.hwpx` 및 `python-docx` `.docx` 공문서 생성(`GET /api/reports/{id}/export?format=hwpx|docx|md`), 보고서 인라인 편집(`PATCH /api/reports/{id}`), 저장한 자료(`doc_ids`) 맞춤 브리핑 편찬, 보고서 클릭 가능 원문 링크(`[원문](url)`)·직전 기간 대비 증감 표(`prev_documents`)
  - **SQLite 퍼시스턴트 워크스페이스 (`workspace_collections`, `workspace_bookmarks`)**: 커스텀 폴더·검토 상태(`미확인`/`검토중`/`업무반영`)·메모 CRUD(`/api/workspace/*`), 기존 `localStorage` 북마크 최초 1회 자동 동기화, URL 쿼리 파라미터 딥링크(`?view=&category=&region=&q=&doc=`)
  - **맞춤 정책 워치리스트 & 일정 캘린더 (`backend/agents/watch_engine.py`, `WatchModal.jsx`)**: 키워드·분야·지역·유형·영향도 알림 규칙 CRUD(`/api/watch/rules`), SSE `watch_alert` 실시간 토스트·브라우저 Web Notification·SSRF 검증 Webhook 발송, 맞춤 RSS 2.0 피드(`GET /api/rss`), 시행·마감 일정 캘린더(`GET /api/calendar`)
  - **선택형 공공 Open API 스크레이퍼 (`backend/scrapers/open_api_scrapers.py`)**: `OPEN_ASSEMBLY_API_KEY`(열린국회정보 교육위 의안) 및 `LAW_GO_KR_OC`(법제처 입법예고) 키 설정 시 자동 활성화(미설정 시 무오류 건너뜀)
- **M4 · 선택형 로컬 AI 코파일럿 & MCP 서버 (v3.0)**
  - **Opt-in 로컬 AI 어댑터 (`backend/agents/llm_adapter.py`, `AiAssistantModal.jsx`)**: 기본 `AI_PROVIDER=none`(Zero API Key · 외부 호출 0건) 완벽 유지, 사용자 설정 시 로컬 Ollama 또는 OpenAI 호환 서버(LM Studio 등)로 원클릭 번역(`/api/ai/translate/{id}`), 4요소 요약(`/api/ai/summarize/{id}`), `[#ID]` 인용 강제 정책 Q&A(`/api/ai/ask`) 및 `Zero-AI 엄격 모드` 토글 제공
  - **로컬 MCP 서버 (`backend/mcp_server.py`, `docs/MCP_SERVER.md`)**: 외부 SDK 무의존 JSON-RPC 2.0 stdio MCP 서버로 6개 도구(`search_policies`, `get_policy_detail`, `get_burst_trends`, `compare_regions`, `compare_global`, `generate_policy_brief`) 노출
- **정적 GitHub Pages v3.0 패리티 & 테스트 확충**: `staticApi.js`에 M2~M4 전 기능 클라이언트 구현 반영, 자동화 테스트 **52건 전원 통과**(M1 15건, M2 4건, M3 6건, M4 3건 신규 추가), `build_exe.bat`에 `parsers`/`exporters` 서브모듈 패키징 반영

---

## [2.0.0] - 2026-12-14

### Added
- **42개 채널 5대 데이터군 확장 (`backend/scrapers/extended_scrapers.py`)**
  - 기존 공식 보도자료(`press`, 28개)에 국책연구기관(`research`: KEDI·KICE·KERIS·KRIVET 4개), 교육 전문언론(`media`: 한국교육신문·에듀프레스·한국대학신문·베리타스알파 4개), 정책·입법(`legislation`: 정책브리핑·국회 교육위·교육부 법령예고 3개), 해외·학술(`academic`: arXiv 교육·AI Atom API·World Bank·Brookings 3개) 14개 채널을 추가해 총 42개 채널로 확장
  - `normalize_url()` 추적 파라미터(`utm_*`, `fbclid`, `gclid`, `ref`) 제거 및 최근 14일 동일 출처/제목 이중 중복 차단 도입
- **실시간 오토세이브 자동수집 & SSE 스트리밍 (`backend/event_bus.py`, `backend/database.py`, `backend/main.py`)**
  - `APScheduler` 기반 백그라운드 주기 자동수집(기본 20분, 5~180분 설정, `KEPASS_DISABLE_SCHEDULER=1` 테스트 비활성화 지원)
  - 스레드 안전 `RealtimeEventBus` 및 `GET /api/stream` SSE 엔드포인트(`connected`, `collection_started`, `collection_progress`, `doc_saved`, `collection_finished`, `autosave_config_updated` + 25초 heartbeat)
  - SQLite WAL 모드(`PRAGMA journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=5000`) 및 신규 테이블 2종(`auto_collect_config`, `collection_runs`), `policy_documents.doc_type` 컬럼·인덱스 추가
  - 신규 API 엔드포인트: `GET /api/stream`, `GET/POST /api/autosave/config`, `GET /api/autosave/history`, `GET /api/documents/{doc_id}`, `GET /api/analytics/insights`, `POST /api/keywords/reindex`
- **순수 Python 키워드 마이닝 · 동시출현 지식 연결망 엔진 (`backend/agents/keyword_engine.py`)**
  - 보일러플레이트 정제, 교육정책 도메인 복합용어 사전(`DOMAIN_LEXICON`), 한국어 조사 정제, TF-IDF 가중치, 동시출현(Co-occurrence) 연결망, 가중 레이블 전파 군집 탐지, 하이브리드 문서 노드(`include_docs`), 사실 기반 인사이트 합성 구현(`<150ms / 500건`)
- **프론트엔드 전면 리디자인 & 60fps 지식 연결망 스튜디오 (`frontend/`)**
  - **Tailwind CSS v4 (`@tailwindcss/vite`)** + **Base UI (`@base-ui/react`)** + **Sonner** + **CVA** + KRDS 기반 `tokens.css` 디자인 시스템 및 K-Beacon Prism 브랜드 CI(`BrandLogo.jsx`, `favicon.svg`) 도입
  - 반응형 **통합 3탭 구조**(`정책 목록` · `동향` · `보고서`) 및 글로벌 **`⌘K` / `Ctrl+K` 커맨드 팔레트(`CommandPalette.jsx`)**, View Transitions 화면 전환 적용
  - `InsightsView` · `KeywordWordCloud` · `KeywordNetworkGraph`(60fps HTML5 Canvas 물리 시뮬레이션, 카메라 제어, 로컬 깊이 탐색, 타임랩스 재생, 전체화면 인스펙터, 원문 드릴다운) 구현
  - 자료 수집 제어 센터(`CollectModal.jsx`) 및 좌측 생성기·목차(TOC)·A4 인쇄 지원 보고서 뷰(`ReportsView.jsx`) 추가
- **GitHub Pages + GitHub Actions 자동 스냅샷 배포 (`backend/export_static_site.py`, `frontend/src/api/staticApi.js`, `.github/workflows/deploy-pages.yml`)**
  - 매시 28분·58분(30분 주기, `:00`/`:30` 큐 혼잡 회피) 자동 수집·정적 JSON 스냅샷 추출 후 GitHub Pages(`https://ll7098ll.github.io/k-epass/`)로 자동 배포하는 무비용 정적 호스팅 모드 지원
  - `actions/cache` 기반 누적 SQLite DB 보존, `PRAGMA wal_checkpoint(TRUNCATE)` 및 `PRAGMA integrity_check` 무결성 검증, 워크플로 재실행(Re-run) 시 중복 `github-pages` 아티팩트 자동 정리, `staticApi.js` `cache: 'no-cache'` 적용으로 배포 안정성 강화 (2026-12-15)
  - 정적 모드에서도 다차원 필터·검색·동적 키워드 연결망 재계산·브라우저 내 6대 챕터 보고서 생성·A4 인쇄 완벽 지원 (`VITE_STATIC_MODE=true`)
- **Windows 단독 실행파일(`.exe`) 패키징 (`backend/launcher.py`, `build_exe.bat`)**
  - PyInstaller `--onefile`로 `frontend/dist`를 내장한 `K-EPASS.exe` 빌드 지원, `sys.frozen` 환경의 DB·정적 파일 경로 자동 보정 및 사용 가능 포트(8000~8020) 자동 탐색
- **자동화 테스트 확대**
  - `backend/tests/test_autosave_and_extended.py`(5건), `backend/tests/test_keyword_network_and_insights.py`(8건), `backend/tests/test_static_export.py`(1건) 추가, 총 24건 테스트 통과

### Changed
- **Zero API Key 로컬 규칙 기반 아키텍처 전환**: 외부 생성형 AI(`google-genai`, Gemini API, BYOK 헤더/모달/설정 페이지)를 제거하고, 12대 교육정책 영역 분류(`ClassifierAgent`), 원문 발췌, 국가/기관 키워드 태깅(`TranslationAgent`), 6대 챕터(Ⅰ~Ⅵ) 사실 기반 동향 보고서(`ReportAgent`)로 일원화
- **프론트엔드 빌드 최적화**: React `lazy()` 및 Vite 8 Rolldown 코드 스플리팅(`vendor-react`, `vendor-icons`, 뷰별 청크 분리) 적용, Oxlint 경고 0건 유지
- **초기 샘플 DB 및 CI 갱신**: `education_policy.db`를 5대 데이터군 포함 **426건 정책 문서 · 16건 동향 보고서**로 갱신하고 WAL 체크포인트 완료; GitHub Actions CI에 전체 23건 백엔드 테스트 및 최신 프론트엔드 의존성 설치 반영

### Removed
- `backend/agents/agent_factory.py`, `backend/agents/filter_agent.py` 및 `google-genai` 의존성
- `POST /api/settings/validate-key`, `POST /api/documents/{doc_id}/re-analyze` 엔드포인트
- 구버전 PC/모바일 분리 뷰(`PCView`, `MobileView`), BYOK 설정 UI(`EngineSettingsPage`, `ApiKeyModal`), 구버전 CSS 파일(`App.css`, `theme.css`, `layout.css`, `components.css`)

---

## [1.1.0] - 2026-12-10

### Added
- **데이터 진위 및 분석 출처 표기 체계**
  - `policy_documents`에 `analysis_source`(`llm` / `rule`) 및 `is_sample` 컬럼, `policy_reports`에 `report_source` 컬럼 추가 및 자동 마이그레이션
  - 카드·상세 모달·보고서 뷰어에 `AI 분석` / `규칙 분류` / `시연 샘플` / `미번역(원문)` / `기초 집계 (AI 미연결)` 배지 표시
- **수집 상태 추적 API 및 병렬 수집**
  - `GET /api/collect/status` 엔드포인트 및 중복 실행 방지 잠금 추가
  - 28개 채널 네트워크 수집을 `ThreadPoolExecutor(max_workers=6)`로 병렬화하고 실패 기관(`failed_sources`) 기록
- **자동 테스트 및 CI 강화**
  - 백엔드 단위 테스트 12건 추가 (`backend/tests/test_data_integrity.py`, `backend/tests/test_security_and_client.py`)
  - GitHub Actions CI에 `unittest` 및 프론트엔드 `npm run lint` 단계 추가

### Changed
- **스크레이퍼 및 AI 폴백 정직화**: 수집 실패 시 가짜 mock 데이터 저장을 차단(`[]` 반환)하고, AI 미연결 시 허구 요약·번역·보고서 대신 원문 발췌·원문 유지·사실 기반 집계로 전환
- **`google-genai` SDK 전환**: 지원 종료된 `google-generativeai`의 전역 `genai.configure()`를 제거하고 요청별 독립 `google.genai.Client` 및 생성 시점 모델 폴백 체인으로 교체
- **로컬 전용 보안 강화**: `127.0.0.1` 기본 바인딩, 로컬 CORS 화이트리스트, SPA `realpath` 경로 검증, `limit` 상한(`1~200`), 백그라운드 작업 전용 독립 DB 세션 적용
- **프론트엔드 UX 및 성능**: `src/api/client.js` 상대 경로 + Vite `/api` 프록시 통합, 검색 300ms 디바운스 + `AbortController`, 수집 상태 폴링, SQLite 필터·정렬 인덱스 5개 추가, Oxlint 경고 0건 달성
- **샘플 DB 정리**: `education_policy.db`에서 가짜 mock 문서 7건 삭제, 허구 번역 35건 및 템플릿 요약 129건 정리

---

## [1.0.0] - 2026-12-10

### Added
- **28개 채널 통합 수집 파이프라인**
  - 대한민국 교육부(`moe.go.kr`) 공식 보도자료 직접 크롤링 및 담당부서·첨부파일(`.hwpx`/`.pdf`) 링크 추출 (`KrMinistryOfficialScraper`)
  - 전국 16개 시도교육청(광주·전남 통합 포함) 다계층 공식 수집기 (`KrOfficialRegionalScraper`: Tier 1 직접 HTML 파싱, Tier 2 Playwright 동적 우회, Tier 3 공식 배포 피드 자동 폴백)
  - 해외 11개국 및 국제기구(미국 ED, 영국 DfE Atom, OECD, UNESCO, 호주, 싱가포르, 일본, 캐나다, 핀란드, 독일, 에스토니아) 실시간 수집기 (`GlobalGovScraper`)
- **Gemini 기반 멀티 에이전트 분석 엔진 (`backend/agents/`)**
  - `agent_factory.py`: 다계층 Fallback 모델 체인 (`gemini-3.5-flash-lite` → `gemini-2.5-flash-lite` → `gemini-2.0-flash-lite` → `gemini-1.5-flash`) 및 실시간 API 키·지연시간 핑 테스트
  - `TranslationAgent`: 해외 정책 보도자료 영한 번역 및 핵심 키워드 5개 추출
  - `ClassifierAgent`: 6대 분야·6대 학교급 자동 분류, 4대 정책 펄스 요약(추진 배경 / 주요 내용 및 지원 / 시행 일정 / 기대 효과), 영향도(`HIGH`/`MEDIUM`/`LOW`) 및 수혜 대상 태그 추출
  - `ReportAgent`: 공문서 개조식 표준 4대 챕터(Ⅰ~Ⅳ) 테마별 교육정책 동향 종합 보고서 생성
  - API 키 미설정·장애 시 무중단 규칙 기반(Rule-Based) 폴백 엔진 지원
- **FastAPI 백엔드 및 SQLite 자동 마이그레이션 (`backend/main.py`, `backend/database.py`)**
  - 8개 REST API 엔드포인트 (`/api/settings/validate-key`, `/api/collect`, `/api/documents`, `/api/documents/{doc_id}/re-analyze`, `/api/stats`, `/api/reports/generate`, `/api/reports`, `/api/reports/{report_id}`)
  - 단일 포트(8000) SPA 정적 서빙 및 Windows 원클릭 실행 스크립트(`run_system.bat`)
- **React 19 + Vite 8 반응형 대시보드 (`frontend/`)**
  - 768px 기준 PC 전용 2열 뷰(`PCView`) 및 모바일 전용 5탭 뷰(`MobileView`) 분리
  - 다차원 필터링(분야·학교급·지역·기간·정렬·통합 검색), 당일 주요 정책 브리핑, 기관별 수집 현황, 트렌딩 키워드, 스크랩 보관함(`localStorage`)
  - 전용 분석 엔진 설정 페이지(`EngineSettingsPage.jsx`) 및 BYOK 모달(`ApiKeyModal.jsx`), 라이트/다크 테마 전환
  - CSV(UTF-8 BOM) 내보내기, 마크다운 보고서 복사·다운로드, A4 인쇄 최적화
- **프로젝트 문서화 및 거버넌스**
  - `README.md`, `ARCHITECTURE.md`, `docs/API.md`, `docs/USER_GUIDE.md`, `docs/SCRAPERS.md`, `CONTRIBUTING.md`, `SECURITY.md`, `LICENSE`, GitHub Issue/PR 템플릿 및 CI 워크플로
  - 초기 샘플 SQLite 데이터베이스(`education_policy.db`, 234건 정책 문서·12건 동향 보고서) 포함
