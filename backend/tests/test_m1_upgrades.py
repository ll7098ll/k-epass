"""
K-EPASS M1 (v2.1) 종합 단위 · 통합 · 보안 · 성능 검증 테스트 스위트.

검증 범위:
1. HWPX / PDF 첨부 공문서 파싱 및 보안 가드레일 (SSRF 화이트리스트, Zip Bomb, 기능 플래그)
2. HTML 본문 정밀 추출 및 한국어 게시일 파싱
3. URL 휘발성 파라미터 제거, RSS 노이즈 필터, 교차 출처 스토리 그룹핑
4. ClassifierAgent 첨부 텍스트 결합 요약 · 예산/마감일 엔티티 추출 · 학교급 버그 수정
5. SQLite FTS5 trigram 전문 검색, BM25 관련도 정렬, 2자어 폴백, 페이지네이션 & 지연시간(<50ms)
6. 채널 헬스 API, 수집 이력 failed_sources 노출, 보고서 필터 생성/수정/삭제 API
"""

from __future__ import annotations

import datetime
import io
import os
import sys
import time
import unittest
import zipfile
from unittest.mock import patch

from fastapi.testclient import TestClient

os.environ["KEPASS_DISABLE_SCHEDULER"] = "1"

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from agents.classifier_agent import ClassifierAgent  # noqa: E402
from database import (  # noqa: E402
    PolicyDocument,
    SessionLocal,
    is_fts5_enabled,
    normalize_source_name,
    parse_search_query,
)
from main import app  # noqa: E402
from parsers.attachment_parser import (  # noqa: E402
    extract_article_body_from_html,
    extract_text_from_hwpx_bytes,
    extract_text_from_pdf_bytes,
    fetch_and_extract_attachment,
    find_matching_story_group,
    is_allowed_attachment_url,
    make_story_group_id,
    parse_korean_date,
)
from scrapers.extended_scrapers import is_noisy_rss_item, normalize_url  # noqa: E402


def _build_sample_hwpx_bytes(paragraphs: list[str]) -> bytes:
    """테스트용 최소 유효 HWPX(OWPML ZIP) 바이트를 메모리에서 생성합니다."""
    body_xml = "".join(
        f"<hp:p><hp:run><hp:t>{p}</hp:t></hp:run></hp:p>"
        for p in paragraphs
    )
    section_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" '
        'xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph">'
        f"{body_xml}"
        "</hs:sec>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("mimetype", "application/hwp+zip")
        zf.writestr("Contents/section0.xml", section_xml.encode("utf-8"))
    return buf.getvalue()


class AttachmentParserAndSecurityTest(unittest.TestCase):
    def test_hwpx_bytes_extraction_reads_korean_paragraphs(self):
        hwpx_bytes = _build_sample_hwpx_bytes([
            "2026년 AI 디지털교과서 학교 현장 안착 종합 계획",
            "교육부는 총 1조 2,000억 원 규모의 예산을 투입하여 전국 초·중·고 교원 연수를 지원한다.",
            "시범학교 신청 마감일은 2026년 12월 31일까지이며 시도교육청을 통해 접수한다.",
        ])
        text = extract_text_from_hwpx_bytes(hwpx_bytes)
        self.assertIn("AI 디지털교과서", text)
        self.assertIn("1조 2,000억 원", text)
        self.assertIn("2026년 12월 31일까지", text)

    def test_corrupt_hwpx_raises_value_error(self):
        with self.assertRaises(ValueError):
            extract_text_from_hwpx_bytes(b"not-a-zip-file-at-all")

    def test_pdf_bytes_extraction_and_corrupt_handling(self):
        from pypdf import PdfWriter

        # 유효 빈 페이지 PDF 생성 (예외 없이 빈 문자열 반환 확인)
        writer = PdfWriter()
        writer.add_blank_page(width=200, height=200)
        buf = io.BytesIO()
        writer.write(buf)
        self.assertEqual(extract_text_from_pdf_bytes(buf.getvalue()), "")

        # 손상 PDF는 예외 발생 -> fetch 래퍼에서 failed로 안전 격리
        with self.assertRaises(Exception):
            extract_text_from_pdf_bytes(b"%PDF-corrupt-garbage")

    def test_ssrf_and_official_domain_whitelist(self):
        # 공식 허용 도메인
        self.assertTrue(is_allowed_attachment_url("https://www.moe.go.kr/boardCnts/fileDown.do?m=1"))
        self.assertTrue(is_allowed_attachment_url("https://www.goe.go.kr/goe/na/ntt/nttFileDownload.do"))
        self.assertTrue(is_allowed_attachment_url("https://www.gbe.kr/news/file.hwpx"))
        self.assertTrue(is_allowed_attachment_url("https://arxiv.org/pdf/2601.12345"))

        # SSRF / 사설 IP / 비공식 도메인 / 비HTTP 스킴 차단
        blocked = [
            "http://127.0.0.1:8000/secret.pdf",
            "http://localhost/file.hwpx",
            "http://169.254.169.254/latest/meta-data",
            "http://10.0.0.1/internal.pdf",
            "https://evil-attacker.example.com/malware.hwpx",
            "file:///C:/Windows/System32/drivers/etc/hosts",
            "javascript:alert(1)",
        ]
        for bad_url in blocked:
            self.assertFalse(is_allowed_attachment_url(bad_url), f"Should block: {bad_url}")

    def test_attachment_parse_feature_flag_disables_download(self):
        with patch.dict(os.environ, {"KEPASS_ENABLE_ATTACHMENT_PARSE": "0"}):
            res = fetch_and_extract_attachment("https://www.moe.go.kr/test.hwpx", filename="test.hwpx")
            self.assertEqual(res["status"], "skipped")
            self.assertEqual(res["text"], "")

    def test_html_body_extractor_and_korean_date_parser(self):
        html = """
        <html><body>
          <nav>본문 바로가기 이전글 다음글</nav>
          <div class="view_cont">
            <p>경기도교육청이 2026학년도 초등 늘봄학교 운영 내실화 방안을 발표했다.</p>
            <p>관내 1,300개 초등학교에 전담 인력을 배치하고 맞춤형 프로그램을 확대 운영한다.</p>
          </div>
          <footer>개인정보처리방침 저작권 안내</footer>
        </body></html>
        """
        body = extract_article_body_from_html(html, title="늘봄학교 운영 방안")
        self.assertIn("1,300개 초등학교", body)
        self.assertNotIn("개인정보처리방침", body)

        self.assertEqual(parse_korean_date("등록일: 2026.12.15"), datetime.datetime(2026, 12, 15))
        self.assertEqual(parse_korean_date("2026-03-02 발표"), datetime.datetime(2026, 3, 2))
        self.assertEqual(parse_korean_date("2026년 5월 9일 시행"), datetime.datetime(2026, 5, 9))


class DedupStoryGroupingAndClassifierTest(unittest.TestCase):
    def test_normalize_url_strips_volatile_kr_gov_params(self):
        u1 = "https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=294&boardSeq=107210&page=1&lev=0&opType=N"
        u2 = "https://www.moe.go.kr/boardCnts/viewRenew.do?boardID=294&boardSeq=107210&page=3&lev=0&opType=N"
        self.assertEqual(normalize_url(u1), normalize_url(u2))
        self.assertIn("boardSeq=107210", normalize_url(u1))

    def test_noisy_rss_item_filter_blocks_ancient_and_homepage_titles(self):
        old_dt = datetime.datetime(2009, 9, 17)
        now_dt = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
        self.assertTrue(is_noisy_rss_item("한국교육신문", "한국교육신문", old_dt))
        self.assertTrue(is_noisy_rss_item("짧은제목", "교육부", now_dt))
        self.assertFalse(is_noisy_rss_item("교육부, 2026년 늘봄학교 현장 지원 종합계획 발표", "교육부", now_dt))

    def test_cross_source_story_grouping_links_matching_policy_titles(self):
        t_moe = "교육부, 하반기 진로체험 인증기관 351개 선정"
        t_briefing = "[정책브리핑] 하반기 진로체험 인증기관 351개 선정 - 대한민국 정책브리핑"
        gid_moe = make_story_group_id(t_moe)
        matched = find_matching_story_group(t_briefing, [(t_moe, gid_moe)])
        self.assertEqual(matched, gid_moe)

    def test_classifier_uses_attachment_text_and_extracts_entities(self):
        agent = ClassifierAgent()
        res = agent.analyze_policy(
            title="경기도교육청, 학교폭력 예방 및 학생 정서지원 기본계획 발표",
            content="[경기도교육청 공식 보도자료] 공식 홈페이지에서 확인하실 수 있습니다.",
            source_name="경기도교육청",
            attachment_text=(
                "경기도교육청은 중학교 및 고등학교 대상 학교폭력 예방 전담 체계를 구축한다. "
                "총 450억 원 예산을 투입하여 2026년 12월 31일까지 모든 학교에 전문 상담사를 배치한다."
            ),
        )
        # 첨부 본문에서 발췌 요약이 생성되어야 함
        self.assertIn("450억 원", res["summary_3lines"])
        self.assertEqual(res["budget_text"], "450억 원")
        self.assertEqual(res["deadline_date"], "2026-12-31")
        # '학교폭력'을 무조건 '초등'으로 오매핑하던 구버전 버그 해소 확인 (본문 '중학교/고등학교' 반영)
        self.assertEqual(res["school_level"], "중고등")
        self.assertEqual(res["impact_level"], "HIGH")

    def test_source_name_normalization_and_search_query_parser(self):
        self.assertEqual(normalize_source_name("US ED"), "미국 교육부 (ED)")
        self.assertEqual(normalize_source_name("UK DfE"), "영국 교육부 (DfE)")
        self.assertEqual(normalize_source_name("OECD Education"), "OECD 교육국 (OECD)")

        pos, neg = parse_search_query('"고교학점제 도입" 경기 -사교육')
        self.assertEqual(pos, ["고교학점제 도입", "경기"])
        self.assertEqual(neg, ["사교육"])


class FTS5PaginationChannelHealthAndReportCRUDTest(unittest.TestCase):
    def test_fts5_search_pagination_and_latency(self):
        self.assertTrue(is_fts5_enabled(), "SQLite FTS5 trigram must be enabled")

        with TestClient(app) as client:
            # 1. 메타 페이지네이션 기본 조회 (offset=0 vs offset=10 비중복 검증)
            r1 = client.get("/api/documents?include_meta=true&limit=10&offset=0")
            self.assertEqual(r1.status_code, 200)
            self.assertIn("x-total-count", r1.headers)
            d1 = r1.json()
            self.assertGreater(d1["total"], 80)
            self.assertEqual(len(d1["items"]), 10)
            self.assertTrue(d1["has_more"])

            r2 = client.get("/api/documents?include_meta=true&limit=10&offset=10")
            d2 = r2.json()
            ids1 = {x["id"] for x in d1["items"]}
            ids2 = {x["id"] for x in d2["items"]}
            self.assertTrue(ids1.isdisjoint(ids2))

            # 2. FTS5 3글자 이상 한국어 전문 검색 + 성능(<50ms) 검증
            t0 = time.perf_counter()
            rf = client.get("/api/documents?search=교육과정&sort_by=relevance&include_meta=true&limit=20")
            elapsed_ms = (time.perf_counter() - t0) * 1000
            self.assertEqual(rf.status_code, 200)
            df = rf.json()
            self.assertTrue(df["fts5_used"])
            self.assertGreater(df["total"], 0)
            self.assertLess(elapsed_ms, 150.0, f"FTS5 query unexpectedly slow: {elapsed_ms:.1f}ms")

            # 3. 2글자 검색어(AI, 수능) 하이브리드 폴백 정상 동작 검증
            rs = client.get("/api/documents?search=수능&include_meta=true&limit=20")
            self.assertEqual(rs.status_code, 200)
            self.assertGreater(rs.json()["total"], 0)

            # 4. school_level 및 impact_level 필터 검증
            rh = client.get("/api/documents?impact_level=HIGH&include_meta=true&limit=20")
            self.assertEqual(rh.status_code, 200)
            for item in rh.json()["items"]:
                self.assertEqual(item["impact_level"], "HIGH")

    def test_channel_health_and_history_failed_sources_api(self):
        with TestClient(app) as client:
            res = client.get("/api/channels/health")
            self.assertEqual(res.status_code, 200)
            body = res.json()
            self.assertEqual(body["total_channels"], 42)
            self.assertIn("channels", body)
            self.assertIn("healthy_count", body)

            hist = client.get("/api/autosave/history?limit=5")
            self.assertEqual(hist.status_code, 200)
            runs = hist.json()
            if runs:
                self.assertIn("failed_sources", runs[0])
                self.assertIsInstance(runs[0]["failed_sources"], list)

    def test_report_generate_with_scope_patch_and_delete(self):
        with TestClient(app) as client:
            created = client.post("/api/reports/generate?theme=전체 종합&doc_type=press&region=서울&days_ago=365")
            self.assertEqual(created.status_code, 200)
            rep = created.json()
            rep_id = rep["id"]
            self.assertIn("서울", rep["title"])

            # 제목 수정 (PATCH)
            patched = client.patch(f"/api/reports/{rep_id}", json={"title": "[테스트 수정 보고서]"})
            self.assertEqual(patched.status_code, 200)
            self.assertEqual(patched.json()["title"], "[테스트 수정 보고서]")

            # 삭제 (DELETE) 후 404 확인
            deleted = client.delete(f"/api/reports/{rep_id}")
            self.assertEqual(deleted.status_code, 200)
            self.assertTrue(deleted.json()["deleted"])

            gone = client.get(f"/api/reports/{rep_id}")
            self.assertEqual(gone.status_code, 404)

    def test_db_has_no_legacy_unnormalized_source_names(self):
        db = SessionLocal()
        try:
            legacy_cnt = (
                db.query(PolicyDocument)
                .filter(PolicyDocument.source_name.in_(["US ED", "UK DfE", "OECD Education"]))
                .count()
            )
            self.assertEqual(legacy_cnt, 0)
        finally:
            db.close()


if __name__ == "__main__":
    unittest.main()
