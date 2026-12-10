# 🛠️ K-EPASS 개발 안내서 (Development Guide)

본 문서는 **K-EPASS (교육정책 분석평가 지원시스템)**의 로컬 개발 환경 구축, 테스트 및 검증 명령어, 코드베이스 구조, 그리고 수집기·AI 에이전트·UI 확장 방법을 안내합니다.

---

## 1. 사전 요구사항

| 도구 | 권장 버전 | 용도 |
| :--- | :--- | :--- |
| **Python** | 3.10 이상 (3.12+ 권장) | FastAPI 백엔드, SQLAlchemy, 수집기·에이전트 |
| **Node.js / npm** | Node 20 이상 (22+ 권장) | React 19 + Vite 8 프론트엔드 빌드 및 Oxlint |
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

- 서버 기동 시 `database.py`의 `init_db()`가 루트 `education_policy.db`를 초기화하고 누락 컬럼을 자동 마이그레이션(`ALTER TABLE`)합니다.
- Swagger UI(`http://localhost:8000/docs`)에서 모든 엔드포인트를 대화형으로 호출할 수 있습니다.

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
# 1. 백엔드 Python 문법 검사 및 단위 테스트
python -m compileall -q backend
python -m unittest discover -s backend/tests -v

# 2. 프론트엔드 정적 분석 (Oxlint) 및 프로덕션 빌드
cd frontend
npm run lint
npm run build
```

### 3.1 외부 크롤링 없이 파이프라인 빠르게 테스트하기 (Mock 모드)

실제 28개 외부 기관에 HTTP 요청을 보내지 않고 수집 → 번역 → 분류 → SQLite 적재 파이프라인을 검증하려면 `mock=true` 쿼리를 사용합니다.

```bash
curl -X POST "http://localhost:8000/api/collect?mock=true"
```

### 3.2 API 키 없이 규칙 기반 폴백 동작 확인하기
- `X-Gemini-Api-Key` 헤더와 `.env`의 `GEMINI_API_KEY`를 모두 비운 상태에서 `/api/documents/{doc_id}/re-analyze` 또는 `/api/reports/generate`를 호출하면 `ClassifierAgent._rule_based_analyze()`(원문 발췌 + `analysis_source: "rule"`)와 `ReportAgent._factual_digest_report()`(사실 기반 집계 + `report_source: "rule"`)가 즉시 응답하는지 확인할 수 있습니다.

---

## 4. 코드베이스 핵심 규약

### 4.1 백엔드 (`backend/`)
- **LLM 생성 일원화 및 스레드 안전성**: 모든 에이전트는 `agents/agent_factory.py`의 `generate_content_with_fallback()`을 호출해 요청별 독립 `google.genai.Client`로 5단계 Fallback 체인(`gemini-3.5-flash-lite` → `2.5-flash-lite` → `2.0-flash-lite` → `2.5-flash` → `1.5-flash`)을 실행합니다.
- **데이터 진위 원칙**: 스크레이퍼는 수집 실패 시 절대 mock 데이터를 반환하지 않고 `[]`를 반환합니다. mock 데이터는 `mock_mode=True`일 때만 `is_sample=True`와 함께 반환됩니다.
- **병렬 수집 + 트랜잭션 격리**: `main.py`의 `run_collection_pipeline()`은 `ThreadPoolExecutor`로 28개 소스를 병렬 수집한 뒤, 독립 DB 세션에서 문서 단위로 `db.commit()` / `db.rollback()`을 수행합니다.
- **중복 방지 키**: `PolicyDocument.url`은 `UNIQUE` 제약이 걸려 있으며 적재 전 선조회로 중복 수집을 차단합니다.

### 4.2 프론트엔드 (`frontend/src/`)
- **KRDS 디자인 토큰**: 색상은 하드코딩 대신 `src/styles/theme.css`의 `--save-*` CSS 변수를 사용해 라이트·다크 모드 및 A4 인쇄 스타일 일관성을 유지합니다.
- **PC/모바일 분리 원칙**: `App.jsx`가 `window.innerWidth < 768` 기준으로 `PCView`와 `MobileView`를 분기하므로, 신규 위젯 추가 시 두 뷰의 대응 탭/패널을 함께 반영합니다.
- **BYOK 헤더 헬퍼**: 모든 AI 연관 `fetch` 요청에는 `App.jsx`의 `getAiHeaders()`를 사용해 `X-Gemini-Api-Key`와 `X-Gemini-Model`을 일관되게 주입합니다.

---

## 5. 확장 가이드

- **신규 수집 채널 추가**: [docs/SCRAPERS.md](./SCRAPERS.md)의 표준 반환 스키마와 3계층 폴백 규약을 참고하세요.
- **신규 분석 필드 추가**: `backend/database.py`의 `PolicyDocument` 모델과 `init_db()` 내 `new_columns` 딕셔너리에 동시 등록하면 기존 SQLite 사용자도 파일 삭제 없이 자동 마이그레이션됩니다.
- **PR 제출 전 확인**: [CONTRIBUTING.md](../CONTRIBUTING.md) 및 [.github/PULL_REQUEST_TEMPLATE.md](../.github/PULL_REQUEST_TEMPLATE.md) 체크리스트를 확인하세요.
