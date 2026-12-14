import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import main as app_main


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
