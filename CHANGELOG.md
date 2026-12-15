# Changelog

All notable changes to **K-EPASS (Korea Educational Policy Analysis & Support System)** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
- **초기 샘플 DB 및 CI 갱신**: `education_policy.db`를 5대 데이터군 포함 **426건 정책 문서 · 16건 동향 보고서**로 갱신하고 WAL 체크포인트 완료; GitHub Actions CI에 전체 24건 백엔드 테스트 및 최신 프론트엔드 의존성 설치 반영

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
