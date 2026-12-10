# K-EPASS (교육정책 분석평가 지원시스템)

**Korea Educational Policy Analysis & Support System**

[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.100%2B-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Gemini API](https://img.shields.io/badge/Gemini_API-BYOK-4285F4?logo=google&logoColor=white)](https://aistudio.google.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

> **대한민국 교육부**, **전국 16개 시도교육청**, **해외 11개국·국제기구(OECD·UNESCO)** 등 총 **28개 공식 채널**의 교육정책 보도자료를 실시간 수집하고, Gemini 기반 멀티 에이전트로 **번역·분류·4대 정책 펄스 요약·영향도 평가·공문서형 종합 동향 보고서**를 자동 생성하는 교육정책 인텔리전스 대시보드입니다.

---

## 주요 특징 (Key Features)

| 영역 | 핵심 기능 |
| :--- | :--- |
| **28개 채널 통합 수집** | 대한민국 교육부(`moe.go.kr`) 원문·첨부파일(`.hwpx`/`.pdf`) 파싱 + 전국 16개 시도교육청 3계층 수집(직접 HTML · Playwright · RSS 폴백) + 해외 11개국·국제기구 실시간 피드 |
| **멀티 에이전트 AI 분석** | 해외 자료 영한 번역(`TranslationAgent`), 6대 분야·6대 학교급·영향도(`HIGH`/`MEDIUM`/`LOW`)·4대 정책 펄스 구조화 요약(`ClassifierAgent`), 문서별 심층 재분석 |
| **공문서 표준 동향 보고서** | 테마별(전체 종합, AI/디지털 교육, 늘봄학교, 교권/안전 등) 4대 챕터(Ⅰ~Ⅳ) 개조식 정책 동향 종합 보고서 자동 발간(`ReportAgent`) |
| **무중단 다계층 Fallback** | `gemini-3.5-flash-lite` → `gemini-2.5-flash-lite` → `gemini-2.0-flash-lite` → `gemini-1.5-flash` → **규칙 기반 엔진** 순차 폴백으로 API 키 없이도 즉시 동작 |
| **BYOK 보안 아키텍처** | 사용자 Gemini API 키를 브라우저 `localStorage`에만 보관하고 요청 헤더(`X-Gemini-Api-Key`)로만 전달 · 전용 엔진 설정 페이지(`EngineSettingsPage`)에서 지연시간(ms) 실시간 핑 테스트 지원 |
| **PC · 모바일 전용 UI** | 768px 기준 PC 2열 대시보드(`PCView`)와 모바일 5탭 내비게이션(`MobileView`) 완전 분리, 라이트/다크 테마, 스크랩 보관함 |
| **실무 내보내기 & 인쇄** | 정책 목록 CSV(UTF-8 BOM, 엑셀 호환) 다운로드, 보고서 Markdown 복사/저장, A4 인쇄 최적화 레이아웃 |

---

## 빠른 시작 (Quick Start)

이 저장소에는 즉시 실행하여 화면과 기능을 체험할 수 있도록 **초기 샘플 SQLite 데이터베이스(`education_policy.db`, 정책 문서 234건 · 동향 보고서 12건)**가 포함되어 있습니다.

### 방법 1: Windows 원클릭 실행 (권장)

```bat
git clone https://github.com/ll7098ll/k-epass.git
cd k-epass
run_system.bat
```

`run_system.bat`은 다음 과정을 자동으로 수행한 뒤 브라우저에서 `http://localhost:8000`을 엽니다.
1. Python 가상환경(`.venv`) 확인/생성 및 `backend/requirements.txt` 설치
2. 프론트엔드 빌드(`frontend/dist`) 확인 및 최초 1회 자동 빌드
3. FastAPI 단일 포트 서버(`http://localhost:8000`) 실행 (API + SPA 정적 서빙 통합)

### 방법 2: 수동 실행 / 개발 모드 (Windows · macOS · Linux)

#### 1) 백엔드 실행

```bash
python -m venv .venv
# Windows
.venv\Scripts\activate
# macOS / Linux
# source .venv/bin/activate

pip install -r backend/requirements.txt

# (선택) 부산시교육청 등 동적 게시판 직접 수집용 브라우저 설치
# playwright install chromium

cd backend
python -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

#### 2) 프론트엔드 개발 서버 실행

새 터미널에서 아래 명령어를 실행합니다.

```bash
cd frontend
npm install
npm run dev
```

- 개발 모드 프론트엔드: Vite 출력 주소(기본 `http://localhost:5173`)
- 프로덕션 단일 포트 모드: `cd frontend && npm run build` 후 `http://localhost:8000` 접속
- 백엔드 Swagger API 문서: `http://localhost:8000/docs`

### 3) Gemini API 키 설정 (선택 · BYOK)

API 키 없이도 규칙 기반 폴백 엔진으로 모든 화면과 기본 분석을 사용할 수 있습니다. 고품질 AI 요약·번역·보고서 생성을 사용하려면 다음 중 하나를 선택하세요.

1. **웹 UI 설정 (권장)**: 상단 **`분석 엔진 설정`** 메뉴에서 [Google AI Studio](https://aistudio.google.com/apikey)에서 발급한 API 키를 입력하고 **연결 테스트** 후 저장합니다. (브라우저 `localStorage`에만 보관)
2. **환경변수 폴백**: `.env.example`을 `.env`로 복사한 뒤 `GEMINI_API_KEY`를 설정합니다.

---

## 기술 스택 (Tech Stack)

| 계층 | 기술 |
| :--- | :--- |
| **Backend** | Python 3.10+, FastAPI, Uvicorn, SQLAlchemy 2.x, Pydantic v2, SQLite |
| **Scraping** | Requests, BeautifulSoup4, `xml.etree.ElementTree`, Playwright (동적 우회) |
| **AI / LLM** | `google-generativeai` (Gemini Flash Lite 다계층 Fallback + Rule-Based Engine) |
| **Frontend** | React 19, Vite 8, Lucide React, CSS Custom Properties (Light/Dark Theme) |
| **Lint / CI** | Oxlint (`frontend`), Python `compileall`, GitHub Actions |

---

## 프로젝트 구조 (Directory Structure)

```text
k-epass/
├── backend/
│   ├── agents/
│   │   ├── agent_factory.py               # Gemini 모델 팩토리, Fallback 체인, 핑 테스트
│   │   ├── classifier_agent.py            # 6대 분야·학교급·영향도·4대 펄스 요약 분석
│   │   ├── filter_agent.py                # 정책 적합도 필터링
│   │   ├── report_agent.py                # 공문서형 4대 챕터 동향 보고서 생성
│   │   └── translate_agent.py             # 해외 보도자료 영한 번역 및 키워드 추출
│   ├── scrapers/
│   │   ├── base_scraper.py                # 수집기 공통 베이스 클래스
│   │   ├── kr_scraper.py                  # 교육부 공식 수집기 + 16개 시도교육청 레지스트리
│   │   ├── kr_official_regional_scraper.py# 시도교육청 3계층(직접/Playwright/RSS) 수집기
│   │   └── global_scraper.py              # 해외 11개국 및 OECD·UNESCO 수집기
│   ├── database.py                        # SQLAlchemy ORM 모델 및 자동 컬럼 마이그레이션
│   ├── main.py                            # FastAPI REST API 및 SPA 단일 포트 서빙
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── pc/                        # PC 전용 뷰 (PCHeader, PCView)
│   │   │   ├── mobile/                    # 모바일 전용 뷰 (MobileHeader, MobileView)
│   │   │   ├── feed/                      # 정책 카드, 필터, 브리핑, 상세 모달
│   │   │   ├── panels/                    # 사이드바 위젯, 보고서 뷰어/모달, 마크다운 렌더러
│   │   │   ├── settings/                  # EngineSettingsPage, ApiKeyModal (BYOK)
│   │   │   └── layout/                    # 공통 헤더, 모바일 하단 내비게이션
│   │   ├── styles/                        # theme.css, layout.css, components.css
│   │   └── App.jsx
│   └── package.json
├── docs/
│   ├── API.md                             # REST API 명세서
│   ├── USER_GUIDE.md                      # 사용자 매뉴얼 및 FAQ
│   └── SCRAPERS.md                        # 28개 수집 채널 및 확장 가이드
├── ARCHITECTURE.md                        # 시스템 아키텍처 및 데이터 흐름도
├── education_policy.db                    # 초기 샘플 SQLite DB (문서 234건, 보고서 12건)
├── run_system.bat                         # Windows 원클릭 실행 스크립트
├── .env.example                           # 선택적 환경변수 템플릿
├── CONTRIBUTING.md                        # 기여 가이드
├── SECURITY.md                            # 보안 정책 및 BYOK 운영 가이드
├── CHANGELOG.md                           # 변경 이력
└── LICENSE                                # MIT License
```

---

## 문서 안내 (Documentation)

| 문서 | 설명 |
| :--- | :--- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | 시스템 구조도(Mermaid), 수집·분석 시퀀스, 디렉토리 구조, DB 스키마 |
| [docs/API.md](docs/API.md) | FastAPI 전체 엔드포인트 명세, 헤더, 쿼리 파라미터, 요청/응답 예시 |
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | 설치, BYOK API 키 설정, 필터링·재분석·보고서 생성·내보내기 사용법 |
| [docs/SCRAPERS.md](docs/SCRAPERS.md) | 교육부·16개 시도교육청·11개 해외기관 28개 수집 채널 상세 및 수집기 확장 방법 |
| [CONTRIBUTING.md](CONTRIBUTING.md) | 로컬 개발 환경, PR 규칙, 수집기/에이전트 확장 가이드 |
| [SECURITY.md](SECURITY.md) | BYOK API 키 보안 원칙 및 외부 배포 시 보안 체크리스트 |
| [CHANGELOG.md](CHANGELOG.md) | 버전별 주요 변경 이력 |

---

## 라이선스 (License)

이 프로젝트는 [MIT License](LICENSE) 하에 배포됩니다.
