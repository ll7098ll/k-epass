"""
K-EPASS v3.5 3대 핵심 고도화 종합 검증 스위트:
1. 원문·첨부 전문 수집 파이프라인 (.hwpx 표 보존, .docx, .hwp, SSRF 가드, Google News 디코딩, gov.uk API, 언론 발췌 상한, 비우회 페이월 감지)
2. 정책 중심 키워드 엔진 (5대 패싯 온톨로지, policy vs broad 모드, Tier-2 복합어 마이닝, 첨부 전문 추출, PMI, /api/keywords/taxonomy)
3. 차세대 보고서 스튜디오 (5종 템플릿, 섹션 커스텀, 필터 무결성, 보관함 실무 메모, 로컬 AI 선택 보강, 결재란/하이퍼링크/HTML 내보내기)
4. 정적 스냅샷(taxonomy.json) 및 MCP 6개 도구 하위 호환성
"""

from __future__ import annotations

import base64
import datetime
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

os.environ["KEPASS_DISABLE_SCHEDULER"] = "1"
BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from docx import Document as DocxDocument  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from agents.keyword_engine import (  # noqa: E402
    analyze_keyword_landscape,
    export_taxonomy_payload,
    extract_policy_keywords,
)
from agents.report_agent import REPORT_TEMPLATES, ReportAgent, SOURCE_HYBRID_LLM, SOURCE_RULE  # noqa: E402
from export_static_site import export_static_snapshot  # noqa: E402
from exporters.doc_exporter import (  # noqa: E402
    export_report_to_docx_bytes,
    export_report_to_html_bytes,
    export_report_to_hwpx_bytes,
)
from main import app  # noqa: E402
from mcp_server import MCP_TOOLS, handle_mcp_request  # noqa: E402
from parsers.article_fetcher import (  # noqa: E402
    MEDIA_EXCERPT_MAX_CHARS,
    _decode_legacy_google_news_token,
    extract_attachment_links_from_html,
    fetch_full_article,
    is_safe_public_url,
)
from parsers.attachment_parser import (  # noqa: E402
    extract_text_from_docx_bytes,
    extract_text_from_hwp_bytes,
    extract_text_from_hwpx_bytes,
)


def _sample_docs() -> list[SimpleNamespace]:
    now = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
    return [
        SimpleNamespace(
            id=9001,
            title="교육부, 2026 늘봄학교 전면 확대 및 유보통합 추진 기본계획 발표",
            translated_title=None,
            content="교육부는 초등학교 늘봄학교 프로그램 확대와 유보통합 지방교육재정교부금 500억원 지원 방안을 확정했다. 2026년 3월 1일 전면 시행한다.",
            attachment_text="세부 추진 과제: 학교안전공제법 개정안 검토 및 기초학력보장기본계획 연계 운영.",
            source_name="교육부",
            region="전국/중앙",
            category="유아·돌봄·복지",
            secondary_categories="교육행정·재정·자치",
            doc_type="press",
            school_level="초등",
            impact_level="HIGH",
            impact_score=92,
            budget_text="500억원",
            deadline_date="2026-03-01",
            summary_3lines="늘봄학교 전국 확대 및 500억원 교부금 지원\n2026년 3월 1일 전면 시행",
            keywords="늘봄학교, 유보통합, 지방교육재정교부금",
            content_status="full",
            attachment_parse_status="parsed",
            lang="ko",
            published_at=now - datetime.timedelta(days=1),
            url="https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=294&boardSeq=9001",
            canonical_url="https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=294&boardSeq=9001",
        ),
        SimpleNamespace(
            id=9002,
            title="서울시교육청, AI 디지털교과서 교원연수 및 고교학점제 안착 지원",
            translated_title=None,
            content="서울시교육청은 고교학점제 도입과 AI 디지털교과서 현장 안착을 위해 교원연수 120억원을 편성했다.",
            attachment_text="",
            source_name="서울시교육청",
            region="서울",
            category="AI/디지털 교육",
            secondary_categories="교육과정·수업",
            doc_type="press",
            school_level="중고등",
            impact_level="HIGH",
            impact_score=84,
            budget_text="120억원",
            deadline_date="2026-05-15",
            summary_3lines="AI 디지털교과서 및 고교학점제 연수 120억원 투입",
            keywords="AI 디지털교과서, 고교학점제, 교원연수",
            content_status="full",
            attachment_parse_status="none",
            lang="ko",
            published_at=now - datetime.timedelta(days=2),
            url="https://enews.sen.go.kr/news/view.do?bbsSn=9002",
            canonical_url="https://enews.sen.go.kr/news/view.do?bbsSn=9002",
        ),
        SimpleNamespace(
            id=9003,
            title="OECD Education Policy Outlook: AI Literacy and Teacher Workforce Reform",
            translated_title="OECD 교육정책 전망: AI 리터러시와 교원 역량 개혁",
            content="OECD reports emphasize AI literacy in K-12 curriculum and sustainable teacher workforce pipelines across member countries.",
            attachment_text="",
            source_name="OECD 교육국",
            region="국제기구/OECD",
            category="글로벌 교육동향",
            secondary_categories="AI/디지털 교육, 교원·연수·인사",
            doc_type="academic",
            school_level="전체",
            impact_level="MEDIUM",
            impact_score=68,
            budget_text=None,
            deadline_date=None,
            summary_3lines="OECD AI 리터러시 및 교원 정책 국제 비교 보고서",
            keywords="OECD, AI, Teacher Policy",
            content_status="full",
            attachment_parse_status="none",
            lang="en",
            published_at=now - datetime.timedelta(days=3),
            url="https://www.oecd.org/education/outlook-2026",
            canonical_url="https://www.oecd.org/education/outlook-2026",
        ),
    ]


class TestV35Upgrades(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    # ------------------------------------------------------------------
    # Pillar 1: 원문·첨부 전문 파이프라인
    # ------------------------------------------------------------------
    def test_ssrf_guard_and_legacy_google_news_decode(self):
        self.assertFalse(is_safe_public_url("http://127.0.0.1:8000/test", resolve_dns=False))
        self.assertFalse(is_safe_public_url("http://localhost/admin", resolve_dns=False))
        self.assertFalse(is_safe_public_url("http://169.254.169.254/latest/meta-data", resolve_dns=False))
        self.assertFalse(is_safe_public_url("file:///etc/passwd", resolve_dns=False))
        self.assertTrue(is_safe_public_url("https://www.moe.go.kr/main.do", resolve_dns=False))

        # 구형 Google News base64 토큰 디코딩
        payload = b"\x08\x13\x22\x2bhttps://www.hangyo.com/news/article.html?no=123\xd2\x01\x00"
        token = base64.urlsafe_b64encode(payload).decode("ascii").rstrip("=")
        gnews_url = f"https://news.google.com/rss/articles/{token}?oc=5"
        self.assertEqual(
            _decode_legacy_google_news_token(gnews_url),
            "https://www.hangyo.com/news/article.html?no=123",
        )

    def test_attachment_link_extractor_prioritizes_hwpx_and_parses_egov_onclick(self):
        html = """
        <html><body>
          <a href="/upload/photo.jpg">포스터.jpg</a>
          <a href="javascript:void(0);" onclick="fn_egov_downFile('FILE_0001','0')">보도자료_원문.hwpx</a>
          <a href="/cmm/fms/FileDown.do?atchFileId=FILE_0002">참고자료.pdf</a>
        </body></html>
        """
        att_url, att_name = extract_attachment_links_from_html(
            html, "https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=294&boardSeq=1"
        )
        self.assertIsNotNone(att_url)
        self.assertIn("atchFileId=FILE_0001", att_url)
        self.assertIn("hwpx", (att_name or "").lower())

    def test_docx_and_hwpx_table_extraction_and_hwp_invalid_safety(self):
        # DOCX 라운드트립 추출 검증
        docx_bytes = export_report_to_docx_bytes(
            "테스트 공문서",
            "2026-12-20",
            "## Ⅰ. 요약\n| 정책 분야 | 예산 |\n| :--- | :--- |\n| 늘봄학교 | 500억원 |\n",
        )
        extracted_docx = extract_text_from_docx_bytes(docx_bytes)
        self.assertIn("늘봄학교", extracted_docx)
        self.assertIn("500억원", extracted_docx)

        # HWPX 표 행 보존 추출 검증
        hwpx_bytes = export_report_to_hwpx_bytes(
            "테스트 한글 공문서",
            "2026-12-20",
            "## Ⅰ. 요약\n| 항목 | 수치 |\n| :--- | :--- |\n| 지방교육재정교부금 | 72조원 |\n",
        )
        extracted_hwpx = extract_text_from_hwpx_bytes(hwpx_bytes)
        self.assertIn("지방교육재정교부금", extracted_hwpx)
        self.assertIn("72조원", extracted_hwpx)

        # 손상된/비-OLE 바이트에 대한 HWP 파서 안전 예외 검증
        with self.assertRaises(ValueError):
            extract_text_from_hwp_bytes(b"not an ole2 file")

    @patch("parsers.article_fetcher.is_host_resolving_to_public_ip", return_value=True)
    @patch("parsers.article_fetcher.requests.get")
    def test_fetch_full_article_media_excerpt_cap_paywall_and_gov_uk(self, mock_get, _mock_dns):
        # 1. 민간 교육언론 발췌 상한(1,200자) 준수 검증
        long_para = "교육부 늘봄학교 확대 및 유보통합 추진 계획이 전국 초등학교 현장에서 본격 시행되고 있다. " * 60
        media_resp = MagicMock()
        media_resp.status_code = 200
        media_resp.url = "https://www.hangyo.com/news/article.html?no=555"
        media_resp.headers = {"Content-Type": "text/html; charset=utf-8"}
        media_resp.encoding = "utf-8"
        media_resp.iter_content.return_value = [f"<html><body><article><p>{long_para}</p></article></body></html>".encode("utf-8")]
        media_resp.__enter__.return_value = media_resp
        mock_get.return_value = media_resp

        res_media = fetch_full_article("https://www.hangyo.com/news/article.html?no=555", doc_type="media")
        self.assertEqual(res_media["status"], "partial")
        self.assertEqual(res_media["content_source"], "media_excerpt")
        self.assertLessEqual(len(res_media["content"]), MEDIA_EXCERPT_MAX_CHARS + 80)

        # 2. 페이월/봇차단 비우회 검증
        pw_resp = MagicMock()
        pw_resp.status_code = 200
        pw_resp.url = "https://example.org/locked"
        pw_resp.headers = {"Content-Type": "text/html; charset=utf-8"}
        pw_resp.encoding = "utf-8"
        pw_resp.iter_content.return_value = [b"<html><body><div>Attention Required! | Cloudflare - Verify you are human</div></body></html>"]
        pw_resp.__enter__.return_value = pw_resp
        mock_get.return_value = pw_resp

        res_pw = fetch_full_article("https://example.org/locked", doc_type="press")
        self.assertEqual(res_pw["status"], "stub")
        self.assertEqual(res_pw["content"], "")

        # 3. 영국 gov.uk Content API 직접 JSON 원문 추출 검증
        uk_resp = MagicMock()
        uk_resp.status_code = 200
        uk_resp.json.return_value = {
            "description": "National curriculum review guidance for schools in England.",
            "public_updated_at": "2026-12-10T10:00:00Z",
            "details": {
                "body": "<p>" + ("The Department for Education sets out statutory reforms for primary assessment and teacher retention. " * 6) + "</p>"
            },
        }
        mock_get.return_value = uk_resp

        res_uk = fetch_full_article("https://www.gov.uk/government/news/curriculum-reform", doc_type="press")
        self.assertEqual(res_uk["status"], "full")
        self.assertEqual(res_uk["content_source"], "api_full")
        self.assertIn("Department for Education", res_uk["content"])

    # ------------------------------------------------------------------
    # Pillar 2: 정책 중심 키워드 분석
    # ------------------------------------------------------------------
    def test_policy_centric_keywords_facets_and_attachment_mining(self):
        kws = extract_policy_keywords(
            "경북교육소식, 늘봄학교 우수사례 나눔 한마당 개최 추진 만든다",
            content="중부매일 취재에 따르면 학교안전공제법 개정과 기초학력보장기본계획 연계가 논의됐다.",
            attachment_text="지방교육재정교부금 500억원 지원 및 유보통합 시범사업",
            category="유아·돌봄·복지",
            lang="ko",
            max_keywords=8,
            keyword_mode="policy",
            allow_category_fallback=False,
        )
        self.assertIn("늘봄학교", kws)
        self.assertIn("지방교육재정교부금", kws)
        self.assertTrue(any(k in kws for k in ("학교안전공제법", "기초학력보장기본계획", "유보통합")))
        for noise in ("개최", "추진", "만든다", "중부매일", "경북교육소식", "한마당"):
            self.assertNotIn(noise, kws)

        # 5대 패싯 분포 및 패싯 필터 검증
        docs = _sample_docs()
        res_all = analyze_keyword_landscape(docs, top_n=30, min_edge=1, keyword_mode="policy")
        self.assertEqual(res_all["keyword_mode"], "policy")
        self.assertEqual(len(res_all["facet_distribution"]), 5)
        self.assertTrue(all("facet" in n and "facet_label" in n for n in res_all["network"]["nodes"]))
        if res_all["network"]["edges"]:
            self.assertIn("pmi", res_all["network"]["edges"][0])

        res_law = analyze_keyword_landscape(docs, top_n=30, min_edge=1, keyword_mode="policy", facet="law")
        for node in res_law["network"]["nodes"]:
            self.assertEqual(node["facet"], "law")

        # 온톨로지 API 검증
        tax = export_taxonomy_payload()
        self.assertEqual(len(tax["facets"]), 5)
        self.assertGreater(len(tax["keyword_facets"]), 100)

        api_tax = self.client.get("/api/keywords/taxonomy")
        self.assertEqual(api_tax.status_code, 200)
        self.assertEqual(len(api_tax.json()["facets"]), 5)

        api_ins = self.client.get("/api/analytics/insights?keyword_mode=policy&facet=program&top_n=25")
        self.assertEqual(api_ins.status_code, 200)
        ins_data = api_ins.json()
        self.assertEqual(ins_data["keyword_mode"], "policy")
        self.assertEqual(ins_data["active_facet"], "program")
        self.assertEqual(len(ins_data["facet_distribution"]), 5)

    # ------------------------------------------------------------------
    # Pillar 3: 차세대 보고서 스튜디오 & 내보내기
    # ------------------------------------------------------------------
    def test_five_report_templates_workspace_memos_and_local_ai_opt_in(self):
        agent = ReportAgent()
        docs = _sample_docs()
        memos = {
            9001: {
                "status": "applied",
                "memo": "본청 2026년 1학기 늘봄학교 운영 계획에 즉시 반영 완료",
                "tags": "핵심과제, 예산",
                "collection_name": "중점 검토",
            }
        }

        self.assertEqual(len(REPORT_TEMPLATES), 5)
        for tpl in ("executive", "issue_deep_dive", "comparative", "one_page_brief", "workspace_review"):
            md, src, meta = agent.generate_report_bundle(
                docs,
                theme="늘봄·디지털 정책",
                template=tpl,
                workspace_memos=memos,
                focus_keyword="늘봄학교",
            )
            self.assertEqual(src, SOURCE_RULE)
            self.assertIn("교육정책 동향 보고서", md)
            self.assertEqual(meta["template_type"], tpl)
            self.assertEqual(meta["total_docs"], 3)
            self.assertGreaterEqual(meta["fulltext_count"], 3)
            self.assertEqual(meta["budget_count"], 2)
            self.assertEqual(meta["deadline_count"], 2)
            if tpl == "issue_deep_dive":
                self.assertIn("정책 생애주기 5단계 추이", md)
            elif tpl == "comparative":
                self.assertIn("전국 시도교육청 확산 · 비교", md)
                self.assertIn("국내 vs 해외 교육정책 대조 벤치마킹", md)
            elif tpl == "workspace_review":
                self.assertIn("본청 2026년 1학기 늘봄학교 운영 계획에 즉시 반영 완료", md)

        # 선택형 로컬 AI 보강(모킹)
        fake_cfg = SimpleNamespace(
            enabled=True,
            zero_ai_strict_mode=False,
            provider="ollama",
            base_url="http://127.0.0.1:11434",
            model_name="qwen2.5:7b",
            api_key=None,
        )
        with patch("agents.llm_adapter._chat_complete", return_value="### 1. 핵심 정책 시사점\n- 늘봄학교와 유보통합 예산 연계가 핵심입니다 `[#9001]`."):
            md_ai, src_ai, meta_ai = agent.generate_report_bundle(
                docs,
                theme="늘봄·AI",
                template="one_page_brief",
                ai_config=fake_cfg,
                use_local_ai=True,
            )
            self.assertEqual(src_ai, SOURCE_HYBRID_LLM)
            self.assertTrue(meta_ai["ai_enhanced"])
            self.assertIn("로컬 AI 보조", md_ai)
            self.assertIn("[#9001]", md_ai)

    def test_report_studio_api_filter_fidelity_and_exporters(self):
        # 1. 템플릿 메타데이터 API
        tpl_res = self.client.get("/api/reports/templates")
        self.assertEqual(tpl_res.status_code, 200)
        self.assertEqual(len(tpl_res.json()["templates"]), 5)

        # 2. 존재하지 않는 키워드 필터 시 무음 전체 덮어쓰기 대신 404 반환 검증
        miss_res = self.client.post("/api/reports/generate?keyword=__ABSOLUTELY_NO_MATCH_9999__")
        self.assertEqual(miss_res.status_code, 404)

        # 3. 1건 문서 지정 보고서 + HTML/결재란 내보내기
        docs = self.client.get("/api/documents?limit=2").json()
        self.assertGreaterEqual(len(docs), 1)
        doc_ids = ",".join(str(d["id"]) for d in docs)

        created_id = None
        try:
            gen = self.client.post(
                f"/api/reports/generate?theme=심층검증&template=issue_deep_dive&doc_ids={doc_ids}"
            )
            self.assertEqual(gen.status_code, 200)
            rep = gen.json()
            created_id = rep["id"]
            self.assertEqual(rep["template_type"], "issue_deep_dive")
            self.assertEqual(rep["meta"]["total_docs"], len(docs))

            # HTML + 결재란 내보내기
            exp_html = self.client.get(f"/api/reports/{created_id}/export?format=html&approval_box=true")
            self.assertEqual(exp_html.status_code, 200)
            self.assertIn("text/html", exp_html.headers.get("content-type", ""))
            html_body = exp_html.content.decode("utf-8")
            self.assertIn("결재", html_body)
            self.assertIn("기안", html_body)

            # DOCX 결재란 + 하이퍼링크 포함 검증
            docx_raw = export_report_to_docx_bytes(
                rep["title"], rep["report_date"], rep["content"], include_approval_box=True
            )
            ddoc = DocxDocument(io.BytesIO(docx_raw))
            self.assertEqual(ddoc.tables[0].cell(0, 0).text.strip(), "결재")

            # HWPX 결재란 포함 검증
            hwpx_raw = export_report_to_hwpx_bytes(
                rep["title"], rep["report_date"], rep["content"], include_approval_box=True
            )
            self.assertIn("결재", extract_text_from_hwpx_bytes(hwpx_raw))
        finally:
            if created_id is not None:
                self.client.delete(f"/api/reports/{created_id}")

    # ------------------------------------------------------------------
    # Pillar 4: 정적 스냅샷(taxonomy.json) & MCP 6개 도구 호환성
    # ------------------------------------------------------------------
    def test_static_export_writes_taxonomy_and_mcp_preserves_6_tools(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            summary = export_static_snapshot(output_dir=tmpdir, collect=False, refresh_report=False)
            self.assertIn("taxonomy.json", summary["files"])
            tax_path = Path(tmpdir) / "taxonomy.json"
            self.assertTrue(tax_path.exists())
            tax_data = json.loads(tax_path.read_text(encoding="utf-8"))
            self.assertEqual(len(tax_data["facets"]), 5)

            stats_data = json.loads((Path(tmpdir) / "stats.json").read_text(encoding="utf-8"))
            self.assertIn("fulltext_count", stats_data)

        # MCP 도구 수 6개 엄수 + 신규 파라미터 동작 확인
        self.assertEqual(len(MCP_TOOLS), 6)
        resp = handle_mcp_request(
            {
                "jsonrpc": "2.0",
                "id": 99,
                "method": "tools/call",
                "params": {"name": "get_burst_trends", "arguments": {"keyword_mode": "policy", "top_n": 15}},
            }
        )
        self.assertIsNotNone(resp)
        self.assertFalse(resp["result"]["isError"])
        payload = json.loads(resp["result"]["content"][0]["text"])
        self.assertEqual(payload["keyword_mode"], "policy")
        self.assertIn("facet_distribution", payload)


if __name__ == "__main__":
    unittest.main()
