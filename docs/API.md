# K-EPASS REST API 명세서

- **Base URL**: `http://localhost:8000`
- **OpenAPI / Swagger UI**: `http://localhost:8000/docs`
- **ReDoc**: `http://localhost:8000/redoc`

---

## 공통 인증 및 AI 요청 헤더 (BYOK)

AI 분석·번역·보고서 생성을 트리거하는 엔드포인트는 선택적으로 다음 HTTP 헤더를 수신합니다. 헤더가 생략되면 서버 환경변수(`GEMINI_API_KEY`)를 확인하고, 환경변수도 없으면 규칙 기반(Rule-Based) 폴백 엔진으로 자동 전환됩니다.

| 헤더명 | 필수 여부 | 기본값 | 설명 |
| :--- | :--- | :--- | :--- |
| `X-Gemini-Api-Key` | 선택 | `None` (환경변수 폴백) | 사용자 Google Gemini API 키 |
| `X-Gemini-Model` | 선택 | `gemini-3.5-flash-lite` | 우선 사용할 Gemini 모델 식별자 (실패 시 다계층 Fallback) |

---

## 엔드포인트 목록 요약

| 메서드 | 경로 | 설명 |
| :--- | :--- | :--- |
| `POST` | `/api/settings/validate-key` | Gemini API 키 유효성 및 모델 응답 지연시간(ms) 검증 |
| `POST` | `/api/collect` | 28개 채널 병렬 보도자료 수집·분석 백그라운드 트리거 (중복 실행 방지) |
| `GET` | `/api/collect/status` | 백그라운드 수집 작업 진행 상태, 신규 수집 건수, 미수집 기관 목록 조회 |
| `GET` | `/api/documents` | 정책 문서 다차원 필터링·검색·정렬 목록 조회 (`limit`: 1~200) |
| `POST` | `/api/documents/{doc_id}/re-analyze` | 특정 정책 문서 AI 심층 재분석 (4대 펄스·영향도·타깃 갱신) |
| `GET` | `/api/stats` | 대시보드 통계(총 건수, 국내/해외, 분야별, 지역별 집계) 조회 |
| `POST` | `/api/reports/generate` | 테마별 공문서형 4대 챕터 정책 동향 보고서 생성 및 저장 |
| `GET` | `/api/reports` | 생성된 정책 동향 보고서 목록 조회 (최신순) |
| `GET` | `/api/reports/{report_id}` | 특정 정책 동향 보고서 상세 내용 조회 |

---

## 1. 분석 엔진 키 검증

### `POST /api/settings/validate-key`

입력된 Gemini API 키와 지정 모델로 경량 핑(`"ping"`) 요청을 수행하고 연결 상태, 최종 활성화된 모델(Fallback 포함), 응답 지연시간을 반환합니다.

#### 요청 본문 (`application/json`)

```json
{
  "api_key": "AIzaSy...",
  "model_name": "gemini-3.5-flash-lite"
}
```

#### 응답 예시 (`200 OK`)

```json
{
  "valid": true,
  "message": "엔진 연결 정상 (응답 지연: 482ms)",
  "model": "gemini-3.5-flash-lite",
  "active_model": "gemini-3.5-flash-lite",
  "latency_ms": 482
}
```

실패 시에도 HTTP `200`으로 `valid: false`와 오류 원인을 반환합니다.

---

## 2. 실시간 정책 수집 파이프라인 실행

### `POST /api/collect`

교육부 + 전국 16개 시도교육청 + 해외 11개 기관 수집 파이프라인을 FastAPI `BackgroundTasks`로 비동기 실행합니다.

#### 쿼리 파라미터

| 이름 | 타입 | 기본값 | 설명 |
| :--- | :--- | :--- | :--- |
| `mock` | `boolean` | `false` | `true` 지정 시 외부 크롤링 대신 각 수집기의 내장 샘플 데이터로 파이프라인 테스트 |

#### 헤더
- `X-Gemini-Api-Key` (선택)
- `X-Gemini-Model` (선택)

#### cURL 예시

```bash
curl -X POST "http://localhost:8000/api/collect?mock=false" \
  -H "X-Gemini-Api-Key: YOUR_API_KEY" \
  -H "X-Gemini-Model: gemini-3.5-flash-lite"
```

#### 응답 예시 (`200 OK`)

```json
{
  "started": true,
  "running": true,
  "message": "Real-time educational policy collection started in the background."
}
```

이미 수집이 진행 중인 상태에서 다시 호출되면 중복 실행을 차단하고 `"started": false, "running": true`를 반환합니다.

### `GET /api/collect/status`

진행 중이거나 직전 완료된 수집 작업의 상태를 반환합니다. 프론트엔드는 수집 시작 후 이 엔드포인트를 폴링하여 완료 시점과 신규 건수를 표시합니다.

```json
{
  "running": false,
  "started_at": "2026-12-10T04:00:00+00:00",
  "finished_at": "2026-12-10T04:00:18+00:00",
  "added_count": 5,
  "failed_sources": [],
  "last_error": null
}
```

---

## 3. 정책 문서 다차원 조회

### `GET /api/documents`

수집된 교육정책 문서를 분야, 지역, 학교급, 기간, 통합 검색어, 정렬 기준에 따라 조회합니다.

#### 쿼리 파라미터

| 이름 | 타입 | 기본값 | 설명 |
| :--- | :--- | :--- | :--- |
| `category` | `string` | `None` | 분야 필터 (`초중등교육`, `고등교육`, `AI/디지털 교육`, `교육 복지/늘봄`, `교권/안전`, `글로벌 교육동향`, `전체`) |
| `region` | `string` | `None` | 지역 필터 (`전국/중앙`, `서울`, `경기`, `부산` 등 부분 일치; `해외` 입력 시 `해외%` 또는 `국제기구%` 매칭) |
| `school_level` | `string` | `None` | 학교급 필터 (`유아/보육`, `초등`, `중고등`, `대학/고등교육`, `평생/직업`, `전체`) |
| `search` | `string` | `None` | 원제목·번역제목·본문·키워드·발행처 교차 부분 검색 (`ILIKE`) |
| `days_ago` | `integer` | `None` | 최근 N일 이내 발행 문서만 조회 (예: `7`, `30`, `90`, `365`) |
| `sort_by` | `string` | `"latest"` | 정렬 기준: `latest`(최신순), `importance`(중요도 `HIGH`→`MEDIUM`→`LOW` 후 최신순), `oldest`(오래된순) |
| `limit` | `integer` | `50` | 반환할 최대 문서 건수 (`1` ~ `200`) |

#### cURL 예시

```bash
curl "http://localhost:8000/api/documents?category=AI/디지털%20교육&days_ago=30&sort_by=importance&limit=20"
```

#### 응답 예시 (`200 OK`)

```json
[
  {
    "id": 101,
    "title": "2026년 디지털 기반 교육혁신 선도학교 운영 계획 발표",
    "content": "...",
    "source_name": "교육부",
    "url": "https://www.moe.go.kr/boardCnts/viewRenew.do?...",
    "published_at": "2026-10-15T00:00:00",
    "lang": "ko",
    "translated_title": null,
    "translated_content": null,
    "category": "AI/디지털 교육",
    "keywords": "AI 디지털교과서, 선도학교, 교원 연수, 에듀테크",
    "region": "전국/중앙",
    "department": "디지털교육기획관",
    "school_level": "초등",
    "summary_3lines": "1. [추진 배경] ...\n2. [주요 내용 및 지원] ...\n3. [시행 일정] ...\n4. [기대 효과] ...",
    "attachment_url": "https://www.moe.go.kr/...",
    "attachment_name": "보도자료.hwpx",
    "impact_level": "HIGH",
    "target_audience": "초·중등 교원, 시도교육청, 학생",
    "analysis_source": "llm",
    "is_sample": false,
    "created_at": "2026-10-15T09:12:00"
  }
]
```

- `analysis_source`: `"llm"`(Gemini 심층 분석) 또는 `"rule"`(AI 미분석 · 키워드 규칙 분류 및 원문 발췌)
- `is_sample`: `mock=true`로 수집된 시연용 샘플 문서 여부 (`false`가 기본값)

---

## 4. 개별 문서 AI 심층 재분석

### `POST /api/documents/{doc_id}/re-analyze`

특정 문서 ID에 대해 현재 설정된 Gemini 모델로 `category`, `school_level`, `summary_3lines`(4대 정책 펄스), `impact_level`, `target_audience`, `keywords`를 재분석하고 DB에 반영합니다.

#### 경로 파라미터
- `doc_id` (`integer`, 필수): 재분석 대상 문서 ID

#### 헤더
- `X-Gemini-Api-Key` (선택)
- `X-Gemini-Model` (선택)

#### 오류 응답
- `404 Not Found`: `{"detail": "Document not found"}`

---

## 5. 대시보드 통계 조회

### `GET /api/stats`

전체 수집 건수, 국내/해외 문서 수, 분야별 분포, 지역별 분포를 반환합니다.

#### 응답 예시 (`200 OK`)

```json
{
  "total_count": 227,
  "korean_count": 185,
  "global_count": 42,
  "ai_analyzed_count": 98,
  "rule_analyzed_count": 129,
  "categories": {
    "초중등교육": 82,
    "AI/디지털 교육": 45,
    "교육 복지/늘봄": 38,
    "교권/안전": 24,
    "고등교육": 21,
    "글로벌 교육동향": 24
  },
  "regions": {
    "전국/중앙": 32,
    "경기": 18,
    "부산": 17,
    "서울": 15
  }
}
```

---

## 6. 정책 동향 보고서 생성

### `POST /api/reports/generate`

지정한 테마와 연관된 최근 문서(최대 20건, 5건 미만 시 전체 최신 문서 20건으로 자동 보충)를 바탕으로 공문서 개조식 표준 4대 챕터 보고서를 생성하고 `policy_reports` 테이블에 저장합니다. AI 미연결 시 허구 분석 대신 실제 수집 문서를 집계한 기초 보고서(`report_source: "rule"`)를 생성합니다. DB에 문서가 전혀 없으면 `409 Conflict`를 반환합니다.

#### 쿼리 파라미터

| 이름 | 타입 | 기본값 | 설명 |
| :--- | :--- | :--- | :--- |
| `theme` | `string` | `"전체 종합"` | 분석 테마 (예: `전체 종합`, `AI/디지털 교육`, `늘봄학교`, `교권/안전`, `고등교육`) |

#### 헤더
- `X-Gemini-Api-Key` (선택)
- `X-Gemini-Model` (선택)

#### 응답 예시 (`200 OK`)

```json
{
  "id": 13,
  "report_date": "2026-12-10",
  "title": "[전체 종합 정책 인텔리전스 리포트] 2026-12-10",
  "content": "# [교육정책 동향 및 이슈 종합 분석 보고서] (2026년 12월 10일)\n\n## Ⅰ. 정책 환경 및 거시 아젠다 분석\n...",
  "report_source": "llm",
  "created_at": "2026-12-10T12:30:00"
}
```

---

## 7. 보고서 목록 및 상세 조회

### `GET /api/reports`
생성된 모든 동향 보고서를 `created_at` 내림차순으로 반환합니다.

### `GET /api/reports/{report_id}`
특정 `report_id`의 보고서 상세 객체를 반환합니다. 존재하지 않으면 `404 Not Found`(`{"detail": "Report not found"}`)를 반환합니다.
