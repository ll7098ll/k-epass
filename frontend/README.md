# K-EPASS Frontend

React 19 + Vite 8 기반 K-EPASS(교육정책 분석평가 지원시스템) 웹 대시보드 프론트엔드입니다.

전체 프로젝트 개요 및 백엔드 연동 방법은 루트 [README.md](../README.md) 및 [ARCHITECTURE.md](../ARCHITECTURE.md)를 참고하세요.

## 개발 명령어

```bash
# 의존성 설치
npm install

# 개발 서버 실행 (Vite HMR)
npm run dev

# Oxlint 정적 분석
npm run lint

# 프로덕션 번들 빌드 (결과물: frontend/dist -> FastAPI 단일 포트 서빙에 사용)
npm run build
```

## 주요 디렉토리

- `src/components/pc/`: PC 전용 2열 대시보드 (`PCHeader.jsx`, `PCView.jsx`)
- `src/components/mobile/`: 모바일 전용 5탭 뷰 (`MobileHeader.jsx`, `MobileView.jsx`)
- `src/components/feed/`: 정책 카드, 필터 툴바, 브리핑, 상세 모달
- `src/components/panels/`: 사이드바 위젯, 동향 보고서 뷰어/모달, 마크다운 렌더러
- `src/components/settings/`: BYOK 분석 엔진 설정 (`EngineSettingsPage.jsx`, `ApiKeyModal.jsx`)
- `src/styles/`: 라이트/다크 테마 토큰 및 반응형·A4 인쇄 스타일
