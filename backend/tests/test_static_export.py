import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from export_static_site import export_static_snapshot


class StaticSiteExportTest(unittest.TestCase):
    def test_export_static_snapshot_generates_all_required_json_files(self):
        with tempfile.TemporaryDirectory() as tmpdir:
            summary = export_static_snapshot(output_dir=tmpdir, collect=False, refresh_report=False)
            self.assertGreater(summary["doc_count"], 0)
            self.assertGreater(summary["report_count"], 0)

            expected = [
                "documents.json",
                "stats.json",
                "insights.json",
                "insights_with_docs.json",
                "reports.json",
                "autosave.json",
            ]
            for name in expected:
                fp = Path(tmpdir) / name
                self.assertTrue(fp.is_file(), f"Missing exported file: {name}")
                data = json.loads(fp.read_text(encoding="utf-8"))
                self.assertIsNotNone(data)

            stats = json.loads((Path(tmpdir) / "stats.json").read_text(encoding="utf-8"))
            self.assertEqual(stats["total_channels"], 42)
            self.assertIn("doc_types", stats)
            self.assertIn("available_categories", stats)

            insights = json.loads((Path(tmpdir) / "insights.json").read_text(encoding="utf-8"))
            self.assertIn("wordcloud", insights)
            self.assertIn("network", insights)
            self.assertIn("nodes", insights["network"])
            self.assertIn("edges", insights["network"])

            autosave = json.loads((Path(tmpdir) / "autosave.json").read_text(encoding="utf-8"))
            self.assertTrue(autosave["config"]["static_mode"])
            self.assertIn("trigger_event", autosave["config"])


if __name__ == "__main__":
    unittest.main()
