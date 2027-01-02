# K-EPASS REST & SSE API 명세서

- **Base URL**: `http://localhost:8000`
- **OpenAPI / Swagger UI**: `http://localhost:8000/docs`
- **ReDoc**: `http://localhost:8000/redoc`
- **인증 / 외부 API 키**: 불필요 (로컬 전용 `127.0.0.1` 기본 바인딩, Zero API Key 로컬 분석 엔진)

---

## 엔드포인트 목록 요약 (v3.1)

| 분류 | 메서드 | 경로 | 설명 |
| :--- | :---: | :--- | :--- |
| **수집** | `POST` | `/api/collect` | 활성 데이터군(42개 채널 + 선택형 Open API) 병렬 수집 백그라운드 트리거 |
| **수집** | `GET` | `/api/collect/status` | 백그라운드 수집 진행 상태, 탐색 채널 수, 신규 건수, 다음 자동수집 시각 조회 |
| **헬스** | `GET` | `/api/channels/health` | 42개 채널별 최근 상태(`healthy`/`warning`/`error`), 성공률, 응답지연, 연속 실패 횟수 |
| **첨부** | `POST` | `/api/attachments/enrich` | 미파싱 `.hwpx`/`.pdf` 첨부 공문서 일괄 텍스트 추출 및 FTS5 재색인 |
| **실시간** | `GET` | `/api/stream` | SSE(`text/event-stream`) 실시간 매 채널 스캔·저장·`watch_alert` 알림 이벤트 스트림 |
| **오토세이브** | `GET/POST` | `/api/autosave/config` | 실시간 자동수집 ON/OFF, 주기, 활성 데이터군 조회/변경 |
| **오토세이브** | `GET` | `/api/autosave/history` | 최근 자동·수동 수집 실행 이력(`failed_sources` 포함) 조회 |
| **문서** | `GET` | `/api/documents` | FTS5 전문 검색(`AND`/`-제외`/`"구문"`), 다차원 필터, `offset`/`limit(1~1000)`/`include_meta` 페이지네이션 |
| **문서** | `GET` | `/api/documents/{doc_id}` | 단일 정책 문서 전문, 첨부 추출 본문 및 동일 이슈 스토리 묶음 조회 |
| **문서** | `GET` | `/api/documents/{doc_id}/related` | TF-IDF 코사인 유사도 기반 연관·유사 정책 Top K 추천 |
| **분석** | `GET` | `/api/analytics/insights` | 워드클라우드, 한·영 교차 동시출현 연결망, 급상승 의제(`burst_keywords`), 4대 시그널 |
| **비교** | `GET` | `/api/analytics/compare/regions` | 전국 16개 시도교육청+교육부 × 11대 정책 확산 히트맵 및 최대 4개 지역 비교 |
| **비교** | `GET` | `/api/analytics/compare/global` | 동일 실질 정책 영역 기준 국내 vs 해외(11개국·OECD·UNESCO·arXiv) 대조 |
| **생애주기** | `GET` | `/api/analytics/lifecycle` | 5단계 정책 확산 타임라인(학술→국책연구→입법→중앙·시도→언론) |
| **캘린더** | `GET` | `/api/calendar` | 자동 추출 시행·마감일 및 주요 입법·발표 정책 일정 조회 |
| **분석** | `POST` | `/api/keywords/reindex` | 저장된 전체 문서의 12대 정책 영역 및 키워드 일괄 재분류·재색인 |
| **통계** | `GET` | `/api/stats` | 대시보드 통계(총 건수, 국내/해외, 첨부 파싱 수, FTS5 활성 여부, 분야/지역/학교급 집계 + 상황실 `region_metrics`) |
| **보고서** | `POST` | `/api/reports/generate` | 테마·기간·문서유형·지역·선택 `doc_ids` 기반 6대 챕터(Ⅰ~Ⅵ) 보고서 생성 |
| **보고서** | `GET/PATCH/DELETE` | `/api/reports/{report_id}` | 생성된 정책 동향 보고서 조회·인라인 수정·삭제 (`GET /api/reports` 목록 포함) |
| **공문출력** | `GET` | `/api/reports/{report_id}/export` | 저장된 보고서를 네이티브 `.hwpx` / `.docx` / `.md` 파일로 즉시 다운로드 |
| **워크스페이스** | `GET/POST/DELETE` | `/api/workspace/collections` | SQLite 퍼시스턴트 스크랩 폴더(컬렉션) CRUD |
| **워크스페이스** | `GET/POST/PATCH/DELETE` | `/api/workspace/bookmarks` | 북마크·검토상태(`unread`/`reviewing`/`applied`)·메모 CRUD 및 `/sync` 일괄 이관 |
| **워치리스트** | `GET/POST/PATCH/DELETE` | `/api/watch/rules` | 키워드·분야·지역·유형·영향도·Webhook 알림 규칙 CRUD |
| **알림/RSS** | `GET/POST` | `/api/watch/notifications` & `/api/rss` | 매칭 알림 인박스 조회·전체 읽음 처리(`/read-all`) 및 맞춤 RSS 2.0 XML 피드 |
| **로컬 AI** | `GET/POST` | `/api/ai/config`, `/test`, `/translate/{id}`, `/summarize/{id}`, `/ask` | 선택형 로컬 Ollama/LM Studio 설정·연결 점검·번역·4요소 요약·인용 강제 Q&A (기본 `none`) |

---

## 1. 실시간 정책 수집 파이프라인

### `POST /api/collect`

현재 `auto_collect_config`에 활성화된 데이터군(기본 5대 그룹 전체, 총 42개 채널)을 `ThreadPoolExecutor(max_workers=6)`로 병렬 수집하고 건별 오토세이브 커밋·SSE 푸시를 백그라운드로 실행합니다.

#### 쿼리 파라미터
| 이름 | 타입 | 기본값 | 설명 |
| :--- | :--- | :--- | :--- |
| `mock` | `boolean` | `false` | `true` 지정 시 외부 크롤링 대신 각 수집기의 시연 샘플(`is_sample=true`)로 파이프라인 테스트 |

#### cURL 예시
```bash
curl -X POST "http://localhost:8000/api/collect?mock=false"
```

#### 응답 예시 (`200 OK`)
```json
{
  "started": true,
  "running": true,
  "message": "Real-time educational policy collection started in the background."
}
```
이미 수집이 실행 중인 경우 중복 실행을 차단하고 `"started": false, "running": true`를 반환합니다.

### `GET /api/collect/status`

진행 중이거나 직전 완료된 수집 작업의 상태와 다음 예약 시각을 반환합니다.

```json
{
  "running": false,
  "trigger": "manual",
  "started_at": "2026-12-14T06:30:00+00:00",
  "finished_at": "2026-12-14T06:30:22+00:00",
  "added_count": 12,
  "scanned_sources": 42,
  "total_sources": 42,
  "failed_sources": [],
  "last_error": null,
  "next_run_at": "2026-12-14T06:50:00+00:00"
}
```

---

## 2. SSE 실시간 이벤트 스트림

### `GET /api/stream`

`text/event-stream` 형식의 Server-Sent Events 스트림을 열어 수집 시작·매 채널 진행 텔레메트리·건별 저장 문서·워치리스트 경보·완료·설정 변경 이벤트를 실시간으로 전달합니다. 유휴 상태에서는 25초마다 `: ping` heartbeat를 송신합니다.

#### SSE 이벤트 종류
| 이벤트명 | 발생 시점 | 주요 페이로드 필드 |
| :--- | :--- | :--- |
| `connected` | 스트림 연결 직후 | `enabled`, `interval_minutes`, `enabled_groups`, `running`, `added_count`, `next_run_at`, `total_channels` |
| `collection_started` | 수집 시작 시 | `trigger` (`auto`/`manual`), `total_sources`, `started_at` |
| `collection_progress` | 매 채널 완료 시 | `trigger`, `scanned_sources`, `total_sources`, `last_source`, `doc_type`, `status`, `latency_ms`, `fetched_count` |
| `doc_saved` | 신규 문서 1건 커밋 직후 | `trigger`, `added_so_far`, `document` (직렬화된 `PolicyDocument` — 상황실 지도 펄스·전광판 연동) |
| `watch_alert` | 워치리스트 규칙 매칭 시 | `rule_id`, `rule_name`, `doc_id`, `title`, `source_name`, `region` |
| `collection_finished` | 수집 종료 시 | `run_id`, `trigger`, `added_count`, `failed_count`, `last_error`, `finished_at`, `next_run_at` |
| `autosave_config_updated` | 오토세이브 설정 변경 시 | `enabled`, `interval_minutes`, `enabled_groups`, `next_run_at`, `total_channels` |

```bash
curl -N "http://localhost:8000/api/stream"
```

---

## 3. 오토세이브 설정 및 실행 이력

### `GET /api/autosave/config`

현재 자동수집 설정, 스케줄러 상태, SSE 구독자 수, 직전 `CollectionRun` 요약을 반환합니다.

```json
{
  "enabled": true,
  "interval_minutes": 20,
  "enabled_groups": ["press", "research", "media", "legislation", "academic"],
  "next_run_at": "2026-12-14T07:20:00+00:00",
  "running": false,
  "scanned_sources": 42,
  "total_sources": 42,
  "total_channels": 42,
  "subscribers": 1,
  "last_run": {
    "id": 3,
    "trigger": "auto",
    "status": "success",
    "started_at": "2026-12-14T06:50:00",
    "finished_at": "2026-12-14T06:50:19",
    "added_count": 4,
    "failed_count": 1
  }
}
```

### `POST /api/autosave/config`

자동수집 ON/OFF, 주기(`5`~`180`분), 활성 데이터군(`press`, `research`, `media`, `legislation`, `academic`)을 DB에 저장하고 `APScheduler`에 즉시 반영합니다.

```bash
curl -X POST "http://localhost:8000/api/autosave/config" \
  -H "Content-Type: application/json" \
  -d '{"enabled": true, "interval_minutes": 30, "enabled_groups": ["press", "research", "legislation"]}'
```

### `GET /api/autosave/history`

최근 자동·수동 수집 실행 이력을 최신순으로 조회합니다.
- 쿼리 파라미터: `limit` (`integer`, 기본 `20`, 범위 `1`~`50`)

---

## 4. 정책 문서 다차원 조회 및 상세

### `GET /api/documents`

수집된 교육정책 문서를 12대 분야, 5대 문서유형, 지역, 학교급, 영향도, 기간, 통합 검색어, 정렬 기준에 따라 조회합니다.

#### 쿼리 파라미터
| 이름 | 타입 | 기본값 | 설명 |
| :--- | :--- | :--- | :--- |
| `category` | `string` | `None` | 12대 정책 분야 또는 `전체` |
| `doc_type` | `string` | `None` | 문서 유형 (`press`, `research`, `media`, `legislation`, `academic`, `전체`) |
| `region` | `string` | `None` | 지역 필터 (`전국/중앙`, `서울`, `경기` 등 부분 일치; `해외` 입력 시 `해외%` 또는 `국제기구%`) |
| `school_level` | `string` | `None` | 학교급 (`유아/보육`, `초등`, `중고등`, `대학/고등교육`, `평생/직업`, `전체`) |
| `impact_level` | `string` | `None` | 영향도 (`HIGH`, `MEDIUM`, `LOW`, `전체`) |
| `search` | `string` | `None` | SQLite FTS5(`trigram`) 전문 검색 (`AND`/`-제외`/`"구문"` 불리언 지원, 미활성 시 `ILIKE` 폴백) |
| `days_ago` | `integer` | `None` | 최근 N일 이내 발행 문서만 조회 (예: `7`, `30`, `90`, `365`) |
| `sort_by` | `string` | `"latest"` | `latest`(최신순), `importance`(영향도순), `relevance`(FTS5 관련도순), `oldest`(오래된순) |
| `offset` | `integer` | `0` | 페이지네이션 오프셋 (`>= 0`) |
| `limit` | `integer` | `50` | 반환할 최대 문서 건수 (`1` ~ `1000`, 상황실 지도 전체 스냅샷 조회 지원) |
| `include_meta` | `boolean` | `false` | `true` 지정 시 `{items, total, offset, limit, has_more}` 메타 래퍼 반환 |

```bash
curl "http://localhost:8000/api/documents?category=AI/디지털%20교육&doc_type=research&days_ago=30&limit=20"
```

### `GET /api/documents/{doc_id}`

단일 정책 문서 전문 객체를 반환합니다. 워드클라우드·지식 연결망·상황실 인텔 스트림에서 특정 문서를 클릭했을 때 모달 드릴다운에 사용됩니다.
- 오류 응답: `404 Not Found` (`{"detail": "Document not found"}`)

---

## 5. 키워드 인사이트 · 동시출현 연결망 · 일괄 재색인

### `GET /api/analytics/insights`

필터링된 정책 코퍼스(최대 1,000건)에서 핵심 키워드를 추출하여 워드클라우드, 동시출현 연결망(노드·엣지·군집·중심성·선택적 문서 노드), 급상승 의제(`burst_keywords`), 4대 시그널, 사실 기반 인사이트 요약을 반환합니다.

#### 쿼리 파라미터
| 이름 | 타입 | 기본값 | 설명 |
| :--- | :--- | :--- | :--- |
| `category`, `region`, `school_level`, `doc_type`, `days_ago`, `search` | `string`/`int` | `None` | `/api/documents`와 동일한 다차원 필터 |
| `top_n` | `integer` | `45` | 추출할 상위 키워드 수 (`10` ~ `200`) |
| `min_edge` | `integer` | `2` | 동시출현 엣지 최소 가중치 (`1` ~ `10`) |
| `include_docs` | `boolean` | `false` | `true` 지정 시 문서 노드를 연결망에 포함하는 하이브리드 그래프 생성 |

```bash
curl "http://localhost:8000/api/analytics/insights?days_ago=30&top_n=90&min_edge=1&include_docs=true"
```

### `POST /api/keywords/reindex`

DB에 저장된 전체 정책 문서를 최신 12대 영역 분류기 및 `keyword_engine`으로 일괄 재분류·재색인합니다.

```json
{
  "total_count": 426,
  "updated_count": 18,
  "recategorized_count": 5,
  "categories": ["AI/디지털 교육", "대입·수능·평가", "..."]
}
```

---

## 6. 대시보드 통계 조회

### `GET /api/stats`

전체 건수, 국내/해외 건수, 12대 분야별 분포, 지역별 분포, 상황실 전략 지도용 권역별 텔레메트리(`region_metrics`), 5대 문서유형(`doc_types`)별 분포, 전체 채널 수(`42`), 오토세이브 상태를 반환합니다.

```json
{
  "total_count": 426,
  "korean_count": 339,
  "global_count": 87,
  "categories": {
    "글로벌 교육동향": 82,
    "초중등교육": 68,
    "교육행정·재정·자치": 49,
    "교권/안전": 40,
    "AI/디지털 교육": 38
  },
  "available_categories": [
    "AI/디지털 교육", "대입·수능·평가", "교육과정·수업", "고등교육·대학",
    "진로·직업·평생", "유아·돌봄·복지", "특수·다문화·포용", "교원·연수·인사",
    "교권/안전", "교육행정·재정·자치", "글로벌 교육동향", "초중등교육"
  ],
  "regions": { "전국/중앙": 94, "경기": 28, "서울": 24 },
  "region_metrics": {
    "전국/중앙": { "count": 94, "high_count": 21, "avg_impact": 64.2, "latest_at": "2026-12-14T06:40:00" },
    "대구": { "count": 18, "high_count": 4, "avg_impact": 58.5, "latest_at": "2026-12-14T05:10:00" }
  },
  "doc_types": {
    "press": 363,
    "research": 19,
    "media": 17,
    "legislation": 14,
    "academic": 10
  },
  "total_channels": 42,
  "autosave": {
    "enabled": true,
    "interval_minutes": 20,
    "next_run_at": "2026-12-14T07:20:00+00:00"
  }
}
```

---

## 7. 정책 동향 보고서 생성 및 조회

### `POST /api/reports/generate`

지정한 테마·기간·문서유형에 해당하는 최신 문서(최대 150건, 5건 미만 시 전체 최신 100건 보충)를 분석해 6대 챕터(Ⅰ~Ⅵ) 사실 기반 동향 보고서를 생성하고 `policy_reports`에 저장합니다. DB에 문서가 전혀 없으면 `409 Conflict`를 반환합니다.

#### 쿼리 파라미터
| 이름 | 타입 | 기본값 | 설명 |
| :--- | :--- | :--- | :--- |
| `theme` | `string` | `"전체 종합"` | 분석 테마 (12대 분야명 또는 자유 키워드) |
| `days_ago` | `integer` | `None` | 최근 N일 이내 문서로 범위 제한 (`1` ~ `3650`) |
| `doc_type` | `string` | `None` | 특정 데이터군으로 제한 (`press`, `research`, `media`, `legislation`, `academic`) |

#### 응답 예시 (`200 OK`)
```json
{
  "id": 17,
  "report_date": "2026-12-14",
  "title": "[AI/디지털 교육 · 최근 30일 교육정책 보고서] 2026-12-14",
  "content": "# 교육정책 동향 보고서 — AI/디지털 교육 · 최근 30일 (2026년 12월 14일)\n\n## Ⅰ. 요약\n...",
  "report_source": "rule",
  "created_at": "2026-12-14T07:00:00"
}
```

### `GET /api/reports`
생성된 모든 동향 보고서를 `created_at` 내림차순으로 반환합니다.

### `GET /api/reports/{report_id}`
특정 `report_id`의 보고서 상세 객체를 반환합니다. 존재하지 않으면 `404 Not Found`(`{"detail": "Report not found"}`)를 반환합니다.
