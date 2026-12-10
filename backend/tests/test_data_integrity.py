import os
import sys
import unittest
from types import SimpleNamespace
from unittest.mock import patch

# backend 디렉토리를 import 경로에 추가
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from scrapers.kr_scraper import KrMinistryOfficialScraper, KrLocalOfficeScraper
from scrapers.kr_official_regional_scraper import KrOfficialRegionalScraper
from scrapers.global_scraper import GlobalGovScraper, GLOBAL_SOURCES_REGISTRY
from agents.classifier_agent import ClassifierAgent, SOURCE_RULE
from agents.translate_agent import TranslationAgent, SOURCE_NONE
from agents.report_agent import ReportAgent


class ScraperIntegrityTest(unittest.TestCase):
    @patch("requests.get", side_effect=ConnectionError("network down"))
    def test_ministry_scraper_returns_empty_on_error(self, _mock_get):
        scraper = KrMinistryOfficialScraper(mock_mode=False)
        self.assertEqual(scraper.fetch_latest(), [])

    @patch("requests.get", side_effect=ConnectionError("network down"))
    def test_regional_scraper_returns_empty_on_error(self, _mock_get):
        scraper = KrOfficialRegionalScraper("서울시교육청", "서울", mock_mode=False)
        self.assertEqual(scraper.fetch_latest(), [])

    @patch("requests.get", side_effect=ConnectionError("network down"))
    def test_global_scraper_returns_empty_on_error(self, _mock_get):
        uk = next(s for s in GLOBAL_SOURCES_REGISTRY if s["key"] == "UK DfE")
        us = next(s for s in GLOBAL_SOURCES_REGISTRY if s["key"] == "US ED")
        self.assertEqual(GlobalGovScraper(uk, mock_mode=False).fetch_latest(), [])
        self.assertEqual(GlobalGovScraper(us, mock_mode=False).fetch_latest(), [])

    def test_mock_mode_returns_flagged_sample_data(self):
        us = next(s for s in GLOBAL_SOURCES_REGISTRY if s["key"] == "US ED")
        items = GlobalGovScraper(us, mock_mode=True).fetch_latest()
        self.assertGreater(len(items), 0)
        self.assertTrue(all(item.get("is_sample") is True for item in items))


class AgentHonestFallbackTest(unittest.TestCase):
    @patch("agents.classifier_agent.resolve_api_key", return_value="")
    def test_classifier_rule_fallback_never_fabricates(self, _mock_key):
        agent = ClassifierAgent()
        res = agent.analyze_policy(
            "경기도교육청, 학교 급식 위생 점검 안내",
            "[경기도교육청 공식 보도자료] 경기도교육청, 학교 급식 위생 점검 안내\n경기도교육청 공식 홈페이지에서 세부 추진 계획 및 공문서를 확인하실 수 있습니다.",
            "경기도교육청",
        )
        self.assertEqual(res["analysis_source"], SOURCE_RULE)
        self.assertEqual(res["summary_3lines"], "")
        self.assertNotIn("2026학년도 학사 일정", res["summary_3lines"])
        self.assertNotIn("체계적 대응 체계", res["summary_3lines"])

    @patch("agents.classifier_agent.resolve_api_key", return_value="")
    def test_classifier_word_boundary_prevents_false_positive(self, _mock_key):
        agent = ClassifierAgent()
        # 'said'에 'ai'가 포함되어 있지만 AI/디지털 교육으로 오분류되면 안 됨
        self.assertNotEqual(agent._rule_based_category("Ministry said campus safety matters", "교육부"), "AI/디지털 교육")
        # 'campus'에 'us'가 포함되어 있지만 글로벌 교육동향으로 오분류되면 안 됨
        self.assertNotEqual(agent._rule_based_category("New campus safety guide", "교육부"), "글로벌 교육동향")
        # 실제 단어 'AI'는 정상 분류
        self.assertEqual(agent._rule_based_category("New AI curriculum announced", "교육부"), "AI/디지털 교육")

    @patch("agents.translate_agent.resolve_api_key", return_value="")
    def test_translation_fallback_keeps_untranslated(self, _mock_key):
        agent = TranslationAgent()
        res = agent.translate_and_extract(
            "UK DfE announces new school funding",
            "The UK government announced additional school funding.",
        )
        self.assertIsNone(res["translated_title"])
        self.assertIsNone(res["translated_content"])
        self.assertEqual(res["translation_source"], SOURCE_NONE)

    @patch("agents.report_agent.resolve_api_key", return_value="")
    def test_report_fallback_is_factual_digest(self, _mock_key):
        agent = ReportAgent()
        docs = [
            SimpleNamespace(
                title="초등 기초학력 지원 계획",
                translated_title=None,
                content="기초학력 전담교사 배치 확대",
                translated_content=None,
                source_name="교육부",
                region="전국/중앙",
                category="초중등교육",
                impact_level="HIGH",
                lang="ko",
                published_at=None,
            )
        ]
        md, src = agent.generate_report_with_source(docs, theme="기초학력")
        self.assertEqual(src, "rule")
        self.assertIn("AI 미연결 기초 집계", md)
        self.assertIn("초등 기초학력 지원 계획", md)
        self.assertNotIn("미국 연방교육부(ED) 데이터 거버넌스", md)


if __name__ == "__main__":
    unittest.main()
