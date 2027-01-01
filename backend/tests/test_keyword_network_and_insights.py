import os
import sys
import unittest
from types import SimpleNamespace
import datetime

from fastapi.testclient import TestClient

os.environ["KEPASS_DISABLE_SCHEDULER"] = "1"

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from agents.keyword_engine import (  # noqa: E402
    clean_policy_text,
    extract_policy_keywords,
    analyze_keyword_landscape,
)
from agents.classifier_agent import ClassifierAgent, CATEGORIES  # noqa: E402
from agents.report_agent import ReportAgent  # noqa: E402
from main import app  # noqa: E402


class KeywordEngineTest(unittest.TestCase):
    def test_clean_policy_text_removes_boilerplate_and_press_suffix(self):
        raw = (
            "직장어린이집 설치의무 미이행 사업장 명단공표\n"
            "위반사실의 공표(영유아보육법 제49조의3)\n"
            "[단독] AI 디지털교과서 도입 방안 논의 - 연합뉴스\n"
            "경기도교육청 공식 홈페이지에서 세부 추진 계획 및 공문서를 확인하실 수 있습니다.\n"
            "관내 학생 및 학부모, 교원을 대상으로 지원을 강화합니다."
        )
        cleaned = clean_policy_text(raw)
        self.assertNotIn("직장어린이집", cleaned)
        self.assertNotIn("위반사실", cleaned)
        self.assertNotIn("공식 홈페이지", cleaned)
        self.assertNotIn("강화합니다", cleaned)
        self.assertIn("AI 디지털교과서", cleaned)

    def test_extract_policy_keywords_strips_particles_and_noise(self):
        kws = extract_policy_keywords(
            "학생맞춤통합지원을 위해 교육청·지역사회 협력체계를 강화한다",
            "관내 학생 및 학부모, 교원을 대상으로 지원을 강화합니다.",
            category="초중등교육",
        )
        self.assertIn("학생맞춤통합지원", kws)
        for bad in ("학생맞춤통합지원을", "위해", "강화한다", "강화합니다", "교육청"):
            self.assertNotIn(bad, kws)

    def test_extract_policy_keywords_handles_korean_and_english_domain_terms(self):
        ko_kws = extract_policy_keywords(
            "2026년 수능 부정행위 방지를 위한 AI 감독 도입 및 대학 입시 공정성 강화",
            "평가원과 교육부는 수능과 대입 공정성을 높이기 위해 인공지능 기반 감독을 검토한다.",
            category="초중등교육",
        )
        self.assertIn("수능", ko_kws)
        self.assertIn("부정행위", ko_kws)
        self.assertIn("AI", ko_kws)

        en_kws = extract_policy_keywords(
            "PISA 2025: Student Performance Falling as OECD Highlights Higher Education Equity",
            "New OECD PISA assessment results for universities and teachers.",
            category="글로벌 교육동향",
            lang="en",
        )
        self.assertIn("PISA", en_kws)
        self.assertIn("OECD", en_kws)
        self.assertIn("Higher Education", en_kws)

    def test_analyze_keyword_landscape_builds_wordcloud_network_clusters_and_insights(self):
        now = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
        docs = [
            SimpleNamespace(
                id=1, title="AI 디지털교과서 기반 수업혁신과 교원연수 확대",
                translated_title=None, content="교원 AI 역량 강화 연수 추진",
                source_name="교육부", region="전국/중앙", category="AI/디지털 교육",
                doc_type="press", impact_level="HIGH", lang="ko", published_at=now, url="https://ex.kr/1"
            ),
            SimpleNamespace(
                id=2, title="인공지능 활용 수업혁신 선도 교원연수 운영",
                translated_title=None, content="AI 디지털교과서 활용 교원연수",
                source_name="서울시교육청", region="서울", category="AI/디지털 교육",
                doc_type="press", impact_level="MEDIUM", lang="ko", published_at=now, url="https://ex.kr/2"
            ),
            SimpleNamespace(
                id=3, title="수능 부정행위 10년 응시제한 고등교육법 개정안 통과",
                translated_title=None, content="대학 입시 수능 부정행위 근절",
                source_name="국회 교육위", region="전국/중앙", category="초중등교육",
                doc_type="legislation", impact_level="HIGH", lang="ko", published_at=now, url="https://ex.kr/3"
            ),
            SimpleNamespace(
                id=4, title="수능 AI 부정행위 대응 및 대학 대입 공정성 강화",
                translated_title=None, content="수능 부정행위 방지 대책",
                source_name="한국교육과정평가원", region="전국/중앙", category="초중등교육",
                doc_type="research", impact_level="MEDIUM", lang="ko", published_at=now, url="https://ex.kr/4"
            ),
        ]
        res = analyze_keyword_landscape(docs, top_n=25, min_edge=2)
        self.assertEqual(res["total_docs"], 4)
        self.assertEqual(res["high_impact_count"], 2)
        self.assertGreater(len(res["wordcloud"]), 3)
        self.assertGreater(len(res["network"]["nodes"]), 3)
        self.assertGreater(len(res["network"]["edges"]), 0)
        self.assertGreater(len(res["network"]["clusters"]), 0)
        self.assertGreater(len(res["signals"]), 0)
        # Every edge must carry doc_ids for drill-down
        for edge in res["network"]["edges"]:
            self.assertGreater(len(edge["doc_ids"]), 0)

    def test_upgraded_report_includes_insights_and_network_sections(self):
        agent = ReportAgent()
        now = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
        docs = [
            SimpleNamespace(
                id=10, title="AI 디지털교과서 교원연수 전면 확대",
                translated_title=None, content="AI 디지털교과서 활용 교원연수 확대 계획",
                source_name="교육부", region="전국/중앙", category="AI/디지털 교육",
                doc_type="press", impact_level="HIGH", lang="ko", published_at=now, url="https://ex.kr/10"
            ),
            SimpleNamespace(
                id=11, title="학교폭력 예방 어울림 학교안전 종합 계획",
                translated_title=None, content="학교폭력 예방 및 학교안전 지원",
                source_name="경기도교육청", region="경기", category="교권/안전",
                doc_type="press", impact_level="HIGH", lang="ko", published_at=now, url="https://ex.kr/11"
            ),
        ]
        md, src = agent.generate_report_with_source(docs, theme="전체 종합")
        self.assertEqual(src, "rule")
        self.assertIn("## Ⅰ. 요약", md)
        self.assertIn("## Ⅱ. 주요 키워드", md)
        self.assertIn("### 2. 함께 자주 쓰인 주제", md)
        self.assertIn("## Ⅳ. 주요 정책", md)

    def test_twelve_domain_policy_category_taxonomy(self):
        agent = ClassifierAgent()
        self.assertEqual(len(CATEGORIES), 12)
        cases = [
            ("수능 부정행위 10년 응시제한 법안 통과", "교육부", "전국/중앙", "ko", "대입·수능·평가"),
            ("2022 개정 교육과정 수업혁신 미래수업 포럼", "경기도교육청", "경기", "ko", "교육과정·수업"),
            ("5단계 BK21 기본계획 및 글로컬대학 산학협력 지원", "교육부", "전국/중앙", "ko", "고등교육·대학"),
            ("직업계고 현장실습 및 진로체험 인증기관 선정", "교육부", "전국/중앙", "ko", "진로·직업·평생"),
            ("늘봄학교 확대 및 유보통합 영유아 보육 지원", "교육부", "전국/중앙", "ko", "유아·돌봄·복지"),
            ("장애학생 특수교육 및 다문화 한국어교육 강화", "부산시교육청", "부산", "ko", "특수·다문화·포용"),
            ("학교관리자 리더십 직무연수 및 교원 역량 강화", "서울시교육청", "서울", "ko", "교원·연수·인사"),
            ("폐교 활용 지원사업 및 교육발전특구 본예산 편성", "교육부", "전국/중앙", "ko", "교육행정·재정·자치"),
            ("Guidance: Early years qualifications list", "영국 교육부 (DfE)", "해외/영국", "en", "글로벌 교육동향"),
        ]
        for title, src, reg, lang, expected in cases:
            self.assertEqual(agent._rule_based_category(title, src, region=reg, lang=lang), expected)

    def test_analytics_insights_and_document_detail_api(self):
        with TestClient(app) as client:
            res = client.get("/api/analytics/insights?top_n=30&min_edge=2")
            self.assertEqual(res.status_code, 200)
            data = res.json()
            self.assertIn("wordcloud", data)
            self.assertIn("network", data)
            self.assertIn("signals", data)
            self.assertIn("headline", data)
            self.assertGreater(data["total_docs"], 0)
            self.assertGreater(len(data["wordcloud"]), 5)
            self.assertGreater(len(data["network"]["edges"]), 0)

            # Verify no boilerplate leaks in top 20 wordcloud terms
            top20 = {w["text"] for w in data["wordcloud"][:20]}
            for forbidden in ("게시물입니다", "강화합니다", "보도자료실", "직장어린이집", "천지일보", "있습니다"):
                self.assertNotIn(forbidden, top20)

            # Single document detail drill-down
            first_doc_id = data["wordcloud"][0]["doc_ids"][0]
            doc_res = client.get(f"/api/documents/{first_doc_id}")
            self.assertEqual(doc_res.status_code, 200)
            self.assertEqual(doc_res.json()["id"], first_doc_id)

    def test_obsidian_graph_enrichment_noise_cleanup_and_hybrid_docs(self):
        with TestClient(app) as client:
            res = client.get("/api/analytics/insights?top_n=100&min_edge=1&include_docs=true")
            self.assertEqual(res.status_code, 200)
            net = res.json()["network"]
            self.assertGreaterEqual(len(net["nodes"]), 50)
            self.assertGreaterEqual(len(net["edges"]), 100)
            self.assertIn("doc_nodes", net)
            self.assertIn("doc_edges", net)
            self.assertGreater(len(net["doc_nodes"]), 5)
            self.assertGreater(len(net["doc_edges"]), 10)

            # No verb-fragment or media noise in keyword nodes
            node_labels = {n["label"] for n in net["nodes"]}
            for noisy in ("만드", "만든다", "읽는", "잇는", "나선다", "함께하", "중부매일", "TV"):
                self.assertNotIn(noisy, node_labels)

            # Nodes carry temporal & bridge metadata for timelapse and bridge highlights
            for n in net["nodes"][:10]:
                self.assertIn("first_seen", n)
                self.assertIn("bridge_score", n)
                self.assertIn("is_bridge", n)

    def test_future_dated_document_does_not_corrupt_burst_or_timeline(self):
        from database import clamp_published_at
        from parsers.attachment_parser import parse_korean_date

        now = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
        future_dt = now + datetime.timedelta(days=60)
        future_str = future_dt.strftime("%Y.%m.%d")
        past_str = (now - datetime.timedelta(days=2)).strftime("%Y.%m.%d")

        # parse_korean_date skips future effective dates by default and picks past registration dates
        self.assertIsNone(parse_korean_date(f"시행예정일: {future_str}"))
        self.assertEqual(
            parse_korean_date(f"시행예정일: {future_str} / 등록일: {past_str}"),
            datetime.datetime.strptime(past_str, "%Y.%m.%d"),
        )
        self.assertIsNotNone(parse_korean_date(f"시행예정일: {future_str}", allow_future=True))

        # clamp_published_at clamps future timestamps back to fallback/now
        fallback_dt = now - datetime.timedelta(hours=3)
        self.assertEqual(clamp_published_at(future_dt, fallback=fallback_dt), fallback_dt)

        # analyze_keyword_landscape must keep burst_keywords and recent counts intact despite a future outlier
        docs = [
            SimpleNamespace(
                id=100 + i,
                title=f"AI 디지털교과서 수업혁신 교원연수 추진 {i}",
                translated_title=None,
                content="AI 디지털교과서 활용 수업혁신",
                keywords="AI, AI 디지털교과서, 수업혁신",
                source_name="교육부",
                region="전국/중앙",
                category="AI/디지털 교육",
                doc_type="press",
                impact_level="HIGH",
                lang="ko",
                published_at=now - datetime.timedelta(days=1),
                url=f"https://ex.kr/recent-{i}",
            )
            for i in range(3)
        ]
        docs.append(
            SimpleNamespace(
                id=999,
                title="경기도교육청 미래 발령 예고",
                translated_title=None,
                content="발령 예정 안내",
                keywords="교육자치, 학부모",
                source_name="경기도교육청",
                region="경기",
                category="초중등교육",
                doc_type="press",
                impact_level="MEDIUM",
                lang="ko",
                published_at=future_dt,
                url="https://ex.kr/future",
            )
        )
        res = analyze_keyword_landscape(docs, top_n=20, min_edge=1)
        self.assertGreater(len(res["burst_keywords"]), 0)
        future_iso = future_dt.strftime("%Y-%m-%d")
        self.assertFalse(any(pt["date"] == future_iso for pt in res["timeline"]))
        ai_node = next(n for n in res["network"]["nodes"] if n["id"] == "AI")
        self.assertEqual(ai_node["recent_7d"], 3)

    def test_analytics_insights_supports_impact_level_and_search_filters(self):
        with TestClient(app) as client:
            res_high = client.get("/api/analytics/insights?impact_level=HIGH&top_n=30&min_edge=1")
            self.assertEqual(res_high.status_code, 200)
            high_data = res_high.json()
            self.assertEqual(high_data["total_docs"], high_data["high_impact_count"])

            res_search = client.get("/api/analytics/insights?search=AI&top_n=30&min_edge=1")
            self.assertEqual(res_search.status_code, 200)
            search_data = res_search.json()
            self.assertGreater(search_data["total_docs"], 0)
            self.assertGreater(len(search_data["wordcloud"]), 0)


if __name__ == "__main__":
    unittest.main()
