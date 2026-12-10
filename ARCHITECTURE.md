# 🏛️ K-EPASS (교육정책 분석평가 지원시스템) 시스템 아키텍처

K-EPASS는 **대한민국 교육부**, **전국 16개 시도교육청(광주·전남 통합 포함)**, 및 **주요 해외 교육기관(11개국·OECD·UNESCO)** 등 총 **28개 채널**의 교육정책 보도자료를 수집하고, Gemini 기반 멀티 에이전트 엔진을 통해 정책 요약·분류·영향도 평가·번역·공문서형 동향 보고서를 생성하는 교육정책 분석평가 지원시스템입니다.

<div align="center">

![K-EPASS Architecture & Workflow](./docs/assets/architecture.svg)

</div>

---

## 1. 시스템 구조도

```mermaid
flowchart TB
    subgraph ExternalSources ["외부 데이터 수집 채널 (총 28개)"]
        direction TB
        MOE["대한민국 교육부 (moe.go.kr)\n보도자료 원문 + HWPX/PDF 첨부"]
        LocalOffices["전국 16개 시도교육청\nTier 1 직접 파싱 / Tier 2 Playwright / Tier 3 RSS"]
        GlobalGov["해외 11개국 및 국제기구\n(미국, 영국 Atom, OECD, UNESCO 등)"]
    end

    subgraph BackendSystem ["Backend (FastAPI / Python)"]
        direction TB
        MainAPI["FastAPI 서버 (main.py)\nREST API + Single-Port SPA 서빙 (Port 8000)"]

        subgraph ScraperEngine ["수집 엔진 (scrapers/)"]
            KrScraper["kr_scraper.py\n교육부 수집 + 16개 시도교육청 레지스트리"]
            KrRegional["kr_official_regional_scraper.py\n3계층 시도교육청 공식 수집기"]
            GlobalScraper["global_scraper.py\n해외 11개국·국제기구 Atom/RSS 수집기"]
        end

        subgraph AnalysisAgents ["멀티 에이전트 분석 모듈 (agents/)"]
            AgentFactory["agent_factory.py\n모델 선택 · 다계층 Fallback · 핑 테스트"]
            FilterAgent["FilterAgent\n정책 적합도 필터링"]
            TranslateAgent["TranslationAgent\n영한 번역 및 키워드 추출"]
            ClassifierAgent["ClassifierAgent\n6대 분야·학교급·영향도·4대 펄스 요약"]
            ReportAgent["ReportAgent\n공문서형 4대 챕터 동향 보고서 작성"]
        end

        subgraph Storage ["데이터베이스 (SQLite)"]
            DB[("education_policy.db\nSQLAlchemy ORM + 자동 컬럼 마이그레이션")]
        end
    end

    subgraph LLMService ["Gemini API (BYOK / 환경변수 폴백)"]
        GeminiChain["gemini-3.5-flash-lite (기본)\n→ 2.5-flash-lite → 2.0-flash-lite → 1.5-flash\n→ Rule-Based Fallback"]
    end

    subgraph FrontendSystem ["Frontend (React 19 / Vite 8)"]
        direction TB
        AppShell["App.jsx (전역 상태 · BYOK 헤더 · 기기 분기)"]

        subgraph ResponsiveViews ["기기별 전용 뷰 (768px 기준)"]
            PC["PC 뷰 (PCView)\n- 2열 그리드 (68:32)\n- 사이드바 위젯 · 보고서 모달"]
            Mobile["모바일 뷰 (MobileView)\n- 5탭 하단 내비게이션\n- 바텀시트 필터"]
            Settings["분석 엔진 설정\n- EngineSettingsPage (4탭)\n- ApiKeyModal (빠른 설정)"]
        end

        subgraph LocalState ["브라우저 로컬 저장소"]
            LocalStorage[("localStorage\n- Gemini API 키/모델\n- 스크랩 보관함 · 테마 · 분석 파라미터")]
        end
    end

    ExternalSources -->|HTTP / Atom / RSS / Playwright| ScraperEngine
    ScraperEngine --> MainAPI
    MainAPI --> AnalysisAgents
    AnalysisAgents --> AgentFactory
    AgentFactory <--> LLMService
    MainAPI --> Storage
    FrontendSystem <-->|REST API + X-Gemini-Api-Key| MainAPI
    AppShell --> PC
    AppShell --> Mobile
    AppShell --> Settings
    AppShell <--> LocalState
```

---

## 2. 데이터 처리 흐름

사용자가 **"데이터 동기화"**를 실행하면 백엔드 백그라운드 파이프라인이 다음 순서로 처리합니다.

```mermaid
sequenceDiagram
    autonumber
    actor User as 사용자
    participant Front as Frontend (React)
    participant API as FastAPI 서버
    participant Scrapers as 28개 수집 엔진
    participant Agents as 분석 에이전트 + AgentFactory
    participant DB as SQLite DB

    User->>Front: [데이터 동기화] 실행
    Front->>API: POST /api/collect (Header: X-Gemini-Api-Key, X-Gemini-Model)
    API-->>Front: 즉시 응답 (백그라운드 수집 시작)

    API->>Scrapers: 교육부 + 16개 시도교육청 + 해외 11개 기관 순차 수집
    Scrapers-->>API: 정규화된 원시 문서 목록 반환

    loop 문서별 처리 (트랜잭션 단위)
        API->>DB: URL 기준 중복 검사
        alt 신규 문서
            alt 해외 문서 (lang != 'ko')
                API->>Agents: TranslationAgent (영한 번역 및 키워드 5개 추출)
                Agents-->>API: 번역 결과 반환
            end
            API->>Agents: ClassifierAgent (분류·학교급·영향도·타깃·4대 펄스 요약)
            Agents-->>API: 구조화 분석 결과 반환
            API->>DB: PolicyDocument 커밋 저장 (오류 시 rollback 후 다음 문서 진행)
        end
    end

    Front->>API: GET /api/documents & GET /api/stats (갱신 조회)
    API-->>Front: 최신 문서 및 집계 지표 전달
    Front-->>User: 대시보드 화면 갱신
```

---

## 3. 디렉토리 구조

```text
k-epass/
├── backend/                               # 백엔드 서버 (FastAPI)
│   ├── agents/                            # 멀티 에이전트 분석 모듈
│   │   ├── agent_factory.py               # Gemini 초기화, 다계층 Fallback, 핑 테스트
│   │   ├── classifier_agent.py            # 6대 분야·학교급·영향도·타깃·4대 펄스 요약
│   │   ├── filter_agent.py                # 교육정책 적합성 판별
│   │   ├── report_agent.py                # 공문서형 4대 챕터 동향 보고서 작성
│   │   └── translate_agent.py             # 해외 문서 영한 번역 및 키워드 추출
│   ├── scrapers/                          # 28개 채널 수집 엔진
│   │   ├── base_scraper.py                # 수집기 공통 베이스 및 Mock 데이터 제공
│   │   ├── kr_scraper.py                  # 교육부 공식 수집기 + 16개 시도교육청 레지스트리
│   │   ├── kr_official_regional_scraper.py# 시도교육청 3계층(직접/Playwright/RSS) 수집기
│   │   └── global_scraper.py              # 해외 11개국 및 OECD·UNESCO 수집기
│   ├── database.py                        # SQLAlchemy ORM 모델 및 자동 컬럼 마이그레이션
│   ├── main.py                            # FastAPI 엔드포인트 및 SPA 단일 포트 서빙
│   └── requirements.txt                   # 백엔드 Python 의존성
│
├── frontend/                              # 프론트엔드 SPA (React 19 + Vite 8)
│   ├── src/
│   │   ├── components/
│   │   │   ├── pc/                        # PC 전용 뷰 (2열 대시보드)
│   │   │   │   ├── PCHeader.jsx           # 상단 헤더 및 주요 기능 버튼
│   │   │   │   └── PCView.jsx             # 메인 피드(68%) + 사이드바(32%)
│   │   │   ├── mobile/                    # 모바일 전용 뷰
│   │   │   │   ├── MobileHeader.jsx       # 모바일 헤더
│   │   │   │   └── MobileView.jsx         # 5탭 화면 (피드·브리핑·보고서·현황·보관함)
│   │   │   ├── feed/                      # 피드 및 정책 상세 컴포넌트
│   │   │   │   ├── PolicyCard.jsx         # 개별 정책 카드 (영향도·타깃·요약·재분석)
│   │   │   │   ├── FilterToolbar.jsx      # 다차원 필터 도구 모음
│   │   │   │   ├── TodayKeyBriefing.jsx   # 주요 정책 브리핑 카드
│   │   │   │   ├── PolicyDetailModal.jsx  # 정책 원문/번역/첨부파일/인쇄 상세 모달
│   │   │   │   └── MobileFilterSheet.jsx  # 모바일 바텀시트 필터
│   │   │   ├── panels/                    # 분석 위젯 및 보고서 패널
│   │   │   │   ├── SidebarWidgets.jsx     # PC 사이드바 위젯 컨테이너
│   │   │   │   ├── AIReportModal.jsx      # 보고서 전문 열람·복사·다운로드·인쇄 모달
│   │   │   │   ├── AIReportViewer.jsx     # 보고서 뷰어 컴포넌트
│   │   │   │   ├── MarkdownViewer.jsx     # 표·개조식 마크다운 렌더러
│   │   │   │   ├── RegionalPulsePanel.jsx # 기관·지역별 수집 현황
│   │   │   │   ├── TrendingKeywordsPanel.jsx # 주요 현안 키워드
│   │   │   │   └── ScrapBookmarksPanel.jsx   # 스크랩 보관함 관리
│   │   │   ├── settings/                  # 분석 엔진(BYOK) 설정 UI
│   │   │   │   ├── EngineSettingsPage.jsx # 4탭 전용 설정 페이지 (인증·모델·파라미터·채널)
│   │   │   │   └── ApiKeyModal.jsx        # 빠른 API 키 설정 모달
│   │   │   └── layout/
│   │   │       ├── BottomMobileNav.jsx    # 모바일 하단 5탭 내비게이션
│   │   │       └── TopHeader.jsx          # 공통 헤더 유틸
│   │   ├── styles/                        # 디자인 토큰 및 스타일시트
│   │   │   ├── theme.css                  # 라이트·다크 모드 CSS 변수
│   │   │   ├── layout.css                 # 반응형 그리드 및 레이아웃
│   │   │   └── components.css             # 컴포넌트 스타일 및 A4 인쇄 스타일
│   │   ├── App.jsx                        # 최상위 상태 관리 및 API 통신
│   │   └── main.jsx
│   └── package.json
│
├── docs/                                  # 상세 기술 및 사용자 문서
│   ├── API.md                             # REST API 명세서
│   ├── USER_GUIDE.md                      # 사용자 가이드 및 FAQ
│   └── SCRAPERS.md                        # 28개 수집 채널 및 확장 가이드
├── run_system.bat                         # Windows 원클릭 실행 스크립트
└── education_policy.db                    # SQLite 데이터베이스 (초기 샘플 데이터 포함)
```

---

## 4. 프론트엔드 주요 아키텍처

### 4.1 기기별 전용 뷰 분리
- 화면 너비 `768px` 기준으로 PC 전용 뷰(`PCView`)와 모바일 전용 뷰(`MobileView`)를 분기 렌더링합니다.
- **PC**: 2열 그리드(메인 피드 68% : 사이드바 32%)로 정책 피드와 분석 보고서·키워드·기관 현황·보관함을 동시 조회합니다.
- **모바일**: 하단 5탭 내비게이션(전체 정책 / 주요 브리핑 / 동향 보고서 / 기관별 현황 / 보관함)과 바텀시트 필터(`MobileFilterSheet`)를 제공합니다.

### 4.2 다차원 필터링 및 정렬
- **분야 (6종)**: `초중등교육`, `고등교육`, `AI/디지털 교육`, `교육 복지/늘봄`, `교권/안전`, `글로벌 교육동향`
- **학교급 (6종)**: `유아/보육`, `초등`, `중고등`, `대학/고등교육`, `평생/직업`, `전체`
- **지역/출처**: `교육부(전국/중앙)`, 전국 16개 시도교육청, `해외`(11개국·국제기구)
- **기간**: 최근 7일 / 30일 / 90일 / 1년
- **정렬**: 최신순(`latest`), 중요도순(`importance` — `HIGH` → `MEDIUM` → `LOW`), 오래된순(`oldest`)
- **통합 검색**: 원제목, 번역제목, 원문, 키워드, 발행처 교차 부분일치 검색

### 4.3 분석 엔진 설정 (BYOK) 및 로컬 상태
- `EngineSettingsPage`(4탭: API 인증 / 모델 선택 / 분석 파라미터 / 수집 채널 현황)와 빠른 설정 모달(`ApiKeyModal`)을 제공합니다.
- 사용자 Gemini API 키(`eduradar_gemini_api_key`)와 선택 모델(`eduradar_gemini_model`)은 브라우저 `localStorage`에만 보관되며, 백엔드 호출 시 `X-Gemini-Api-Key` / `X-Gemini-Model` 헤더로 전송됩니다.
- 스크랩 보관함(`eduradar_bookmarks`) 및 테마(`eduradar_theme`: `light` / `dark`) 역시 `localStorage`에 영속화됩니다.

### 4.4 내보내기 및 인쇄
- 필터링된 정책 목록 CSV 다운로드 (UTF-8 BOM 적용으로 Microsoft Excel 한글 깨짐 방지)
- 동향 보고서 마크다운(`.md`) 다운로드 및 클립보드 복사
- 보고서 및 정책 상세 모달 A4 인쇄 최적화(`@media print`)

---

## 5. 백엔드 수집 및 분석 모듈

### 5.1 28개 채널 수집 엔진
- **`KrMinistryOfficialScraper`**: 교육부(`moe.go.kr`) 공식 보도자료 게시판 HTML을 직접 파싱하여 제목·등록일·담당부서·본문·첨부파일(`.hwpx`/`.pdf`) 링크를 추출합니다.
- **`KrOfficialRegionalScraper`**: 전국 16개 시도교육청(광주·전남 통합 포함)을 대상으로 3계층 수집을 수행합니다.
  - **Tier 1 (직접 HTML 파싱)**: 경기, 서울, 인천, 울산, 전북, 제주, 경북 (7개 교육청)
  - **Tier 2 (Playwright 헤드리스 브라우저)**: 부산 (`pen.go.kr`)
  - **Tier 3 (공식 보도자료 RSS 피드 폴백)**: 대구, 대전, 세종, 강원, 충북, 충남, 광주·전남, 경남 (8개 교육청) 및 Tier 1/2 장애 시 자동 대체
- **`GlobalGovScraper`**: 영국 교육부(DfE) 공식 Atom 피드 및 미국 ED, OECD, UNESCO, 호주, 싱가포르, 일본, 캐나다, 핀란드, 독일, 에스토니아 등 11개 해외 기관 피드를 수집합니다.

### 5.2 멀티 에이전트 분석 모듈 (`backend/agents/`)
- **`agent_factory.py` (다계층 모델 Fallback 체인)**:
  `사용자 지정/기본 모델 (gemini-3.5-flash-lite)` → `gemini-2.5-flash-lite` → `gemini-2.0-flash-lite` → `gemini-1.5-flash` → **규칙 기반(Rule-Based) 폴백 엔진**
  API 키가 없거나 특정 모델이 할당량·오류로 실패해도 서비스가 중단되지 않습니다.
- **`TranslationAgent`**: 해외 보도자료 제목·본문을 정책 실무 한국어로 번역하고 핵심 키워드 5개를 추출합니다.
- **`ClassifierAgent`**:
  - 6대 분야 및 6대 학교급 자동 분류
  - 4대 정책 펄스 구조화 요약: `1. [추진 배경]` / `2. [주요 내용 및 지원]` / `3. [시행 일정]` / `4. [기대 효과]`
  - 정책 영향도(`HIGH` / `MEDIUM` / `LOW`) 및 핵심 수혜 타깃(`target_audience`) 도출
  - 개별 문서에 대한 즉시 심층 재분석(`POST /api/documents/{doc_id}/re-analyze`) 지원
- **`ReportAgent`**: 테마별 최근 정책 문서 최대 20~25건을 종합하여 정부 공문서 개조식 표준(Ⅰ~Ⅳ, ■, ○, -, ※) 4대 챕터 마크다운 보고서를 생성합니다.

---

## 6. 데이터베이스 구조 (`education_policy.db`)

애플리케이션 기동 시 `init_db()`가 테이블을 자동 생성하고, 기존 SQLite 파일에 누락된 신규 컬럼이 있으면 `ALTER TABLE` 자동 마이그레이션을 수행합니다.

### `policy_documents` (정책 문서)
| 필드명 | 타입 | 기본값 / 제약 | 설명 |
| :--- | :--- | :--- | :--- |
| `id` | `Integer` | PK, Index | 문서 식별자 |
| `title` | `String(500)` | Not Null | 원본 제목 |
| `content` | `Text` | Not Null | 원문 내용 |
| `source_name` | `String(100)` | Not Null | 발행 기관 (교육부, 서울시교육청, UK DfE 등) |
| `url` | `String(1000)` | Unique, Not Null | 원문 URL (중복 수집 방지 키) |
| `published_at` | `DateTime` | `utcnow` | 발행 일시 |
| `lang` | `String(10)` | `"ko"` | 원문 언어 코드 (`ko`, `en` 등) |
| `translated_title` | `String(500)` | Nullable | 한국어 번역 제목 (해외 문서) |
| `translated_content` | `Text` | Nullable | 한국어 번역 본문 (해외 문서) |
| `category` | `String(100)` | Nullable | 6대 정책 분야 |
| `keywords` | `String(500)` | Nullable | 쉼표 구분 핵심 키워드 |
| `region` | `String(50)` | `"전국/중앙"` | 관할 지역 (`서울`, `경기`, `해외/영국`, `국제기구/OECD` 등) |
| `department` | `String(100)` | Nullable | 담당 부서 |
| `school_level` | `String(50)` | `"전체"` | 대상 학교급 |
| `summary_3lines` | `Text` | Nullable | 4대 정책 펄스 구조화 요약 |
| `attachment_url` | `String(1000)` | Nullable | 원문 첨부파일 다운로드 URL |
| `attachment_name` | `String(500)` | Nullable | 첨부파일 명칭 (`.hwpx`/`.pdf` 등) |
| `impact_level` | `String(20)` | `"MEDIUM"` | 정책 영향도 (`HIGH`, `MEDIUM`, `LOW`) |
| `target_audience` | `String(200)` | Nullable | 핵심 수혜 대상 태그 (예: `초등교원, 학부모`) |
| `created_at` | `DateTime` | `utcnow` | DB 적재 일시 |

### `policy_reports` (동향 분석 보고서)
| 필드명 | 타입 | 기본값 / 제약 | 설명 |
| :--- | :--- | :--- | :--- |
| `id` | `Integer` | PK, Index | 보고서 식별자 |
| `report_date` | `String(50)` | Not Null | 작성 기준일 (`YYYY-MM-DD`) |
| `title` | `String(500)` | Not Null | 보고서 제목 (예: `[전체 종합 정책 인텔리전스 리포트] 2026-12-10`) |
| `content` | `Text` | Not Null | 4대 챕터 공문서형 마크다운 본문 |
| `created_at` | `DateTime` | `utcnow` | 생성 일시 |

---

## 7. 단일 포트 서빙 구조 (Single-Port Serving)

`backend/main.py`는 `frontend/dist` 디렉토리가 존재할 경우 `/assets` 정적 파일과 SPA 라우팅(`index.html`)을 FastAPI 포트(`8000`)에서 직접 서빙합니다.

- `/api/*` 경로는 FastAPI REST 라우터가 우선 처리하며, 미등록 `/api/*` 경로는 `404`를 반환합니다.
- 그 외 프론트엔드 경로는 `frontend/dist/index.html`로 폴백하여 별도의 웹 서버 없이 `http://localhost:8000` 단일 주소로 전체 서비스를 운영할 수 있습니다.
