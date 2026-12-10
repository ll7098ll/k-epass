# 보안 정책 (Security Policy)

## 1. API 키 및 민감정보 처리 원칙 (BYOK)

K-EPASS는 **BYOK (Bring Your Own Key)** 아키텍처를 기본으로 채택합니다.

- **브라우저 로컬 저장**: 사용자가 UI(`분석 엔진 설정`)에서 입력한 Google Gemini API 키는 브라우저의 `localStorage`(`eduradar_gemini_api_key`)에만 저장되며, 백엔드 데이터베이스(`education_policy.db`)나 로그 파일에 영구 저장되지 않습니다.
- **요청 단위 전달**: 분석·번역·보고서 생성·연결 테스트 요청 시 HTTP 헤더(`X-Gemini-Api-Key`, `X-Gemini-Model`)를 통해 서버로 전달되어 해당 요청 처리에만 사용됩니다.
- **서버 환경변수 폴백**: 선택적으로 프로젝트 루트 또는 `backend/`의 `.env` 파일에 `GEMINI_API_KEY`를 지정할 수 있습니다. `.env` 파일은 `.gitignore`에 의해 Git 추적에서 제외되므로 **절대 커밋하지 마세요.**

## 2. 운영 및 배포 시 보안 권장사항

기본 설정은 로컬 단일 사용자 환경(`http://localhost:8000`)을 기준으로 구성되어 있습니다. 외부 네트워크나 공용 서버에 배포할 경우 다음 조치를 반드시 적용하세요.

1. **HTTPS 적용**: API 키가 요청 헤더(`X-Gemini-Api-Key`)로 전송되므로 외부 노출 시 TLS(HTTPS) 리버스 프록시(Nginx, Caddy 등)를 필수 구성하세요.
2. **CORS 오리진 제한**: `backend/main.py`의 `allow_origins=["*"]`를 실제 프론트엔드 도메인 목록으로 제한하세요.
3. **수집 엔드포인트 보호**: `POST /api/collect`, `POST /api/documents/{doc_id}/re-analyze`, `POST /api/reports/generate` 등 쓰기·LLM 호출 엔드포인트에 인증 미들웨어 또는 속도 제한(Rate Limiting)을 추가하세요.
4. **SSL 인증서 검증 검토**: 일부 국내 공공기관 웹사이트의 TLS 호환성을 위해 수집기에서 `verify=False` 옵션이 사용되고 있습니다. 내부망 또는 신뢰 환경 외에서는 해당 옵션을 검토하세요.

## 3. 취약점 제보 (Reporting a Vulnerability)

보안 취약점이나 민감정보 노출을 발견하신 경우, 공개 이슈 대신 GitHub Security Advisories 또는 저장소 관리자에게 비공개로 제보해 주시기 바랍니다.

- 제보 시 재현 절차, 영향 범위, 관련 파일 경로를 함께 안내해 주시면 신속히 확인 및 패치를 진행하겠습니다.
