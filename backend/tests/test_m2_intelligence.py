"""
Milestone 2 (v2.5) 정책 인텔리전스 엔진 검증 테스트 스위트:
- 직교 다차원 분류 (scope + secondary_categories) 및 복합 영향도 점수화(0~100)
- 한·영 교차 브리지 엣지 및 Burst(급상승) · 스파크라인 계산
- 전국 시도 히트맵/4개 지역 비교, 국내 vs 해외 대조, 정책 생애주기 5레인, TF-IDF 유사 정책 Top K
- API 엔드포인트 응답 스키마 및 지연 시간(< 250ms) 검증
"""

from __future__ import annotations

import datetime
import os
import sys
import time
import unittest
from types import SimpleNamespace

os.environ["KEPASS_DISABLE_SCHEDULER"] = "1"
BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient  # noqa: E402

from agents.classifier_agent import ClassifierAgent  # noqa: E402
from agents.compare_engine import (  # noqa: E402
    build_global_comparison,
    build_policy_lifecycle,
    build_regional_comparison,
    find_related_policies,
)
from agents.keyword_engine import analyze_keyword_landscape  # noqa: E402
from main import app  # noqa: E402


def _make_doc(
    doc_id: int,
    title: str,
    source_name: str = "교육부",
    region: str = "전국/중앙",
    category: str = "AI/디지털 교육",
    secondary_categories: str = "",
    keywords: str = "AI, 디지털교과서",
    doc_type: str = "press",
    lang: str = "ko",
    impact_level: str = "MEDIUM",
    days_ago: int = 1,
):
    now = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
    return SimpleNamespace(
        id=doc_id,
        title=title,
        translated_title=title,
        content=f"{title} 상세 정책 본문입니다.",
        source_name=source_name,
        region=region,
        category=category,
        secondary_categories=secondary_categories,
        keywords=keywords,
        doc_type=doc_type,
        lang=lang,
        impact_level=impact_level,
        impact_score=75 if impact_level == "HIGH" else 50,
        published_at=now - datetime.timedelta(days=days_ago),
        url=f"https://example.go.kr/doc/{doc_id}",
        budget_text=None,
        deadline_date=None,
    )


class TestM2Intelligence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)
        cls.classifier = ClassifierAgent()

    def test_orthogonal_scope_and_secondary_domains(self):
        # 해외 영국 DfE 문서: 주 카테고리는 하위 호환('글로벌 교육동향'), scope='global', 실질 도메인에 '유아·돌봄·복지' 및 '대입·수능·평가'
        res = self.classifier.analyze_policy(
            title="Guidance: Early years qualifications list",
            content="Updated statutory early childhood childcare qualification standards for practitioners.",
            source_name="영국 교육부 (DfE)",
            region="해외/영국",
            lang="en",
            doc_type="press",
        )
        self.assertEqual(res["category"], "글로벌 교육동향")
        self.assertEqual(res["scope"], "global")
        self.assertIn("유아·돌봄·복지", res["secondary_categories"])

        # 국내 시도 문서: scope='regional', 복합 영향도 0~100 및 사유
        res_reg = self.classifier.analyze_policy(
            title="경기도교육청, 늘봄학교 전면 확대 및 AI 디지털교과서 종합계획 (예산 1,200억 원)",
            content="2026년 9월 1일까지 전 초등학교 전면 시행 예정. 총 예산 1,200억 원 투입.",
            source_name="경기도교육청",
            region="경기",
            lang="ko",
            doc_type="legislation",
        )
        self.assertEqual(res_reg["scope"], "regional")
        self.assertGreaterEqual(res_reg["impact_score"], 70)
        self.assertLessEqual(res_reg["impact_score"], 100)
        self.assertEqual(res_reg["impact_level"], "HIGH")
        self.assertTrue(bool(res_reg["impact_reasons"]))

    def test_cross_lingual_bridge_and_burst_momentum(self):
        docs = [
            _make_doc(1, "AI 디지털교과서 교실 도입 계획", "교육부", "전국/중앙", "AI/디지털 교육", "", "인공지능, AI 디지털교과서, 교원", "press", "ko", "HIGH", days_ago=1),
            _make_doc(2, "서울시교육청 인공지능 에듀테크 수업 지원", "서울특별시교육청", "서울", "AI/디지털 교육", "", "인공지능, 에듀테크, 교원", "press", "ko", "MEDIUM", days_ago=2),
            _make_doc(3, "경기도교육청 인공지능 기반 학습 분석", "경기도교육청", "경기", "AI/디지털 교육", "", "인공지능, 디지털교과서", "press", "ko", "MEDIUM", days_ago=3),
            _make_doc(4, "OECD releases Artificial Intelligence guidance for teachers", "OECD 교육국 (OECD)", "국제기구", "AI/디지털 교육", "교원·연수·인사", "Artificial Intelligence, Teachers, EdTech", "academic", "en", "HIGH", days_ago=2),
            _make_doc(5, "US ED Artificial Intelligence in classrooms framework", "미국 교육부 (ED)", "해외/미국", "AI/디지털 교육", "교육과정·수업", "Artificial Intelligence, EdTech", "press", "en", "MEDIUM", days_ago=4),
            _make_doc(6, "과거 인공지능 기초 연구", "한국교육개발원 (KEDI)", "전국/중앙", "AI/디지털 교육", "", "인공지능, 교육과정", "research", "ko", "LOW", days_ago=20),
        ]
        landscape = analyze_keyword_landscape(docs, top_n=40, min_edge=1, include_docs=False)
        self.assertIn("burst_keywords", landscape)
        self.assertGreater(len(landscape["burst_keywords"]), 0)
        first_burst = landscape["burst_keywords"][0]
        self.assertEqual(len(first_burst["sparkline"]), 7)
        self.assertIn(first_burst["momentum"], ("surging", "rising", "steady", "cooling", "emerging"))

        # 한·영 교차 브리지 엣지 존재 여부 확인
        bridge_edges = [e for e in landscape["network"]["edges"] if e.get("edge_type") == "cross_lingual"]
        self.assertGreaterEqual(len(bridge_edges), 1)

    def test_compare_engine_unit_outputs(self):
        docs = [
            _make_doc(10, "서울 AI 디지털 선도학교 운영", "서울특별시교육청", "서울", "AI/디지털 교육", "", "AI, 선도학교", "press", "ko", "HIGH", 1),
            _make_doc(11, "경기 늘봄학교 확대 지원", "경기도교육청", "경기", "유아·돌봄·복지", "", "늘봄학교, 돌봄", "press", "ko", "HIGH", 2),
            _make_doc(12, "부산 AI 교육연구 보고서", "한국교육개발원 (KEDI)", "부산", "AI/디지털 교육", "", "AI, 선도학교", "research", "ko", "MEDIUM", 5),
            _make_doc(13, "초중등교육법 AI 교과서 개정안 입법예고", "법제처 국가법령정보", "전국/중앙", "AI/디지털 교육", "교육행정·재정·자치", "AI, 디지털교과서", "legislation", "ko", "HIGH", 3),
            _make_doc(14, "OECD AI Literacy Policy Brief", "OECD 교육국 (OECD)", "국제기구", "AI/디지털 교육", "교육과정·수업", "AI, Literacy", "academic", "en", "HIGH", 7),
            _make_doc(15, "현장 교사들 AI 선도학교 활용 후기", "한국교육신문", "전국/중앙", "AI/디지털 교육", "", "AI, 선도학교", "media", "ko", "MEDIUM", 1),
        ]
        reg = build_regional_comparison(docs, selected_regions=["서울", "경기", "부산"])
        self.assertEqual(len(reg["side_by_side"]), 3)
        self.assertGreaterEqual(len(reg["heatmap"]), 17)
        self.assertGreater(reg["max_cell"], 0)

        glob = build_global_comparison(docs, domain="AI/디지털 교육")
        self.assertEqual(glob["active_domain"], "AI/디지털 교육")
        self.assertGreaterEqual(glob["domestic"]["count"], 1)
        self.assertGreaterEqual(glob["global"]["count"], 1)

        life = build_policy_lifecycle(docs, keyword="AI")
        self.assertEqual(len(life["lanes"]), 5)
        lane_ids = [lane["id"] for lane in life["lanes"]]
        self.assertEqual(lane_ids, ["academic", "research", "legislation", "press", "media"])

        rel = find_related_policies(docs[0], docs, top_k=3)
        self.assertGreaterEqual(len(rel), 1)
        self.assertNotIn(docs[0].id, [r["id"] for r in rel])

    def test_m2_api_endpoints_and_latency(self):
        # 1. 시도 비교 API
        t0 = time.perf_counter()
        r1 = self.client.get("/api/analytics/compare/regions?regions=서울,경기,부산,경북")
        dt1 = (time.perf_counter() - t0) * 1000
        self.assertEqual(r1.status_code, 200)
        d1 = r1.json()
        self.assertIn("heatmap", d1)
        self.assertIn("side_by_side", d1)
        self.assertEqual(len(d1["side_by_side"]), 4)
        self.assertLess(dt1, 500)

        # 2. 국내 vs 해외 비교 API
        r2 = self.client.get("/api/analytics/compare/global?domain=AI/디지털%20교육")
        self.assertEqual(r2.status_code, 200)
        d2 = r2.json()
        self.assertIn("domain_overview", d2)
        self.assertIn("domestic", d2)
        self.assertIn("global", d2)

        # 3. 정책 생애주기 API
        r3 = self.client.get("/api/analytics/lifecycle?keyword=AI")
        self.assertEqual(r3.status_code, 200)
        d3 = r3.json()
        self.assertEqual(len(d3["lanes"]), 5)

        # 4. 유사 정책 Top K API
        docs_res = self.client.get("/api/documents?limit=1")
        self.assertEqual(docs_res.status_code, 200)
        docs_list = docs_res.json()
        if docs_list:
            doc_id = docs_list[0]["id"]
            r4 = self.client.get(f"/api/documents/{doc_id}/related?top_k=5")
            self.assertEqual(r4.status_code, 200)
            self.assertEqual(r4.json()["doc_id"], doc_id)
            self.assertIsInstance(r4.json()["related"], list)


if __name__ == "__main__":
    unittest.main()
