# K-EPASS 기여 가이드 (Contributing Guide)

K-EPASS(교육정책 분석평가 지원시스템)에 관심을 가져주셔서 감사합니다. 버그 제보, 수집기 확장, 키워드 사전·분류 규칙 고도화, 지식 연결망 UI/UX 개선, 문서 보완 등 모든 형태의 기여를 환영합니다.

---

## 1. 개발 환경 구성

### 사전 요구사항
- **Python**: 3.10 이상 (권장: 3.12+)
- **Node.js**: 20.19+ / 22 이상 및 `npm`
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
   - 백엔드 문법 검사 및 테스트:
     `python -m compileall -q backend && python -m unittest discover -s backend/tests -v && pytest backend/tests/test_autosave_and_extended.py -v`
   - 프론트엔드 린트 및 빌드:
     `cd frontend && npm run lint && npm run build`
3. 커밋 메시지는 Conventional Commits 형식(`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`)을 권장합니다.

---

## 3. 주요 확장 포인트

### 새 수집기 추가 (`backend/scrapers/`)
- 확장 데이터군(`research`, `media`, `legislation`, `academic`) 채널은 `backend/scrapers/extended_scrapers.py`의 `EXTENDED_SOURCES_REGISTRY`에 등록합니다.
- 전용 파서가 필요한 경우 `BaseScraper`(`backend/scrapers/base_scraper.py`)를 상속하고 `fetch_latest() -> list[dict]`를 구현합니다.
- 반환 딕셔너리 표준 필드: `title`, `content`, `url`, `published_at`, `lang`, `region`, `department`, `doc_type`, `attachment_url`, `attachment_name`.
- 데이터 진위 원칙에 따라 수집 실패 시 가짜 mock 데이터를 반환하지 말고 `self.fail(...)`(`[]` 반환)을 사용하세요.

### 로컬 분류·키워드·보고서 엔진 개선 (`backend/agents/`)
- **도메인 키워드 확장**: `keyword_engine.py`의 `DOMAIN_LEXICON`, 불용어·보일러플레이트 패턴을 보강하고 `backend/tests/test_keyword_network_and_insights.py`에 회귀 테스트를 추가하세요.
- **분류·보고서 개선**: `classifier_agent.py`(12대 영역·영향도·원문 발췌) 및 `report_agent.py`(6대 챕터 사실 기반 보고서)는 허구 문장을 생성하지 않는 사실 기반 원칙을 유지해 주세요.

---

## 4. 코드 품질 및 보안 주의사항

- `.env` 파일이나 민감정보를 절대 커밋하지 마세요.
- `education_policy.db`는 초기 샘플 DB로만 유지되며, PR에 불필요한 로컬 테스트 DB 변경사항이 포함되지 않도록 주의하세요. (샘플 DB 갱신 시 `PRAGMA wal_checkpoint(TRUNCATE)`로 WAL을 병합한 뒤 커밋합니다.)
- 공식 교육기관 웹사이트 수집 시 과도한 요청을 피하고 적절한 타임아웃(`timeout`)과 요청 페이싱·수집 상한을 유지해 주세요.
