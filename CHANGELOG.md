# Changelog

All notable changes to **K-EPASS (Korea Educational Policy Analysis & Support System)** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
