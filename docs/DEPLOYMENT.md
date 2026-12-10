# 🚢 K-EPASS 배포 및 운영 가이드 (Deployment Guide)

본 문서는 **K-EPASS (교육정책 분석평가 지원시스템)**를 로컬 단일 포트 환경, Docker 컨테이너, 그리고 HTTPS 리버스 프록시(Nginx) 기반 사내·클라우드 서버에 안전하게 배포하는 절차를 안내합니다.

---

## 1. 아키텍처 요약 (단일 포트 서빙)

K-EPASS 백엔드(`backend/main.py`)는 `frontend/dist`가 존재할 때 `/assets` 정적 리소스와 SPA 라우팅(`index.html`)을 FastAPI 포트(`8000`)에서 직접 서빙합니다.

- `/api/*`: FastAPI REST API 라우터 처리
- `/assets/*` 및 그 외 경로: React 19 프로덕션 번들(`frontend/dist`) 서빙

따라서 별도의 프론트엔드 호스팅 서버 없이 단일 프로세스 또는 단일 컨테이너로 전체 서비스를 운영할 수 있습니다.

---

## 2. 로컬 / 사내 PC 단일 포트 운영

### Windows (원클릭)
저장소 루트에서 `run_system.bat`을 실행하면 `.venv`, 의존성, `frontend/dist` 빌드를 자동 확인한 뒤 `http://localhost:8000`으로 기동됩니다.

### Linux / macOS (프로덕션 워커)
```bash
# 1. 프론트엔드 빌드
cd frontend && npm ci && npm run build && cd ..

# 2. 백엔드 의존성 설치
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt

# 3. 프로덕션 실행 (--reload 제외)
cd backend
python -m uvicorn main:app --host 0.0.0.0 --port 8000
```

> **참고 (SQLite 동시성):** SQLite 파일 잠금 충돌을 방지하기 위해 단일 인스턴스 환경에서는 Uvicorn 워커 수를 기본값(`1`)으로 유지하는 것을 권장합니다.

---

## 3. Docker 멀티스테이지 배포

프론트엔드 빌드 단계와 Python FastAPI 런타임 단계를 분리한 `Dockerfile` 예시입니다.

```dockerfile
# Stage 1: Frontend Build
FROM node:22-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Backend Runtime
FROM python:3.12-slim
WORKDIR /app

COPY backend/requirements.txt ./backend/
RUN pip install --no-cache-dir -r backend/requirements.txt

COPY backend/ ./backend/
COPY education_policy.db ./education_policy.db
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

EXPOSE 8000
WORKDIR /app/backend
CMD ["python", "-m", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
```

컨테이너 실행 시 데이터 영속성을 위해 `education_policy.db`를 볼륨으로 마운트하세요.

```bash
docker build -t k-epass:latest .
docker run -d --name k-epass \
  -p 8000:8000 \
  -v $(pwd)/education_policy.db:/app/education_policy.db \
  k-epass:latest
```

---

## 4. 외부 공개 시 Nginx HTTPS 리버스 프록시 & 보안 체크리스트

BYOK 구조에서는 사용자의 Gemini API 키가 `X-Gemini-Api-Key` HTTP 헤더로 전송됩니다. 로컬 `localhost` 외의 네트워크로 노출할 경우 아래 설정을 반드시 적용하세요.

### 4.1 Nginx 리버스 프록시 예시

```nginx
server {
    listen 443 ssl http2;
    server_name kepass.example.org;

    ssl_certificate     /etc/letsencrypt/live/kepass.example.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/kepass.example.org/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # AI 보고서 생성 및 수집 요청 타임아웃 여유 확보
        proxy_read_timeout 120s;
    }
}
```

### 4.2 운영 보안 체크리스트
1. **TLS(HTTPS) 강제**: 평문 HTTP 환경에서는 사용자 BYOK API 키 입력 기능을 외부에 공개하지 마세요.
2. **프론트엔드 `API_BASE` 점검**: 리버스 프록시 뒤에서 동일 도메인으로 서비스할 경우, `frontend/src/App.jsx` 등의 `API_BASE`를 배포 도메인 또는 상대 경로(`""`)에 맞게 조정한 뒤 재빌드하세요.
3. **CORS 오리진 제한**: `backend/main.py`의 `allow_origins=["*"]`를 허용 도메인 목록으로 제한하세요.
4. **접근 제어 / Rate Limit**: `POST /api/collect`, `POST /api/reports/generate` 등 쓰기·AI 호출 경로에 인증 또는 요청 빈도 제한을 구성하세요.
5. **로그 마스킹**: 리버스 프록시 액세스 로그에 `X-Gemini-Api-Key` 헤더 값이 기록되지 않도록 유지하세요.

---

## 5. SQLite 데이터베이스 백업 및 복원

### 온라인 안전 백업 (Python `sqlite3` 백업 API)
```bash
python -c "import sqlite3; src=sqlite3.connect('education_policy.db'); dst=sqlite3.connect('education_policy_backup.db'); src.backup(dst); dst.close(); src.close()"
```

### 초기 샘플 DB 복원
```bash
git checkout -- education_policy.db
```

상세 보안 원칙은 [SECURITY.md](../SECURITY.md)를 참고하세요.
