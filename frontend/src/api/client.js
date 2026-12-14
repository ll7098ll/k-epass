import { staticApiFetch } from './staticApi';

// 기본값은 상대 경로('')를 사용해 FastAPI 단일 포트 서빙 및 Vite 개발 프록시와 자동 연동됩니다.
// 별도 백엔드 주소를 지정하려면 VITE_API_BASE 환경변수를 설정하세요.
export const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/+$/, '');

// GitHub Pages 정적 스냅샷 배포 모드 (VITE_STATIC_MODE=true)
export const IS_STATIC_MODE = import.meta.env.VITE_STATIC_MODE === 'true';

/**
 * 로컬 FastAPI 서버와 GitHub Pages 정적 스냅샷 모드를 투명하게 전환하는 공용 API 호출기.
 */
export function apiFetch(path, options) {
  if (IS_STATIC_MODE) {
    return staticApiFetch(path, options);
  }
  return fetch(`${API_BASE}${path}`, options);
}
