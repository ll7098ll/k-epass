import unittest
import asyncio
import os
import sys

from fastapi.testclient import TestClient

os.environ["KEPASS_DISABLE_SCHEDULER"] = "1"

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from database import engine, init_db  # noqa: E402
from event_bus import RealtimeEventBus  # noqa: E402
from scrapers.extended_scrapers import (  # noqa: E402
    EXTENDED_SOURCES_REGISTRY,
    get_extended_scrapers,
    normalize_url,
)
from main import app  # noqa: E402


def test_sqlite_wal_mode_enabled():
    init_db()
    with engine.connect() as conn:
        from sqlalchemy import text
        mode = conn.execute(text("PRAGMA journal_mode;")).scalar()
    assert str(mode).lower() == "wal"


def test_normalize_url_strips_tracking_params():
    raw = "https://example.edu/article?id=42&utm_source=rss&utm_medium=feed&fbclid=abc#section"
    cleaned = normalize_url(raw)
    assert cleaned == "https://example.edu/article?id=42"


def test_extended_scrapers_cover_all_four_new_groups():
    groups = {src["doc_type"] for src in EXTENDED_SOURCES_REGISTRY}
    assert groups == {"research", "media", "legislation", "academic"}

    scrapers = get_extended_scrapers(mock_mode=True)
    assert len(scrapers) == len(EXTENDED_SOURCES_REGISTRY) == 14
    for sc in scrapers:
        items = sc.fetch_latest()
        assert len(items) == 1
        assert items[0]["doc_type"] == sc.doc_type
        assert items[0]["is_sample"] is True


def test_event_bus_publishes_to_subscriber():
    bus = RealtimeEventBus()

    async def _run():
        loop = asyncio.get_running_loop()
        q = bus.subscribe(loop)
        assert bus.subscriber_count() == 1
        bus.publish("doc_saved", {"id": 999, "title": "테스트 정책"})
        await asyncio.sleep(0.05)
        evt = q.get_nowait()
        assert evt["event"] == "doc_saved"
        assert evt["data"]["id"] == 999
        bus.unsubscribe(q)
        assert bus.subscriber_count() == 0

    asyncio.run(_run())


def test_autosave_config_and_stats_endpoints():
    with TestClient(app) as client:
        res = client.get("/api/autosave/config")
        assert res.status_code == 200
        orig = res.json()
        assert orig["total_channels"] == 42

        # 설정 업데이트 테스트 후 원복
        upd = client.post("/api/autosave/config", json={
            "enabled": True,
            "interval_minutes": 15,
            "enabled_groups": ["press", "research", "media", "legislation", "academic"],
        })
        assert upd.status_code == 200
        assert upd.json()["interval_minutes"] == 15

        # 원복
        client.post("/api/autosave/config", json={
            "enabled": orig["enabled"],
            "interval_minutes": orig["interval_minutes"],
            "enabled_groups": orig["enabled_groups"],
        })

        stats_res = client.get("/api/stats")
        assert stats_res.status_code == 200
        stats = stats_res.json()
        assert "doc_types" in stats
        assert stats["total_channels"] == 42
        assert "autosave" in stats

        hist_res = client.get("/api/autosave/history")
        assert hist_res.status_code == 200
        assert isinstance(hist_res.json(), list)

        docs_res = client.get("/api/documents?doc_type=press&limit=5")
        assert docs_res.status_code == 200
        assert isinstance(docs_res.json(), list)


class AutosaveAndExtendedTests(unittest.TestCase):
    """CI는 `python -m unittest discover`를 사용하므로 위 pytest 스타일 함수를 TestCase로 연결합니다."""

    def test_sqlite_wal_mode_enabled(self):
        test_sqlite_wal_mode_enabled()

    def test_normalize_url_strips_tracking_params(self):
        test_normalize_url_strips_tracking_params()

    def test_extended_scrapers_cover_all_four_new_groups(self):
        test_extended_scrapers_cover_all_four_new_groups()

    def test_event_bus_publishes_to_subscriber(self):
        test_event_bus_publishes_to_subscriber()

    def test_autosave_config_and_stats_endpoints(self):
        test_autosave_config_and_stats_endpoints()
