# 📚 K-EPASS 문서 허브 (Documentation Hub)

**K-EPASS (교육정책 분석평가 지원시스템)**의 모든 기술·운영·사용자 문서를 역할별로 안내합니다.

<div align="center">

![K-EPASS Architecture & Workflow](./assets/architecture.svg)

</div>

---

## 🧭 역할별 추천 읽기 순서

| 대상 | 추천 문서 경로 |
| :--- | :--- |
| **정책 연구자 · 교육청/학교 실무자** | [README.md](../README.md) → [사용자 가이드](./USER_GUIDE.md) → [수집 채널 레퍼런스](./SCRAPERS.md) |
| **백엔드 · 프론트엔드 개발자** | [시스템 아키텍처](../ARCHITECTURE.md) → [개발 안내서](./DEVELOPMENT.md) → [REST API 명세서](./API.md) → [기여 가이드](../CONTRIBUTING.md) |
| **시스템 운영 · 배포 담당자** | [배포 가이드](./DEPLOYMENT.md) → [보안 정책](../SECURITY.md) → [변경 이력](../CHANGELOG.md) |

---

## 📂 전체 문서 목차

### 1. 핵심 설계 및 레퍼런스
- [🏛️ 시스템 아키텍처 (`ARCHITECTURE.md`)](../ARCHITECTURE.md) — 시스템 구조도(Mermaid), 데이터 동기화 시퀀스, 디렉토리 구조, SQLite 스키마 및 단일 포트 서빙
- [🧩 REST API 명세서 (`docs/API.md`)](./API.md) — 8개 FastAPI 엔드포인트, BYOK 요청 헤더(`X-Gemini-Api-Key`), 요청/응답 JSON 및 cURL 예시
- [🌐 28개 수집 채널 레퍼런스 (`docs/SCRAPERS.md`)](./SCRAPERS.md) — 교육부·16개 시도교육청(Tier 1/2/3)·해외 11개국 수집 방식 및 수집기 확장 규약

### 2. 사용 · 개발 · 배포 안내
- [🧭 사용자 가이드 (`docs/USER_GUIDE.md`)](./USER_GUIDE.md) — 원클릭/수동 실행, Gemini API 키 발급 및 연결 테스트, 다차원 필터링, 심층 재분석, 공문서형 보고서 및 내보내기, FAQ
- [🛠️ 개발 안내서 (`docs/DEVELOPMENT.md`)](./DEVELOPMENT.md) — 로컬 개발 서버, Mock 파이프라인 검증, 린트·빌드 테스트, 에이전트·수집기·UI 확장 가이드
- [🚢 배포 가이드 (`docs/DEPLOYMENT.md`)](./DEPLOYMENT.md) — 단일 포트 운영, Docker 멀티스테이지 빌드, Nginx HTTPS 리버스 프록시, SQLite 백업·복원

### 3. 프로젝트 거버넌스 및 변경 이력
- [🤝 기여 가이드 (`CONTRIBUTING.md`)](../CONTRIBUTING.md) — 브랜치·커밋 규칙 및 PR 검증 체크리스트
- [🛡️ 보안 정책 (`SECURITY.md`)](../SECURITY.md) — BYOK 키 저장 원칙 및 외부 노출 시 보안 권장사항
- [📜 행동 강령 (`CODE_OF_CONDUCT.md`)](../CODE_OF_CONDUCT.md) — 커뮤니티 협업 원칙
- [📝 변경 이력 (`CHANGELOG.md`)](../CHANGELOG.md) — 버전별 주요 기능 및 개선 기록
- [📄 라이선스 (`LICENSE`)](../LICENSE) — MIT License

### 4. 시각화 자산 (`docs/assets/`)
- `docs/assets/banner.svg` — K-EPASS README 히어로 배너 (1200×320)
- `docs/assets/architecture.svg` — 4단계 수집·분석·탐색·보고서 워크플로 (1120×300)
- `docs/assets/icons/f1.svg` ~ `f4.svg` — 핵심 기능 2×2 카드 아이콘 (36×36)
