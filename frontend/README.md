# K-EPASS Frontend

React 19 + Vite 8 + Tailwind CSS v4 + Base UI 기반 K-EPASS(교육정책 분석평가 지원시스템) 웹 대시보드 프론트엔드입니다.

전체 프로젝트 개요 및 백엔드 연동 방법은 루트 [README.md](../README.md) 및 [ARCHITECTURE.md](../ARCHITECTURE.md)를 참고하세요.

## 개발 명령어

```bash
# 의존성 설치
npm install

# 개발 서버 실행 (Vite HMR, /api -> http://127.0.0.1:8000 프록시)
npm run dev

# Oxlint 정적 분석
npm run lint

# 프로덕션 번들 빌드 (결과물: frontend/dist -> FastAPI 단일 포트 서빙에 사용)
npm run build

# GitHub Pages 정적 스냅샷 모드 빌드 (frontend/public/data/*.json 필요)
VITE_STATIC_MODE=true VITE_BASE_PATH=/k-epass/ npm run build
```

## 주요 디렉토리

- `src/api/`: 로컬 FastAPI 클라이언트(`client.js`) 및 GitHub Pages 정적 스냅샷 어댑터(`staticApi.js` — `cache: 'no-cache'`, v3.0 비교분석·워크스페이스·워치리스트·클라이언트 보고서 지원)
- `src/components/analytics/`: 동향 · 비교분석 · 지식 연결망 스튜디오 (`InsightsView`, `CompareStudio`, `KeywordWordCloud`, `KeywordNetworkGraph`) 및 `graph/` 60fps HTML5 Canvas 엔진
- `src/components/feed/`: 다차원 정책 피드 (`PolicyFeedView`, `PolicyCard`, `PolicyDetailModal`)
- `src/components/layout/`: 상단 3탭 헤더 (`TopHeader`), 모바일 하단 3탭 (`BottomMobileNav`), 글로벌 `⌘K` 커맨드 팔레트 (`CommandPalette`)
- `src/components/panels/`: 자료 수집 제어 센터 (`CollectModal`), 6대 챕터 보고서 뷰 (`ReportsView`), 마크다운 렌더러 (`MarkdownViewer`)
- `src/components/brand/`: K-Beacon Prism 브랜드 CI (`BrandLogo.jsx`)
- `src/components/ui/`: Base UI + CVA 기반 디자인 프리미티브 (`Button`, `Badge`, `Dialog`, `Select`, `Controls`, `Skeleton`, `Tooltip`)
- `src/constants/categories.js`: 12대 정책 영역, 5대 문서유형, 지역 및 보고서 테마 상수
- `src/styles/`: KRDS 라이트/다크 디자인 토큰(`tokens.css`), 그래프(`graph.css`), 마크다운(`markdown.css`), A4 인쇄(`print.css`)
