"""
Milestone 3 (v2.8) 실무 워크벤치 · 공문서 네이티브 내보내기 · 워치리스트 · Open API 검증 스위트:
- 네이티브 HWPX (OWPML ZIP+XML) 생성 & 왕복 파싱 무결성 검증
- 네이티브 DOCX (python-docx) 생성 & 재로드 테이블/제목 무결성 검증
- 보고서 다중 포맷 다운로드 (/api/reports/{id}/export?format=hwpx|docx|md) & doc_ids/수정 CRUD
- SQLite 워크스페이스 컬렉션·북마크·검토메모 CRUD (테스트 종료 시 생성 레코드 완벽 정리)
- 워치리스트 규칙 매칭, Webhook SSRF 차단, 맞춤 RSS 2.0 XML 유효성, 정책 캘린더 API
- 선택형 Open API 스크레이퍼 (국회 의안·법제처): 키 미설정 시 안전 빈 목록, mock_mode 정상 동작
"""

from __future__ import annotations

import io
import os
import sys
import unittest
import xml.etree.ElementTree as ET
import zipfile
from types import SimpleNamespace

os.environ["KEPASS_DISABLE_SCHEDULER"] = "1"
BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from docx import Document as DocxDocument  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from agents.watch_engine import build_rss_xml, evaluate_watch_rule, is_safe_webhook_url  # noqa: E402
from exporters.doc_exporter import (  # noqa: E402
    export_report_to_docx_bytes,
    export_report_to_hwpx_bytes,
)
from main import app  # noqa: E402
from parsers.attachment_parser import extract_text_from_hwpx_bytes  # noqa: E402
from scrapers.open_api_scrapers import (  # noqa: E402
    LawGoKrNoticeScraper,
    OpenAssemblyEducationScraper,
)

SAMPLE_REPORT_MD = """# 교육정책 동향 보고서 — AI/디지털 교육 (2026년 12월 16일)

> **핵심 요약**: 전국 16개 시도교육청에서 AI 디지털교과서 연수가 집중 추진 중입니다.

## Ⅰ. 요약 및 시그널
- **[#1] 교육부** AI 디지털교과서 전면 도입 종합계획 [원문](https://www.moe.go.kr/test)

## Ⅱ. 분야별 현황
| 정책 분야 | 건수 | 비중 |
| :--- | :--- | :--- |
| AI/디지털 교육 | 24건 | 31.2% |
| 유아·돌봄·복지 | 15건 | 19.5% |
"""


class TestM3WorkbenchAndExport(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_native_hwpx_export_and_roundtrip_parse(self):
        raw = export_report_to_hwpx_bytes(
            title="[AI/디지털 교육 정책 보고서] 2026-12-16",
            report_date="2026-12-16",
            markdown_content=SAMPLE_REPORT_MD,
        )
        self.assertGreater(len(raw), 1000)

        # 1. ZIP 패키지 필수 엔트리 및 비압축 mimetype 검증
        with zipfile.ZipFile(io.BytesIO(raw), "r") as zf:
            names = set(zf.namelist())
            for req in (
                "mimetype",
                "version.xml",
                "META-INF/container.xml",
                "Contents/content.hpf",
                "Contents/header.xml",
                "Contents/section0.xml",
            ):
                self.assertIn(req, names)
            mime_info = zf.getinfo("mimetype")
            self.assertEqual(mime_info.compress_type, zipfile.ZIP_STORED)
            self.assertEqual(zf.read("mimetype").decode("utf-8"), "application/hwp+zip")

            # 모든 XML 파일 Well-formed 검증
            for xml_name in (
                "version.xml",
                "META-INF/container.xml",
                "Contents/content.hpf",
                "Contents/header.xml",
                "Contents/section0.xml",
            ):
                ET.fromstring(zf.read(xml_name))

            sec_xml = zf.read("Contents/section0.xml").decode("utf-8")
            self.assertIn("<hp:tbl", sec_xml)

        # 2. M1 HWPX 파서로 왕복 텍스트 추출 검증
        extracted = extract_text_from_hwpx_bytes(raw)
        self.assertIn("AI 디지털교과서", extracted)
        self.assertIn("31.2%", extracted)

    def test_native_docx_export_and_reload(self):
        raw = export_report_to_docx_bytes(
            title="[AI/디지털 교육 정책 보고서] 2026-12-16",
            report_date="2026-12-16",
            markdown_content=SAMPLE_REPORT_MD,
        )
        self.assertGreater(len(raw), 5000)
        doc = DocxDocument(io.BytesIO(raw))
        all_text = "\n".join(p.text for p in doc.paragraphs)
        self.assertIn("AI 디지털교과서", all_text)
        self.assertGreaterEqual(len(doc.tables), 1)
        self.assertEqual(doc.tables[0].cell(0, 0).text.strip(), "정책 분야")

    def test_report_export_and_edit_lifecycle(self):
        docs = self.client.get("/api/documents?limit=3").json()
        self.assertGreaterEqual(len(docs), 1)
        doc_ids = ",".join(str(d["id"]) for d in docs)

        created_id = None
        try:
            gen = self.client.post(f"/api/reports/generate?theme=테스트맞춤브리핑&doc_ids={doc_ids}")
            self.assertEqual(gen.status_code, 200)
            rep = gen.json()
            created_id = rep["id"]
            self.assertIn("테스트맞춤브리핑", rep["title"])

            # PATCH 수정
            patch_res = self.client.patch(
                f"/api/reports/{created_id}",
                json={"title": "[수정됨] 테스트 브리핑", "content": SAMPLE_REPORT_MD},
            )
            self.assertEqual(patch_res.status_code, 200)
            self.assertEqual(patch_res.json()["title"], "[수정됨] 테스트 브리핑")

            # HWPX / DOCX / MD 내보내기
            for fmt, expected_ct in (
                ("hwpx", "application/hwp+zip"),
                ("docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
                ("md", "text/markdown"),
            ):
                exp = self.client.get(f"/api/reports/{created_id}/export?format={fmt}")
                self.assertEqual(exp.status_code, 200)
                self.assertIn(expected_ct, exp.headers.get("content-type", ""))
                self.assertGreater(len(exp.content), 100)
        finally:
            if created_id is not None:
                self.client.delete(f"/api/reports/{created_id}")

    def test_workspace_collections_and_bookmarks_crud(self):
        docs = self.client.get("/api/documents?limit=1").json()
        self.assertGreaterEqual(len(docs), 1)
        doc_id = docs[0]["id"]

        created_col_id = None
        try:
            col_res = self.client.post(
                "/api/workspace/collections",
                json={"name": "__TEST_COL__", "color": "#2563eb", "description": "임시 검증 폴더"},
            )
            self.assertEqual(col_res.status_code, 200)
            created_col_id = col_res.json()["id"]

            bm_res = self.client.post(
                "/api/workspace/bookmarks",
                json={"doc_id": doc_id, "collection_id": created_col_id, "status": "reviewing", "memo": "단위 테스트 메모"},
            )
            self.assertEqual(bm_res.status_code, 200)
            self.assertEqual(bm_res.json()["workspace"]["memo"], "단위 테스트 메모")

            list_res = self.client.get(f"/api/workspace/bookmarks?collection_id={created_col_id}")
            self.assertEqual(list_res.status_code, 200)
            self.assertTrue(any(item["id"] == doc_id for item in list_res.json()))
        finally:
            self.client.delete(f"/api/workspace/bookmarks/{doc_id}")
            if created_col_id is not None:
                self.client.delete(f"/api/workspace/collections/{created_col_id}")

    def test_watch_engine_ssrf_rss_and_calendar(self):
        # SSRF 안전성 검증
        self.assertFalse(is_safe_webhook_url("http://127.0.0.1:8000/hook"))
        self.assertFalse(is_safe_webhook_url("https://127.0.0.1/hook"))
        self.assertFalse(is_safe_webhook_url("https://localhost/hook"))
        self.assertFalse(is_safe_webhook_url("https://192.168.0.1/hook"))
        self.assertFalse(is_safe_webhook_url("https://169.254.169.254/latest/meta-data"))
        self.assertTrue(is_safe_webhook_url("https://hooks.slack.com/services/T00/B00/XXX"))

        # 규칙 매칭 검증
        doc = SimpleNamespace(
            title="교육부, 늘봄학교 예산 500억 확대",
            translated_title="교육부, 늘봄학교 예산 500억 확대",
            content="전 초등학교 대상",
            attachment_text="",
            keywords="늘봄학교, 예산",
            source_name="교육부",
            category="유아·돌봄·복지",
            secondary_categories="",
            region="전국/중앙",
            doc_type="press",
            impact_level="HIGH",
        )
        rule_hit = SimpleNamespace(
            enabled=True, category="유아·돌봄·복지", region="전체", doc_type="전체", impact_level="HIGH", keywords="늘봄학교"
        )
        rule_miss = SimpleNamespace(
            enabled=True, category="AI/디지털 교육", region="전체", doc_type="전체", impact_level="전체", keywords="수능"
        )
        self.assertIsNotNone(evaluate_watch_rule(doc, rule_hit))
        self.assertIsNone(evaluate_watch_rule(doc, rule_miss))

        # Watch Rule CRUD + Cleanup
        rule_id = None
        try:
            r_create = self.client.post(
                "/api/watch/rules",
                json={"name": "__TEST_WATCH__", "keywords": "늘봄학교", "category": "전체", "region": "전체"},
            )
            self.assertEqual(r_create.status_code, 200)
            rule_id = r_create.json()["id"]
            self.assertEqual(r_create.json()["name"], "__TEST_WATCH__")
        finally:
            if rule_id is not None:
                self.client.delete(f"/api/watch/rules/{rule_id}")

        # RSS 2.0 XML 검증
        rss_res = self.client.get("/api/rss?limit=10")
        self.assertEqual(rss_res.status_code, 200)
        self.assertIn("application/rss+xml", rss_res.headers.get("content-type", ""))
        root = ET.fromstring(rss_res.content)
        self.assertEqual(root.tag, "rss")

        # 캘린더 API 검증
        cal_res = self.client.get("/api/calendar?days_window=120")
        self.assertEqual(cal_res.status_code, 200)
        self.assertIn("events", cal_res.json())

        # 단위 RSS 빌더
        xml_str = build_rss_xml([], feed_title="테스트 피드")
        self.assertIn('<rss version="2.0">', xml_str)

    def test_optional_openapi_scrapers(self):
        # 키 미설정 시 네트워크 오류 없이 빈 리스트 반환
        prev_assm = os.environ.pop("OPEN_ASSEMBLY_API_KEY", None)
        prev_law = os.environ.pop("LAW_GO_KR_OC", None)
        try:
            s1 = OpenAssemblyEducationScraper(mock_mode=False)
            s2 = LawGoKrNoticeScraper(mock_mode=False)
            self.assertEqual(s1.fetch_latest(), [])
            self.assertEqual(s2.fetch_latest(), [])

            # mock_mode는 결정론적 테스트 샘플 반환
            self.assertGreaterEqual(len(OpenAssemblyEducationScraper(mock_mode=True).fetch_latest()), 1)
            self.assertGreaterEqual(len(LawGoKrNoticeScraper(mock_mode=True).fetch_latest()), 1)
        finally:
            if prev_assm is not None:
                os.environ["OPEN_ASSEMBLY_API_KEY"] = prev_assm
            if prev_law is not None:
                os.environ["LAW_GO_KR_OC"] = prev_law


if __name__ == "__main__":
    unittest.main()
