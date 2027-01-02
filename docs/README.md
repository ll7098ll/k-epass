# 📚 K-EPASS 문서 허브 (Documentation Hub)

**K-EPASS (교육정책 분석평가 지원시스템)**의 모든 기술·운영·사용자 문서를 역할별로 안내합니다.

<div align="center">

![K-EPASS Architecture & Workflow](./assets/architecture.svg)

</div>

---

## 🧭 역할별 추천 읽기 순서

| 대상 | 추천 문서 경로 |
| :--- | :--- |
| **정책 연구자 · 교육청/학교 실무자** | [README.md](../README.md) → [사용자 가이드](./USER_GUIDE.md) → [42개 수집 채널 레퍼런스](./SCRAPERS.md) |
| **백엔드 · 프론트엔드 개발자** | [시스템 아키텍처](../ARCHITECTURE.md) → [개발 안내서](./DEVELOPMENT.md) → [REST & SSE API 명세서](./API.md) → [기여 가이드](../CONTRIBUTING.md) |
| **시스템 운영 · 배포 담당자** | [배포 가이드](./DEPLOYMENT.md) → [보안 정책](../SECURITY.md) → [변경 이력](../CHANGELOG.md) |

---

## 📂 전체 문서 목차

### 1. 핵심 설계 및 레퍼런스
- [🏛️ 시스템 아키텍처 (`ARCHITECTURE.md`)](../ARCHITECTURE.md) — Mermaid 시스템 구조도, 60fps 오프라인 전략 지도 · 매 채널 SSE 시퀀스, 디렉토리 구조, SQLite WAL 10개 테이블 + FTS5 스키마 및 단일 포트 서빙
- [🧩 REST & SSE API 명세서 (`docs/API.md`)](./API.md) — v3.1 45개 FastAPI REST/SSE 엔드포인트, 매 채널 `collection_progress`, `region_metrics` 통계 JSON 및 cURL 예시
- [🤖 로컬 MCP 서버 가이드 (`docs/MCP_SERVER.md`)](./MCP_SERVER.md) — JSON-RPC 2.0 stdio MCP 서버(6개 도구) 연동 및 CLI 검증 가이드
- [🌐 42개 수집 채널 레퍼런스 (`docs/SCRAPERS.md`)](./SCRAPERS.md) — 5대 데이터군(공식 보도자료 28 · 국책연구 4 · 교육언론 4 · 정책/입법 3 · 해외/학술 3) 명세 및 수집기 확장 규약

### 2. 사용 · 개발 · 배포 안내
- [🧭 사용자 가이드 (`docs/USER_GUIDE.md`)](./USER_GUIDE.md) — Zero API Key 즉시 실행, 4대 작전 모듈(상황실·피드·분석실·보고서), 듀얼 테마 & `⌘K` 슬래시 콘솔·단축키, 60fps 3시점 전략 지도, 비교분석·지식 연결망, 6대 챕터 HWPX/DOCX 보고서 및 FAQ
- [🛠️ 개발 안내서 (`docs/DEVELOPMENT.md`)](./DEVELOPMENT.md) — 로컬 개발 서버, Mock 파이프라인, unittest 54건 + pytest 10건 · Oxlint · Vite 빌드 검증, 정적 스냅샷 검증, 수집기·지도·키워드 엔진·UI 확장 가이드
- [🚢 배포 가이드 (`docs/DEPLOYMENT.md`)](./DEPLOYMENT.md) — GitHub Pages 30분 상주 수집(`data` 브랜치) 및 자동 스냅샷 배포, 단일 포트 운영, Docker 멀티스테이지 빌드, Nginx HTTPS + SSE 리버스 프록시, SQLite WAL 안전 백업·복원

### 3. 프로젝트 거버넌스 및 변경 이력
- [🤝 기여 가이드 (`CONTRIBUTING.md`)](../CONTRIBUTING.md) — 브랜치·커밋 규칙 및 PR 검증 체크리스트
- [🛡️ 보안 정책 (`SECURITY.md`)](../SECURITY.md) — 로컬 전용 실행 원칙, 외부 AI 미전송, 외부 배포 시 보안 권장사항
- [📜 행동 강령 (`CODE_OF_CONDUCT.md`)](../CODE_OF_CONDUCT.md) — 커뮤니티 협업 원칙
- [📝 변경 이력 (`CHANGELOG.md`)](../CHANGELOG.md) — 버전별 주요 기능 및 개선 기록 (v3.1.0 듀얼 테마 통합 상황실 포함)
- [📄 라이선스 (`LICENSE`)](../LICENSE) — MIT License

### 4. 시각화 자산 (`docs/assets/`)
- `docs/assets/banner.svg` — K-EPASS README 히어로 배너 (K-Beacon Prism CI · 1200×320)
- `docs/assets/architecture.svg` — 4단계 수집·마이닝·SSE·지식 연결망 워크플로 (1120×300)
- `docs/assets/icons/f1.svg` ~ `f4.svg` — 핵심 기능 2×2 카드 아이콘 (36×36)
