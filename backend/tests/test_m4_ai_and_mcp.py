"""
Milestone 4 (v3.0) 선택형 로컬 AI 코파일럿 및 MCP 서버 검증 스위트:
- 기본 AI_PROVIDER=none 시 외부/로컬 LLM 네트워크 호출 0건 (Zero API Key 완벽 준수)
- zero_ai_strict_mode=True 강제 사실 발췌 폴백 검증
- Ollama 로컬 서버 Mock 기반 연결 점검(/api/tags), 번역, 4요소 요약, 인용 강제 RAG 검증
- MCP 서버(backend/mcp_server.py) JSON-RPC 2.0 표준 메서드(initialize, ping, tools/list, tools/call 6개 도구, 오류코드 -32601) 전수 검증
"""

from __future__ import annotations

import json
import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

os.environ["KEPASS_DISABLE_SCHEDULER"] = "1"
BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient  # noqa: E402

from agents.llm_adapter import (  # noqa: E402
    answer_policy_rag,
    summarize_4pulse_with_local_ai,
    test_ai_connection as check_ai_connection,
    translate_policy_with_local_ai,
)
from main import app  # noqa: E402
from mcp_server import MCP_TOOLS, handle_mcp_request  # noqa: E402


class TestM4AiAndMcp(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_zero_ai_default_makes_zero_network_calls(self):
        with patch("agents.llm_adapter.requests.get") as m_get, patch("agents.llm_adapter.requests.post") as m_post:
            res = check_ai_connection("none", "http://127.0.0.1:11434")
            self.assertFalse(res["connected"])
            self.assertEqual(res["provider"], "none")
            m_get.assert_not_called()
            m_post.assert_not_called()

            # API /api/ai/ask 기본 모드: Zero-AI 사실 근거 발췌
            ask_res = self.client.post("/api/ai/ask", json={"question": "교육부 AI 디지털 정책은 무엇인가요?"})
            self.assertEqual(ask_res.status_code, 200)
            payload = ask_res.json()
            self.assertEqual(payload["mode"], "factual_extract")
            self.assertIn("citations", payload)
            m_get.assert_not_called()
            m_post.assert_not_called()

    def test_mocked_ollama_connection_translate_summarize_and_rag(self):
        mock_tags = MagicMock(status_code=200)
        mock_tags.json.return_value = {"models": [{"name": "qwen2.5:7b"}, {"name": "llama3.1:8b"}]}

        with patch("agents.llm_adapter.requests.get", return_value=mock_tags):
            conn = check_ai_connection("ollama", "http://127.0.0.1:11434")
            self.assertTrue(conn["connected"])
            self.assertIn("qwen2.5:7b", conn["models"])

        cfg_active = SimpleNamespace(
            provider="ollama",
            base_url="http://127.0.0.1:11434",
            model_name="qwen2.5:7b",
            api_key=None,
            enabled=True,
            zero_ai_strict_mode=False,
        )
        cfg_strict = SimpleNamespace(
            provider="ollama",
            base_url="http://127.0.0.1:11434",
            model_name="qwen2.5:7b",
            api_key=None,
            enabled=True,
            zero_ai_strict_mode=True,
        )
        en_doc = SimpleNamespace(
            id=100,
            title="OECD AI Guidance",
            translated_title=None,
            content="Principles for schools.",
            attachment_text="",
            source_name="OECD 교육국 (OECD)",
            region="국제기구",
        )

        # 번역 Mock
        mock_trans = MagicMock(status_code=200)
        mock_trans.raise_for_status.return_value = None
        mock_trans.json.return_value = {
            "message": {
                "content": json.dumps(
                    {"translated_title": "OECD AI 교육 가이드라인", "translated_content": "학교 현장 AI 활용 원칙입니다."},
                    ensure_ascii=False,
                )
            }
        }
        with patch("agents.llm_adapter.requests.post", return_value=mock_trans):
            tr = translate_policy_with_local_ai(en_doc, cfg_active)
            self.assertEqual(tr["translated_title"], "OECD AI 교육 가이드라인")
            self.assertIn("AI 활용", tr["translated_content"])

        # 4요소 요약 Mock
        mock_sum = MagicMock(status_code=200)
        mock_sum.raise_for_status.return_value = None
        mock_sum.json.return_value = {
            "message": {
                "content": "1. [추진 배경] AI 수업 확산\n2. [주요 지원] 교원 연수 지원\n3. [일정·예산] 2026년 9월\n4. [현장 시사점] 학교 적용"
            }
        }
        with patch("agents.llm_adapter.requests.post", return_value=mock_sum):
            sm = summarize_4pulse_with_local_ai(en_doc, cfg_active)
            self.assertIn("추진 배경", sm["summary_4pulse"])
            self.assertEqual(sm["source"], "local_llm")

        # 인용 강제 RAG Mock
        fake_doc = SimpleNamespace(
            id=101,
            title="교육부, AI 디지털교과서 단계적 도입 발표",
            translated_title="교육부, AI 디지털교과서 단계적 도입 발표",
            source_name="교육부",
            region="전국/중앙",
            published_at=None,
            summary_3lines="초3~4학년 수학·영어 우선 적용",
            content="교육부가 AI 디지털교과서를 단계적으로 도입합니다.",
            attachment_text="",
            url="https://www.moe.go.kr/101",
        )
        mock_rag = MagicMock(status_code=200)
        mock_rag.raise_for_status.return_value = None
        mock_rag.json.return_value = {
            "message": {"content": "교육부는 AI 디지털교과서를 단계적으로 도입할 예정입니다 [#101]."}
        }
        with patch("agents.llm_adapter.requests.post", return_value=mock_rag):
            rag = answer_policy_rag("AI 디지털교과서 도입 계획은?", [fake_doc], cfg_active)
            self.assertEqual(rag["mode"], "local_llm")
            self.assertIn("[#101]", rag["answer"])
            self.assertEqual(rag["citations"][0]["id"], 101)

        # strict_zero_ai=True면 provider='ollama'여도 외부 호출 차단
        with patch("agents.llm_adapter.requests.post") as m_post:
            rag_strict = answer_policy_rag("AI 디지털교과서 도입 계획은?", [fake_doc], cfg_strict)
            self.assertEqual(rag_strict["mode"], "factual_extract")
            m_post.assert_not_called()

    def test_mcp_server_jsonrpc_protocol_and_all_6_tools(self):
        # 1. initialize
        init_resp = handle_mcp_request({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
        self.assertEqual(init_resp["id"], 1)
        self.assertEqual(init_resp["result"]["serverInfo"]["name"], "k-epass-policy-intelligence")

        # 2. notification (id 없음 -> None 반환)
        notif_resp = handle_mcp_request({"jsonrpc": "2.0", "method": "notifications/initialized"})
        self.assertIsNone(notif_resp)

        # 3. ping
        ping_resp = handle_mcp_request({"jsonrpc": "2.0", "id": 2, "method": "ping"})
        self.assertEqual(ping_resp["result"], {})

        # 4. tools/list (정확히 6개 도구)
        list_resp = handle_mcp_request({"jsonrpc": "2.0", "id": 3, "method": "tools/list"})
        tools = list_resp["result"]["tools"]
        self.assertEqual(len(tools), 6)
        self.assertEqual(len(MCP_TOOLS), 6)

        # 5. tools/call — 6개 도구 전수 실행 검증
        search_resp = handle_mcp_request({
            "jsonrpc": "2.0",
            "id": 4,
            "method": "tools/call",
            "params": {"name": "search_policies", "arguments": {"query": "교육", "limit": 3}},
        })
        self.assertFalse(search_resp["result"]["isError"])
        search_data = json.loads(search_resp["result"]["content"][0]["text"])
        self.assertGreaterEqual(len(search_data["items"]), 1)
        sample_doc_id = search_data["items"][0]["id"]

        for req_id, tool_name, args in [
            (5, "get_policy_detail", {"doc_id": sample_doc_id}),
            (6, "get_burst_trends", {"top_n": 15}),
            (7, "compare_regions", {"regions": ["서울", "경기"]}),
            (8, "compare_global", {"domain": "AI/디지털 교육"}),
            (9, "generate_policy_brief", {"theme": "전체 종합", "limit": 20}),
        ]:
            resp = handle_mcp_request({
                "jsonrpc": "2.0",
                "id": req_id,
                "method": "tools/call",
                "params": {"name": tool_name, "arguments": args},
            })
            self.assertFalse(resp["result"]["isError"], f"Tool {tool_name} failed: {resp}")
            parsed = json.loads(resp["result"]["content"][0]["text"])
            self.assertIsInstance(parsed, dict)

        # 6. 알 수 없는 메서드 -> JSON-RPC -32601
        err_resp = handle_mcp_request({"jsonrpc": "2.0", "id": 10, "method": "nonexistent/method"})
        self.assertEqual(err_resp["error"]["code"], -32601)


if __name__ == "__main__":
    unittest.main()
