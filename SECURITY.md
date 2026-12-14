# 보안 정책 (Security Policy)

## 1. 로컬 퍼스트 · 제로 외부 AI 전송 원칙 (Zero API Key)

K-EPASS v2.0은 **외부 생성형 AI API를 호출하지 않는 로컬 전용 규칙·텍스트 마이닝 아키텍처**를 채택합니다.

- **외부 API 키 불필요**: Gemini 등 외부 LLM API 키를 수집·저장·전송하지 않으며, 분석·분류·키워드 연결망·보고서 생성이 모두 로컬 Python 프로세스 내에서 완결됩니다.
- **브라우저 저장 범위 최소화**: 브라우저 `localStorage`에는 사용자의 테마(`eduradar_theme`)와 스크랩 보관함(`eduradar_bookmarks`)만 저장됩니다.
- **환경변수 파일 주의**: 선택적 운영 설정을 위해 `.env` 파일을 생성하는 경우 `.gitignore`에 의해 Git 추적에서 제외됩니다. 민감정보가 포함된 `.env` 파일은 절대 커밋하지 마세요.

## 2. 로컬 전용 기본 보안 구성 및 외부 배포 시 권장사항

기본 설정은 **로컬 전용 단일 사용자 환경(`127.0.0.1:8000`)**으로 잠겨 있습니다.
- `run_system.bat` 및 `backend/main.py`는 `127.0.0.1`에만 바인딩되어 같은 네트워크(LAN/Wi-Fi)의 외부 기기 접근을 차단합니다.
- `CORSMiddleware`는 로컬 오리진(`localhost`/`127.0.0.1`, 포트 `8000`/`5173`)과 `GET`/`POST`/`OPTIONS` 메서드, `Content-Type` 헤더만 허용합니다.
- SPA 정적 파일 서빙 시 `os.path.realpath()` 검증으로 `frontend/dist` 외부로의 디렉토리 경로 탈출(Path Traversal)을 차단합니다.

외부 네트워크나 공용 서버에 배포할 경우 다음 조치를 추가로 적용하세요.

1. **HTTPS 적용**: TLS(HTTPS) 리버스 프록시(Nginx, Caddy 등)를 구성하고 `/api/stream` SSE 경로의 버퍼링 및 타임아웃을 적절히 설정하세요.
2. **CORS 오리진 조정**: `backend/main.py`의 `LOCAL_CORS_ORIGINS`를 실제 배포 도메인 목록으로 교체하세요.
3. **쓰기·관리 엔드포인트 보호**: `POST /api/collect`, `POST /api/autosave/config`, `POST /api/keywords/reindex`, `POST /api/reports/generate` 등 쓰기·수집 트리거 엔드포인트에 인증 미들웨어 또는 속도 제한(Rate Limiting)을 추가하세요.
4. **SSL 인증서 검증 검토**: 일부 국내 공공기관 웹사이트의 TLS 호환성을 위해 수집기에서 `verify=False` 옵션이 사용되고 있습니다. 내부망 또는 신뢰 환경 외에서는 해당 옵션을 검토하세요.

## 3. 취약점 제보 (Reporting a Vulnerability)

보안 취약점이나 민감정보 노출을 발견하신 경우, 공개 이슈 대신 GitHub Security Advisories 또는 저장소 관리자에게 비공개로 제보해 주시기 바랍니다.

- 제보 시 재현 절차, 영향 범위, 관련 파일 경로를 함께 안내해 주시면 신속히 확인 및 패치를 진행하겠습니다.
