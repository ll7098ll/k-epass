# K-EPASS Local MCP Server 가이드 (v3.0)

**K-EPASS MCP Server (`backend/mcp_server.py`)**는 외부 AI 에이전트(Claude Desktop, Cursor, Gemini CLI, Google Antigravity 등)가 로컬 SQLite 교육정책 데이터베이스(42개 채널 · FTS5 전문 검색 · 비교분석 · 보고서 엔진)를 표준 **Model Context Protocol (JSON-RPC 2.0 over stdio)**으로 직접 호출할 수 있게 해주는 순수 Python stdlib 서버입니다.

- **외부 MCP SDK 무의존**: Python 표준 라이브러리 + K-EPASS 백엔드 모듈만으로 동작
- **로컬 퍼스트 보안**: 네트워크 포트를 열지 않으며 로컬 `education_policy.db`만 읽기 전용으로 조회
- **Zero API Key**: 별도 LLM API 키 없이 6개 교육정책 도구를 즉시 실행

---

## 1. 제공 도구 목록 (6 Tools)

| 도구명 | 설명 | 주요 입력 파라미터 |
| :--- | :--- | :--- |
| `search_policies` | SQLite FTS5 trigram 전문 검색 + 분야·지역·문서유형 다차원 필터링 | `query`, `category`, `region`, `doc_type`, `limit` |
| `get_policy_detail` | 단일 정책 문서 전문, 첨부 공문서(HWPX/PDF) 추출 본문, 예산/마감일, 유사 정책 Top 5 | `doc_id` (필수) |
| `get_burst_trends` | 최근 급상승 의제(Burst), 7일 스파크라인, 상위 키워드, 동시출현 연결축, 4대 시그널 | `category`, `region`, `top_n` |
| `compare_regions` | 전국 16개 시도교육청 + 교육부 × 11대 정책 확산 히트맵 및 최대 4개 지역 비교 | `regions`, `category`, `keyword` |
| `compare_global` | 동일 정책 실질 영역 기준 국내 vs 해외(11개국·OECD·UNESCO·arXiv) 대조 | `domain`, `keyword` |
| `generate_policy_brief` | 지정 주제·지역·문서유형 기반 6대 챕터(Ⅰ~Ⅵ) 사실 기반 마크다운 브리핑 생성 | `theme`, `region`, `doc_type`, `limit` |

---

## 2. 클라이언트 연동 설정 예시

### Claude Desktop / Cursor / Antigravity (`mcpServers`)

프로젝트 루트 경로를 본인 환경에 맞게 조정해 설정 파일에 추가합니다.

```json
{
  "mcpServers": {
    "k-epass": {
      "command": "python",
      "args": ["c:/Users/User/Desktop/antigravity/교육정책/backend/mcp_server.py"]
    }
  }
}
```

> Windows 가상환경(`.venv`)을 사용할 경우 `"command"`에 `".venv/Scripts/python.exe"` 절대 경로를 지정하면 모든 의존성(`sqlalchemy`, `pypdf` 등)이 자동으로 로드됩니다.

---

## 3. 수동 동작 점검 (CLI)

터미널에서 NDJSON 요청을 파이프로 전달해 프로토콜 응답을 즉시 검증할 수 있습니다.

```bash
echo '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | python backend/mcp_server.py
```

정상 응답 시 `k-epass-policy-intelligence` v3.0.0의 6개 도구 스키마가 JSON-RPC 2.0 형식으로 출력됩니다.
