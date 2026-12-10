<div align="center">

![K-EPASS · 교육정책 분석평가 지원시스템 Banner](./docs/assets/banner.svg)

# K-EPASS · 교육정책 분석평가 지원시스템

**대한민국 교육부 · 전국 16개 시도교육청 · 해외 11개국 교육정책 보도자료 수집 및 Gemini AI 분석 대시보드**  
*Korea Educational Policy Analysis & Support System (28-Channel Collection · Multi-Agent AI · Official Reports)*

[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.100%2B-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-19_Vite_8-20232A?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev/)
[![Gemini API](https://img.shields.io/badge/Gemini_API-BYOK_Fallback-1D4ED8?style=flat-square&logo=googlegemini&logoColor=white)](https://aistudio.google.com/)
[![Channels](https://img.shields.io/badge/Channels-28_Official_Sources-059669?style=flat-square)](./docs/SCRAPERS.md)
[![CI](https://github.com/ll7098ll/k-epass/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ll7098ll/k-epass/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-1D4ED8?style=flat-square)](./LICENSE)

[✨ 핵심 기능](#-핵심-기능) · [🔄 아키텍처](#-아키텍처-및-워크플로) · [📊 수집 채널](#-28개-공식-수집-채널) · [🚀 빠른 시작](#-빠른-시작-quick-start) · [📚 개발 문서 허브](#-개발-문서-허브) · [📁 프로젝트 구조](#-프로젝트-구조-directory-structure)

</div>

---

## ✨ 핵심 기능

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/assets/icons/f1.svg" width="32" align="left" hspace="10" alt="28개 국내외 공식 교육채널 통합 수집" />
      <strong>28개 국내외 공식 교육채널 통합 수집</strong><br/><br/>
      대한민국 교육부(<code>moe.go.kr</code>) 원문·첨부파일(<code>.hwpx</code>/<code>.pdf</code>), 전국 16개 시도교육청 3계층(직접 HTML · Playwright · RSS 폴백) 수집기, 해외 11개국·OECD·UNESCO 피드를 하나의 파이프라인으로 통합합니다.
    </td>
    <td width="50%" valign="top">
      <img src="./docs/assets/icons/f2.svg" width="32" align="left" hspace="10" alt="Gemini 멀티 에이전트 · 무중단 다계층 Fallback" />
      <strong>Gemini 멀티 에이전트 · 무중단 폴백</strong><br/><br/>
      해외 자료 영한 번역, 6대 분야·6대 학교급 분류, 4대 정책 펄스 요약(추진배경·지원내용·시행일정·기대효과), 영향도(<code>HIGH</code>/<code>MEDIUM</code>/<code>LOW</code>) 판정을 자동 수행하며 API 키 없이도 규칙 기반 엔진으로 즉시 동작합니다.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/assets/icons/f3.svg" width="32" align="left" hspace="10" alt="공문서 개조식 표준 동향 보고서 & 실무 내보내기" />
      <strong>공문서형 동향 보고서 &amp; 실무 내보내기</strong><br/><br/>
      테마별 최신 정책을 종합해 대한민국 정부 공문서 개조식 4대 챕터(Ⅰ~Ⅳ) 보고서를 자동 발간합니다. UTF-8 BOM 엑셀 호환 CSV, Markdown 복사·저장, A4 공문 인쇄 레이아웃을 기본 제공합니다.
    </td>
    <td width="50%" valign="top">
      <img src="./docs/assets/icons/f4.svg" width="32" align="left" hspace="10" alt="BYOK 보안 설계 · KRDS PC/모바일 분리 대시보드" />
      <strong>BYOK 보안 · KRDS 반응형 대시보드</strong><br/><br/>
      사용자 Gemini API 키를 브라우저 <code>localStorage</code>에만 보관하고 요청 헤더(<code>X-Gemini-Api-Key</code>)로 전달합니다. 768px 기준 PC 2열 대시보드와 모바일 5탭 뷰, 라이트/다크 테마, 스크랩 보관함을 지원합니다.
    </td>
  </tr>
</table>

---

## 🔄 아키텍처 및 워크플로

<div align="center">

![K-EPASS Architecture & Workflow](./docs/assets/architecture.svg)

</div>

<br/>

사용자가 **데이터 동기화**를 실행하면 FastAPI 백그라운드 파이프라인이 28개 공식 채널에서 보도자료를 수집하고 URL 중복을 제거한 뒤, 해외 문서는 `TranslationAgent`, 전체 문서는 `ClassifierAgent`로 분석해 SQLite(`education_policy.db`)에 적재합니다. 상세 구조도와 시퀀스 다이어그램은 [**시스템 아키텍처 (ARCHITECTURE.md) ↗**](./ARCHITECTURE.md)에서 확인할 수 있습니다.

---

## 📊 28개 공식 수집 채널

| 구분 | 대상 기관 | 수집 방식 | 주요 추출 항목 |
| :--- | :--- | :--- | :--- |
| **중앙 행정기관 (1)** | 대한민국 교육부 (`moe.go.kr`) | 공식 게시판 HTML 직접 파싱 + 상세 크롤링 | 제목, 등록일, 담당부서, 원문 본문, `.hwpx`/`.pdf` 첨부 링크 |
| **시도교육청 Tier 1 (7)** | 경기, 서울, 인천, 울산, 전북, 제주, 경북 | 교육청 공식 보도자료실 HTML 직접 파싱 | 공식 보도자료 제목, 본문, 상세 URL, 첨부파일 |
| **시도교육청 Tier 2 (1)** | 부산시교육청 (`pen.go.kr`) | Playwright 헤드리스 브라우저 동적 수집 | 보안/동적 게시판 우회 파싱 |
| **시도교육청 Tier 3 (8)** | 대구, 대전, 세종, 강원, 충북, 충남, 광주·전남, 경남 | 공식 보도자료 RSS 피드 (Tier 1/2 장애 시 자동 폴백) | 실시간 배포 보도자료 제목·요약·링크 |
| **해외·국제기구 (11)** | 영국 DfE(Atom), 미국 ED, OECD, UNESCO, 호주, 싱가포르, 일본, 캐나다, 핀란드, 독일, 에스토니아 | 공식 Atom 피드 및 글로벌 정책 RSS | 영문/다국어 원문 → `TranslationAgent` 자동 번역·키워드 추출 |

→ 전체 채널 URL 및 수집기 확장 규약: [**수집 엔진 레퍼런스 (docs/SCRAPERS.md) ↗**](./docs/SCRAPERS.md)

---

## 🤖 AI 멀티 에이전트 및 다계층 Fallback

`backend/agents/agent_factory.py`는 지정 모델 호출이 실패하거나 할당량이 소진될 경우 다음 체인을 따라 자동 폴백합니다.

```text
사용자 지정 모델 (기본: gemini-3.5-flash-lite)
  └─▶ gemini-2.5-flash-lite
        └─▶ gemini-2.0-flash-lite
              └─▶ gemini-1.5-flash
                    └─▶ 내장 규칙 기반(Rule-Based) 분석 엔진 (API 키 미설정 시 즉시 작동)
```

| 에이전트 모듈 | 역할 | 연동 API |
| :--- | :--- | :--- |
| `agent_factory.py` | 요청별 독립 `google-genai` Client, 5단계 생성 시점 Fallback 체인, 실시간 API 키·지연시간(ms) 핑 테스트 | `POST /api/settings/validate-key` |
| `translate_agent.py` | 해외 보도자료 정책 실무 영한 번역 및 핵심 키워드 추출 (미연결 시 원문 유지) | `POST /api/collect` |
| `classifier_agent.py` | 6대 분야·6대 학교급·영향도·수혜 타깃·4대 정책 펄스 요약, `analysis_source`(`llm`/`rule`) 구분 | `POST /api/collect`, `POST /api/documents/{id}/re-analyze` |
| `report_agent.py` | 테마별 최근 문서(최대 20~25건) 기반 공문서 개조식 4대 챕터(Ⅰ~Ⅳ) 보고서 (미연결 시 사실 기반 기초 집계) | `POST /api/reports/generate` |

---

## 🚀 빠른 시작 (Quick Start)

이 저장소에는 클론 직후 대시보드와 보고서를 바로 탐색할 수 있도록 **초기 샘플 SQLite 데이터베이스(`education_policy.db`, 정책 문서 227건 · 동향 보고서 12건)**가 포함되어 있습니다.

### 방법 1. Windows 원클릭 실행 (권장)

```bat
git clone https://github.com/ll7098ll/k-epass.git
cd k-epass
run_system.bat
```

`.venv` 생성 → Python 패키지 설치 → 프론트엔드 최초 1회 빌드 → FastAPI 단일 포트 서버(`http://localhost:8000`) 실행 및 브라우저 자동 오픈까지 한 번에 수행합니다.

### 방법 2. 수동 실행 / 개발 모드 (Windows · macOS · Linux)

```bash
# 1. Python 가상환경 생성 및 백엔드 실행 (Port 8000)
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r backend/requirements.txt

# (선택) 부산시교육청 등 동적 게시판 직접 수집 시
# playwright install chromium

cd backend
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

```bash
# 2. 새 터미널에서 프론트엔드 개발 서버 실행 (Vite HMR)
cd frontend
npm install
npm run dev
```

- **단일 포트 프로덕션 실행**: `cd frontend && npm run build` 후 `http://localhost:8000` 접속
- **Swagger / OpenAPI 문서**: `http://localhost:8000/docs`

> **🔐 로컬 전용 보안 · BYOK API 키 · 출처 표기 안내**
> - 기본 실행은 로컬 전용(`127.0.0.1:8000`)으로 제한되어 같은 네트워크의 외부 접근을 차단합니다.
> - Gemini API 키를 입력하지 않아도 **규칙 기반 분류 + 원문 발췌 + 사실 기반 기초 집계**로 동작하며, 카드·모달·보고서에 **`AI 분석` / `규칙 분류` / `기초 집계`** 배지가 명확히 구분 표시됩니다.
> - 고품질 AI 심층 분석이 필요하면 상단 **`분석 엔진 설정`**에서 [Google AI Studio](https://aistudio.google.com/apikey) 키를 입력해 **연결 테스트** 후 저장하세요. 키는 브라우저 `localStorage`에만 보관되며 DB나 로그에 저장되지 않습니다. · [**보안 정책 ↗**](./SECURITY.md)

---

## 🖥️ 주요 화면 및 실무 내보내기

| 기능 영역 | 지원 내용 |
| :--- | :--- |
| **기기별 전용 뷰** | 768px 기준 PC 2열 대시보드(`PCView`: 피드 68% + 사이드바 32%) / 모바일 5탭 뷰(`MobileView` + `MobileFilterSheet`) |
| **다차원 필터 & 검색** | 6대 분야 · 6대 학교급 · 지역/해외 · 기간(7/30/90/365일) · 정렬(최신순/중요도순/오래된순) · 5개 필드 교차 검색 |
| **심층 재분석 & 보관함** | 정책 상세 모달(`PolicyDetailModal`)에서 첨부 공문서 다운로드, 원문/번역 대조, 개별 AI 심층 재분석, 스크랩 보관 |
| **실무 내보내기 & 인쇄** | 필터 결과 CSV 다운로드(UTF-8 BOM, Excel 호환), 보고서 Markdown 복사/저장, A4 공문 인쇄 최적화(`@media print`) |

---

## 📁 프로젝트 구조 (Directory Structure)

```text
k-epass/
├─ backend/                                # FastAPI 백엔드 서버
│  ├─ agents/                              # Gemini 멀티 에이전트 (factory, classifier, filter, report, translate)
│  ├─ scrapers/                            # 28개 공식 채널 수집기 (교육부, 16개 시도교육청 3계층, 해외 11개국)
│  ├─ database.py                          # SQLAlchemy ORM 모델 및 SQLite 자동 컬럼 마이그레이션
│  ├─ main.py                              # 8개 REST API 엔드포인트 및 단일 포트 SPA 서빙
│  └─ requirements.txt
├─ frontend/                               # React 19 + Vite 8 반응형 대시보드
│  ├─ src/components/                      # pc/, mobile/, feed/, panels/, settings/, layout/
│  ├─ src/styles/                          # KRDS 디자인 토큰(theme.css), 레이아웃, A4 인쇄 스타일
│  └─ package.json
├─ docs/                                   # 개발 문서 허브 및 시각화 자산
│  ├─ assets/                              # 커스텀 SVG 배너, 아키텍처 워크플로, 기능 아이콘
│  ├─ README.md                            # 전체 문서 목차 허브
│  ├─ API.md                               # REST API 상세 명세서
│  ├─ USER_GUIDE.md                        # 실무 사용자 매뉴얼 및 FAQ
│  ├─ SCRAPERS.md                          # 28개 수집 채널 및 확장 규약
│  ├─ DEVELOPMENT.md                       # 로컬 개발·검증·확장 안내서
│  └─ DEPLOYMENT.md                        # 단일 포트·Docker·Nginx 프로덕션 배포 가이드
├─ .github/                                # GitHub Actions CI, 이슈·PR 템플릿
├─ ARCHITECTURE.md                         # 시스템 구조도, 시퀀스, DB 스키마 상세
├─ education_policy.db                     # 초기 샘플 SQLite DB (정책 문서 234건, 동향 보고서 12건)
├─ run_system.bat                          # Windows 원클릭 실행 스크립트
├─ CONTRIBUTING.md · SECURITY.md · CODE_OF_CONDUCT.md · CHANGELOG.md · LICENSE
```

---

## 📚 개발 문서 허브

* 📖 [**전체 문서 목차 (docs/README.md)**](./docs/README.md) : K-EPASS 문서 체계 한눈에 보기
* 🏛️ [**시스템 아키텍처 (ARCHITECTURE.md)**](./ARCHITECTURE.md) : Mermaid 시스템 구조도, 데이터 파이프라인 시퀀스, DB 스키마
* 🧩 [**REST API 명세서 (docs/API.md)**](./docs/API.md) : 8개 엔드포인트, BYOK 헤더, 요청/응답 JSON 및 cURL 예시
* 🧭 [**사용자 가이드 (docs/USER_GUIDE.md)**](./docs/USER_GUIDE.md) : 설치, BYOK API 키 설정, 필터링·재분석·보고서 발간·FAQ
* 🌐 [**수집 엔진 레퍼런스 (docs/SCRAPERS.md)**](./docs/SCRAPERS.md) : 교육부·16개 시도교육청 3계층·해외 11개국 수집 채널 명세
* 🛠️ [**개발 안내서 (docs/DEVELOPMENT.md)**](./docs/DEVELOPMENT.md) : 로컬 개발 환경, 린트·빌드 검증, 수집기·에이전트 확장 절차
* 🚢 [**배포 가이드 (docs/DEPLOYMENT.md)**](./docs/DEPLOYMENT.md) : 단일 포트 운영, Docker 컨테이너, Nginx HTTPS 리버스 프록시 구성
* 🤝 [**기여 가이드 (CONTRIBUTING.md)**](./CONTRIBUTING.md) · 🛡️ [**보안 정책 (SECURITY.md)**](./SECURITY.md) · 📜 [**행동 강령 (CODE_OF_CONDUCT.md)**](./CODE_OF_CONDUCT.md) · 📝 [**변경 이력 (CHANGELOG.md)**](./CHANGELOG.md)

---

## 📄 라이선스 (License)

이 프로젝트는 [MIT License](./LICENSE)에 따라 자유롭게 사용, 수정, 배포할 수 있습니다.
