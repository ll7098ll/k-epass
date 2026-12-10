// 기본값은 상대 경로('')를 사용해 FastAPI 단일 포트 서빙 및 Vite 개발 프록시와 자동 연동됩니다.
// 별도 백엔드 주소를 지정하려면 VITE_API_BASE 환경변수를 설정하세요.
export const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/+$/, '');
