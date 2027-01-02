# 🛠️ K-EPASS 개발 안내서 (Development Guide)

본 문서는 **K-EPASS (교육정책 분석평가 지원시스템)**의 로컬 개발 환경 구축, 테스트 및 검증 명령어, 코드베이스 규약, 그리고 수집기·키워드 마이닝 엔진·UI 확장 방법을 안내합니다.

---

## 1. 사전 요구사항

| 도구 | 권장 버전 | 용도 |
| :--- | :--- | :--- |
| **Python** | 3.10 이상 (3.12+ 권장) | FastAPI 백엔드, SQLAlchemy, APScheduler, 수집기·키워드 엔진 |
| **Node.js / npm** | Node 20.19+ / 22+ 권장 | React 19 + Vite 8 + Tailwind CSS v4 빌드 및 Oxlint |
| **Playwright Chromium** | 선택 (`playwright install chromium`) | 부산시교육청 등 동적/보안 게시판 Tier 2 직접 수집 |

---

## 2. 로컬 개발 환경 실행

### 2.1 백엔드 개발 서버 (포트 8000)

```bash
python -m venv .venv
# Windows PowerShell
.venv\Scripts\Activate.ps1
# macOS / Linux
# source .venv/bin/activate

pip install -r backend/requirements.txt

cd backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

- 서버 기동 시 `database.py`의 `init_db()`가 루트 `education_policy.db`에 SQLite WAL 모드를 적용하고 10개 핵심 테이블·FTS5(`policy_documents_fts`) 전문 검색 가상 테이블과 누락 컬럼·인덱스를 자동 마이그레이션합니다.
- `APScheduler` 자동수집을 개발/테스트 중 일시 비활성화하려면 환경변수 `KEPASS_DISABLE_SCHEDULER=1`을 설정합니다.
- Swagger UI(`http://localhost:8000/docs`)에서 모든 REST 엔드포인트를 대화형으로 호출할 수 있습니다.

### 2.2 프론트엔드 개발 서버 (Vite HMR)

새 터미널에서 실행합니다.

```bash
cd frontend
npm install
npm run dev
```

- 프론트엔드 API 클라이언트는 `src/api/client.js`의 상대 경로(`''`)를 기본으로 사용하며, 개발 모드에서는 `vite.config.js`의 `/api` 프록시가 `http://127.0.0.1:8000`으로 자동 전달합니다.
- 단일 포트 프로덕션 동작을 확인하려면 `npm run build` 실행 후 `http://localhost:8000`에 접속합니다.

---

## 3. 검증 및 테스트 명령어 (CI 동일)

코드 수정 후 커밋·PR 전에 아래 명령어를 모두 통과하는지 확인하세요.

```bash
# 1. 백엔드 Python 문법 검사 및 전체 테스트 (unittest 54건 + pytest 10건)
python -m compileall -q backend
python -m unittest discover -s backend/tests -v
pytest backend/tests/test_autosave_and_extended.py -v

# 2. 프론트엔드 정적 분석 (Oxlint) 및 프로덕션 빌드 (Vite 8)
cd frontend
npm run lint
npm run build
```

### 3.1 외부 크롤링 없이 파이프라인 빠르게 테스트하기 (Mock 모드)

실제 42개 외부 채널에 HTTP 요청을 보내지 않고 수집 → 태그/분류 → SQLite WAL 적재 → SSE 브로드캐스트 파이프라인을 검증하려면 `mock=true` 쿼리를 사용합니다.

```bash
curl -X POST "http://localhost:8000/api/collect?mock=true"
```

### 3.2 키워드·분류 일괄 재색인 및 인사이트 확인
```bash
# 전체 문서 12대 영역·키워드 재색인
curl -X POST "http://localhost:8000/api/keywords/reindex"

# 워드클라우드·동시출현 연결망·하이브리드 문서 노드 조회
curl "http://localhost:8000/api/analytics/insights?top_n=60&min_edge=2&include_docs=true"
```

### 3.3 GitHub Pages 정적 스냅샷 로컬 검증
```bash
# 1. 현재 DB 기준 정적 JSON 스냅샷 생성 (frontend/public/data/*.json, region_metrics 포함)
python backend/export_static_site.py

# 2. 정적 모드 프로덕션 빌드 검증
cd frontend
VITE_STATIC_MODE=true VITE_BASE_PATH=/k-epass/ npm run build
```

---

## 4. 코드베이스 핵심 규약

### 4.1 백엔드 (`backend/`)
- **Zero API Key 로컬 분석**: 외부 LLM API에 의존하지 않고 순수 Python 규칙·텍스트 마이닝(`classifier_agent.py`, `keyword_engine.py`, `report_agent.py`, `translate_agent.py`)으로 100% 사실 기반 분석을 수행합니다.
- **데이터 진위 원칙**: 스크레이퍼는 수집 실패 시 절대 mock 데이터를 반환하지 않고 `[]`를 반환합니다. mock 데이터는 `mock_mode=True`일 때만 `is_sample=True`와 함께 반환됩니다.
- **2단계 병렬 수집 + SQLite WAL**: `run_collection_pipeline()`은 `ThreadPoolExecutor(max_workers=6)`로 42개 채널 I/O를 병렬 처리하며 매 채널 완료마다 `collection_progress`(`doc_type`, `status`, `latency_ms`, `fetched_count`)를 송출합니다. 이후 순차 루프에서 `normalize_url()` 정규화·이중 중복 체크·문서 단위 커밋을 수행하며 `RealtimeEventBus.publish()`로 SSE 이벤트를 브로드캐스트합니다.
- **자동 마이그레이션**: `PolicyDocument`나 `PolicyReport`에 컬럼을 추가할 때는 `database.py`의 `init_db()` 마이그레이션 딕셔너리에도 함께 등록해 기존 DB 파일과 하위 호환을 유지합니다.

### 4.2 프론트엔드 (`frontend/src/`)
- **듀얼 테마 디자인 시스템**: **Tailwind CSS v4 (`@tailwindcss/vite`)** + **Base UI (`@base-ui/react`)** + **CVA** + `src/styles/tokens.css`(OKLCH/OKLAB · `DAYLIGHT LAB` 라이트 기본 ↔ `OBSIDIAN OPS` 다크) + `src/styles/hud.css`를 사용합니다. `color-mix()`는 Chromium 저채도 색편향을 피하기 위해 항상 `in oklab` 색공간을 사용하며, `print.css`에서 `.command-bar`, `.intel-ticker`, `.ops-dock` 등 HUD 요소를 자동 격리합니다.
- **4대 작전 모듈 & 지연 로딩**: `App.jsx`는 `ops`(기본) / `feed` / `trends` / `reports` 4대 작전 모듈, `EventSource('/api/stream')` 실시간 텔레메트리, 원핸드 단축키(`1`–`4`, `M`, `T`, `[`, `]`, `F`, `Esc`)를 관리합니다. `OpsCenterView`, `InsightsView`, `ReportsView`, `CollectModal`, `CommandPalette`는 `React.lazy()`로, 지리 라이브러리는 `vite.config.js`의 `vendor-geo` 청크로 분리합니다.
- **60fps 오프라인 전략 지도 (`components/ops/` & `data/geo/`)**: `d3-geo` + `topojson-client` + `world-atlas` + 로컬 `kr-provinces-topo.json`(대구+군위 통합 · 광주·전남 통합 위상 병합 폴리곤)을 명령형 Canvas 2D 렌더러(`mapRenderer.js`)로 렌더링하여 3시점(`korea` 기본 / `world` / `globe`)을 외부 API 키 없이 60fps로 제공합니다.
- **60fps Canvas 지식 연결망 분리**: `components/analytics/graph/`의 `ForceGraphSimulation`, `GraphCamera`, `GraphCanvasRenderer`는 React state와 분리된 명령형 엔진으로 유지해 드래그·줌·타임랩스 시 프레임 드롭을 방지합니다.

---

## 5. 확장 가이드

- **신규 수집 채널 추가**: [docs/SCRAPERS.md](./SCRAPERS.md)의 5대 데이터군 규약 및 `EXTENDED_SOURCES_REGISTRY` 스키마를 참고하세요. 상황실 지도 좌표·42CH LED 매핑을 연동하려면 `frontend/src/data/geo/geoRegistry.js`에도 채널을 함께 등록합니다.
- **도메인 키워드/카테고리 확장**: `backend/agents/keyword_engine.py`의 `DOMAIN_LEXICON` 및 `backend/agents/classifier_agent.py`의 `CATEGORIES`를 수정한 뒤 `POST /api/keywords/reindex`로 기존 문서에 반영할 수 있습니다.
- **PR 제출 전 확인**: [CONTRIBUTING.md](../CONTRIBUTING.md) 및 [.github/PULL_REQUEST_TEMPLATE.md](../.github/PULL_REQUEST_TEMPLATE.md) 체크리스트를 확인하세요.
