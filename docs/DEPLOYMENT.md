# 🚢 K-EPASS 배포 및 운영 가이드 (Deployment Guide)

본 문서는 **K-EPASS (교육정책 분석평가 지원시스템)**를 로컬 단일 포트 환경, Docker 컨테이너, 그리고 HTTPS + SSE 리버스 프록시(Nginx) 기반 사내·클라우드 서버에 안전하게 배포하는 절차를 안내합니다.

---

## 1. 아키텍처 요약 (단일 포트 서빙)

K-EPASS 백엔드(`backend/main.py`)는 `frontend/dist`가 존재할 때 `/assets` 정적 리소스와 SPA 라우팅(`index.html`)을 FastAPI 포트(`8000`)에서 직접 서빙합니다.

- `/api/*`: FastAPI REST API 및 SSE(`GET /api/stream`) 라우터 처리
- `/assets/*` 및 그 외 경로: React 19 프로덕션 번들(`frontend/dist`) 서빙

별도의 프론트엔드 호스팅 서버나 외부 AI API 키 없이 단일 프로세스 또는 단일 컨테이너로 전체 서비스를 운영할 수 있습니다.

---

## 1.5 GitHub Pages + GitHub Actions 자동 스냅샷 배포 (100% GitHub 무료 호스팅)

별도 백엔드 서버 없이 **GitHub Pages**만으로 공개 대시보드를 운영할 수 있습니다.

- **라이브 URL**: `https://ll7098ll.github.io/k-epass/`
- **상주 자동 수집기**: `.github/workflows/collector.yml` + `.github/scripts/collector_loop.sh`
  - GitHub `schedule`은 혼잡 시 수 시간씩 지연되므로(실측 4~7시간), 한 번 기동된 런이 **약 5.4시간 동안 매 `:00`/`:30`마다 42개 채널을 수집**하고, 종료 직전 자기 자신을 `workflow_dispatch(chain=true)`로 다시 실행하는 **릴레이** 방식으로 24시간 끊김없이 동작합니다.
  - 매시 17분 `schedule`은 **워치독**입니다. 수집기가 살아 있으면 즉시 건너뛰고, 릴레이가 끊겼을 때만 새 루프를 기동합니다. 매 실행마다 워크플로를 `enable` API로 활성 유지해 60일 비활성 자동 중지를 방지합니다.
  - 누적 SQLite DB와 정적 JSON은 **`data` 브랜치**(단일 커밋 강제 푸시)에 영속 저장되며, `actions/cache`는 보조 백업입니다. 사이클마다 `PRAGMA integrity_check`가 실패하면 직전 DB로 자동 롤백합니다.
  - 신규 문서가 있거나 2시간이 지나면 `deploy-pages.yml`을 자동 디스패치합니다.
  - **수동 제어**: Actions → *K-EPASS Auto Collector (30m)* → `Run workflow` (`once` = 지금 1회 수집, `loop` = 상주 수집 재시작). 완전히 멈추려면 해당 워크플로를 `Disable workflow` 하고 실행 중인 런을 `Cancel` 하세요(Cancel 시 릴레이도 중단).
- **배포 워크플로**: `.github/workflows/deploy-pages.yml`
  - `main` 푸시, 수집기의 디스패치, 또는 수동 실행 시 `data` 브랜치의 최신 스냅샷(`public-data/*.json`)으로 프론트엔드를 빌드·배포합니다. (`data` 브랜치가 없으면 캐시/샘플 DB에서 내보내기로 폴백)
  - `python backend/export_static_site.py --collect --refresh-report`가 42개 채널을 수집·분류하고 `frontend/public/data/*.json`(문서·통계 및 상황실 `region_metrics`·키워드 연결망·보고서·이력)을 생성합니다(수집기 내부에서 실행).
  - 프론트엔드는 `VITE_STATIC_MODE=true` + `VITE_BASE_PATH=/k-epass/`로 빌드되며, 오프라인 TopoJSON 지리 자산(`vendor-geo` 청크)이 번들에 포함되어 별도 지도 API 키 없이 통합 상황실 3시점 전략 지도까지 동작합니다. `frontend/src/api/staticApi.js`가 정책 필터·검색·동적 키워드 연결망 재계산·브라우저 내 6대 챕터 보고서 생성까지 정적 스냅샷으로 처리합니다.
- **로컬에서 정적 배포 빌드 테스트**:
  ```bash
  python backend/export_static_site.py
  cd frontend
  VITE_STATIC_MODE=true VITE_BASE_PATH=/k-epass/ npm run build
  ```

---

## 2. 로컬 / 사내 PC 단일 포트 운영

### Windows (원클릭 실행 / 단독 `.exe` 패키징)
- **원클릭 실행**: 저장소 루트에서 `run_system.bat`을 실행하면 `.venv`, 의존성, `frontend/dist` 빌드를 자동 확인한 뒤 `http://localhost:8000`으로 기동됩니다.
- **단독 실행파일(`.exe`) 빌드**: `build_exe.bat`을 실행하면 `frontend/dist`를 내장한 PyInstaller 원파일 실행파일(`release\K-EPASS.exe`)이 생성됩니다. `backend/launcher.py`는 사용 가능한 로컬 포트(`8000`~`8020`)를 자동 탐색해 브라우저를 열며, `education_policy.db`는 `.exe`와 같은 폴더에 저장되어 데이터가 영속화됩니다.

### Linux / macOS (프로덕션 워커)
```bash
# 1. 프론트엔드 빌드
cd frontend && npm install && npm run build && cd ..

# 2. 백엔드 의존성 설치
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt

# 3. 프로덕션 실행 (--reload 제외, 단일 워커 권장)
cd backend
python -m uvicorn main:app --host 0.0.0.0 --port 8000
```

> **중요 (SQLite WAL + APScheduler + SSE 단일 워커 권장):**
> K-EPASS는 인프로세스 `APScheduler` 자동수집, 메모리 기반 `RealtimeEventBus`(SSE), 그리고 SQLite WAL 데이터베이스를 사용합니다. 중복 스케줄 실행과 SSE 이벤트 누락, DB 쓰기 경합을 방지하기 위해 Uvicorn 워커 수는 기본값(`1`)을 유지하세요.

---

## 3. Docker 멀티스테이지 배포

프론트엔드 빌드 단계와 Python FastAPI 런타임 단계를 분리한 `Dockerfile` 예시입니다.

```dockerfile
# Stage 1: Frontend Build
FROM node:22-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package.json ./
RUN npm install --no-audit --no-fund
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

컨테이너 실행 시 SQLite WAL 파일(`-wal`, `-shm`)이 같은 디렉토리에 생성되므로 **디렉토리 단위 볼륨 마운트**를 권장합니다.

```bash
docker build -t k-epass:latest .
docker run -d --name k-epass \
  -p 8000:8000 \
  -v $(pwd)/education_policy.db:/app/education_policy.db \
  k-epass:latest
```

---

## 4. 외부 공개 시 Nginx HTTPS + SSE 리버스 프록시 & 보안 체크리스트

로컬 `localhost` 외의 네트워크로 노출할 경우 아래 Nginx 설정(특히 `/api/stream` SSE 버퍼링 비활성화)과 보안 체크리스트를 적용하세요.

### 4.1 Nginx 리버스 프록시 예시

```nginx
server {
    listen 443 ssl http2;
    server_name kepass.example.org;

    ssl_certificate     /etc/letsencrypt/live/kepass.example.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/kepass.example.org/privkey.pem;

    # SSE 실시간 오토세이브 스트림 전용 설정
    location = /api/stream {
        proxy_pass http://127.0.0.1:8000;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        proxy_buffering off;
        proxy_cache off;
        chunked_transfer_encoding off;
        proxy_read_timeout 3600s;
    }

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
```

### 4.2 운영 보안 체크리스트
1. **TLS(HTTPS) 적용**: 사내망/외부망 서비스 시 HTTPS 리버스 프록시 뒤에서 운영하세요.
2. **CORS 오리진 조정**: `backend/main.py`의 `LOCAL_CORS_ORIGINS`에 실제 배포 도메인을 추가하세요.
3. **쓰기·관리 엔드포인트 보호**: `POST /api/collect`, `POST /api/autosave/config`, `POST /api/keywords/reindex`, `POST /api/reports/generate` 경로에 인증 미들웨어 또는 속도 제한(Rate Limiting)을 구성하세요.
4. **프론트엔드 상대 경로**: `frontend/src/api/client.js`는 기본 상대 경로(`""`)를 사용하므로 동일 도메인 리버스 프록시 환경에서 추가 수정 없이 동작합니다.

---

## 5. SQLite WAL 데이터베이스 백업 및 복원

SQLite WAL 모드에서는 단순 파일 복사 대신 Python `sqlite3` 온라인 백업 API 또는 체크포인트를 사용해야 데이터 손실을 방지할 수 있습니다.

### 온라인 안전 백업 (서버 실행 중에도 안전)
```bash
python -c "import sqlite3; src=sqlite3.connect('education_policy.db'); dst=sqlite3.connect('education_policy_backup.db'); src.backup(dst); dst.close(); src.close()"
```

### WAL 체크포인트 (배포·커밋 전 단일 파일 통합)
```bash
python -c "import sqlite3; c=sqlite3.connect('education_policy.db'); print(c.execute('PRAGMA wal_checkpoint(TRUNCATE);').fetchall()); c.close()"
```

### 초기 샘플 DB 복원
```bash
git checkout -- education_policy.db
```

상세 보안 원칙은 [SECURITY.md](../SECURITY.md)를 참고하세요.
