import os
import sys
import unittest
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from agents import agent_factory
import main as app_main


class GeminiClientIsolationAndFallbackTest(unittest.TestCase):
    def test_fallback_retries_next_model_on_generation_error(self):
        called_models = []

        class FakeModels:
            def generate_content(self, model, contents, config=None):
                called_models.append(model)
                if model == "nonexistent-model":
                    raise RuntimeError("404 model not found")
                return SimpleNamespace(text="ok-response")

        class FakeClient:
            def __init__(self, api_key):
                self.api_key = api_key
                self.models = FakeModels()

        with patch.object(agent_factory.genai, "Client", FakeClient):
            text, used_model = agent_factory.generate_content_with_fallback(
                "hello", api_key="test-key", model_name="nonexistent-model"
            )

        self.assertEqual(text, "ok-response")
        self.assertEqual(called_models[0], "nonexistent-model")
        self.assertEqual(used_model, agent_factory.FALLBACK_MODELS[0])

    def test_concurrent_requests_keep_separate_api_keys(self):
        """서로 다른 API 키로 10회 동시 호출해도 각 호출이 자기 키만 사용하는지 검증"""
        class FakeClient:
            def __init__(self, api_key):
                self.api_key = api_key
                self.models = SimpleNamespace(
                    generate_content=lambda model, contents, config=None: SimpleNamespace(
                        text=f"used:{self.api_key}"
                    )
                )

        def call_with_key(idx):
            key = f"key-{idx}"
            text, _ = agent_factory.generate_content_with_fallback("ping", api_key=key)
            return key, text

        with patch.object(agent_factory.genai, "Client", FakeClient):
            with ThreadPoolExecutor(max_workers=10) as ex:
                results = list(ex.map(call_with_key, range(10)))

        for key, text in results:
            self.assertEqual(text, f"used:{key}")


class LocalHardeningAndCollectStatusTest(unittest.TestCase):
    def test_cors_allows_only_local_origins(self):
        self.assertNotIn("*", app_main.LOCAL_CORS_ORIGINS)
        for origin in app_main.LOCAL_CORS_ORIGINS:
            self.assertTrue(
                origin.startswith("http://localhost:") or origin.startswith("http://127.0.0.1:")
            )

    def test_collect_status_endpoint_returns_dict(self):
        status = app_main.get_collection_status()
        self.assertIn("running", status)
        self.assertIn("added_count", status)


if __name__ == "__main__":
    unittest.main()
