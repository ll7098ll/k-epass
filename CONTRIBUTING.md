# K-EPASS 기여 가이드 (Contributing Guide)

K-EPASS(교육정책 분석평가 지원시스템)에 관심을 가져주셔서 감사합니다. 버그 제보, 수집기 개선, 프롬프트 고도화, UI/UX 개선, 문서 보완 등 모든 형태의 기여를 환영합니다.

---

## 1. 개발 환경 구성

### 사전 요구사항
- **Python**: 3.10 이상 (권장: 3.12+)
- **Node.js**: 20 이상 및 `npm`
- *(선택)* **Playwright Chromium**: 부산시교육청 등 동적/보안 게시판 직접 수집 시 필요 (`playwright install chromium`)

### 로컬 개발 서버 실행

```bash
# 1. 저장소 클론
git clone https://github.com/ll7098ll/k-epass.git
cd k-epass

# 2. Python 가상환경 생성 및 백엔드 의존성 설치
python -m venv .venv
# Windows
.venv\Scripts\activate
# macOS / Linux
# source .venv/bin/activate
pip install -r backend/requirements.txt

# 3. 백엔드 실행 (포트 8000)
cd backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload

# 4. 새 터미널에서 프론트엔드 개발 서버 실행 (Vite HMR)
cd frontend
npm install
npm run dev
```

---

## 2. 브랜치 및 PR 규칙

1. `main` 브랜치에서 목적별 작업 브랜치를 분기합니다.
   - 기능 추가: `feat/<기능명>` (예: `feat/daejeon-direct-scraper`)
   - 버그 수정: `fix/<이슈명>` (예: `fix/moe-attachment-parser`)
   - 문서 개선: `docs/<주제>`
2. 변경 사항을 검증한 뒤 PR을 작성합니다.
   - 백엔드 문법 검사: `python -m compileall backend`
   - 프론트엔드 린트 및 빌드: `cd frontend && npm run lint && npm run build`
3. 커밋 메시지는 Conventional Commits 형식(`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`)을 권장합니다.

---

## 3. 주요 확장 포인트

### 새 수집기 추가 (`backend/scrapers/`)
- `BaseScraper`(`backend/scrapers/base_scraper.py`)를 상속하고 `fetch_latest() -> list[dict]`를 구현합니다.
- 반환 딕셔너리 표준 필드: `title`, `content`, `url`, `published_at`, `lang`, `region`, `department`, `attachment_url`, `attachment_name`.
- 기관 사이트 점검이나 HTML 구조 변경 시에도 파이프라인이 중단되지 않도록 예외 처리 및 안전한 폴백(Fallback)을 반드시 포함합니다.

### AI 분석 에이전트 개선 (`backend/agents/`)
- 모든 LLM 호출은 `agents/agent_factory.py`의 `get_generative_model(api_key, model_name)`을 경유해 다계층 모델 Fallback 체인을 유지합니다.
- API 키 미설정 또는 할당량 초과 시 동작하는 규칙 기반(Rule-Based) 폴백 함수도 함께 일관성 있게 유지해 주세요.

---

## 4. 코드 품질 및 보안 주의사항

- `.env` 파일이나 개인 Gemini API 키를 절대 커밋하지 마세요.
- `education_policy.db`는 초기 샘플 DB로만 유지되며, PR에 불필요한 로컬 테스트 DB 변경사항이 포함되지 않도록 주의하세요.
- 공식 교육기관 웹사이트 수집 시 과도한 요청을 피하고 적절한 타임아웃(`timeout`)과 수집 상한을 유지해 주세요.
