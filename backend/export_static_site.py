"""
GitHub Pages 정적 배포용 K-EPASS 데이터 스냅샷 생성기.

SQLite DB(education_policy.db)의 문서·통계·키워드 연결망·보고서·수집 이력을
프론트엔드 정적 JSON(frontend/public/data/*.json)으로 내보냅니다.

사용 예시:
  python backend/export_static_site.py
  python backend/export_static_site.py --collect --refresh-report
"""

from __future__ import annotations

import argparse
import datetime
import json
import os
import sys
from pathlib import Path
from typing import Any

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(BACKEND_DIR)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

# 스케줄러 백그라운드 스레드 기동 방지
os.environ.setdefault("KEPASS_DISABLE_SCHEDULER", "1")

from sqlalchemy import desc, func  # noqa: E402

from agents.classifier_agent import CATEGORIES  # noqa: E402
from agents.keyword_engine import analyze_keyword_landscape  # noqa: E402
from agents.report_agent import ReportAgent  # noqa: E402
from database import (  # noqa: E402
    ALL_SOURCE_GROUPS,
    AutoCollectConfig,
    CollectionRun,
    PolicyDocument,
    PolicyReport,
    SessionLocal,
    init_db,
    utc_now,
)
from main import (  # noqa: E402
    TOTAL_CHANNEL_COUNT,
    _parse_groups,
    _serialize_doc,
    run_collection_pipeline,
)


def _write_json(path: Path, payload: Any) -> int:
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), default=str)
    path.write_text(text, encoding="utf-8")
    return len(text.encode("utf-8"))


def _serialize_report(report: PolicyReport) -> dict[str, Any]:
    return {
        "id": report.id,
        "report_date": report.report_date,
        "title": report.title,
        "content": report.content,
        "report_source": report.report_source or "rule",
        "created_at": report.created_at.isoformat() if report.created_at else None,
    }


def _collect_fresh_documents(trigger_kind: str = "auto") -> dict[str, Any]:
    """외부 채널 최신 수집 실행 (개별 채널 장애 시에도 기존 DB 데이터로 안전 진행)."""
    db = SessionLocal()
    failed_sources: list[str] = []
    run_record = CollectionRun(trigger=trigger_kind, status="running", started_at=utc_now())
    db.add(run_record)
    db.commit()
    db.refresh(run_record)
    added = 0
    try:
        added = run_collection_pipeline(
            db,
            mock_mode=False,
            failed_sources_out=failed_sources,
            enabled_groups=set(ALL_SOURCE_GROUPS),
            trigger=trigger_kind,
        )
        run_record.status = "success"
        run_record.finished_at = utc_now()
        run_record.added_count = added
        run_record.scanned_sources = TOTAL_CHANNEL_COUNT
        run_record.failed_count = len(failed_sources)
        run_record.failed_sources_json = json.dumps(failed_sources, ensure_ascii=False)
        db.commit()
        return {"status": "success", "added_count": added, "failed_count": len(failed_sources)}
    except Exception as exc:
        run_record.status = "error"
        run_record.finished_at = utc_now()
        run_record.added_count = added
        run_record.failed_count = len(failed_sources)
        run_record.error_message = str(exc)
        db.commit()
        print(f"[StaticExport] Warning: collection failed ({exc}); exporting existing DB snapshot.")
        return {"status": "error", "added_count": added, "error": str(exc)}
    finally:
        db.close()


def _maybe_refresh_daily_report(force: bool = False) -> bool:
    """오늘 날짜의 전체 종합 보고서가 없거나 신규 문서가 추가된 경우 자동 생성."""
    db = SessionLocal()
    try:
        today_str = datetime.date.today().strftime("%Y-%m-%d")
        expected_title = f"[전체 종합 교육정책 보고서] {today_str}"
        existing = db.query(PolicyReport).filter(PolicyReport.title == expected_title).first()
        if existing and not force:
            return False

        docs = db.query(PolicyDocument).order_by(desc(PolicyDocument.published_at)).limit(150).all()
        if not docs:
            return False

        agent = ReportAgent()
        report_md, report_source = agent.generate_report_with_source(docs, theme="전체 종합")
        if existing:
            existing.content = report_md
            existing.report_source = report_source
            existing.created_at = utc_now()
        else:
            db.add(
                PolicyReport(
                    report_date=today_str,
                    title=expected_title,
                    content=report_md,
                    report_source=report_source,
                )
            )
        db.commit()
        return True
    finally:
        db.close()


def export_static_snapshot(
    output_dir: str | Path,
    collect: bool = False,
    refresh_report: bool = False,
    trigger_event: str | None = None,
) -> dict[str, Any]:
    """현재 SQLite DB 스냅샷을 정적 JSON 파일 세트로 내보냅니다."""
    init_db()

    event_name = trigger_event or os.getenv("KEPASS_TRIGGER_EVENT") or os.getenv("GITHUB_EVENT_NAME") or "local"
    trigger_kind = "manual" if event_name == "workflow_dispatch" else "auto"

    collect_summary = None
    if collect:
        collect_summary = _collect_fresh_documents(trigger_kind=trigger_kind)

    if refresh_report:
        added_new = bool(collect_summary and collect_summary.get("added_count", 0) > 0)
        _maybe_refresh_daily_report(force=added_new)

    out_path = Path(output_dir)
    out_path.mkdir(parents=True, exist_ok=True)
    generated_at = datetime.datetime.now(datetime.timezone.utc).isoformat()

    db = SessionLocal()
    try:
        docs = db.query(PolicyDocument).order_by(desc(PolicyDocument.published_at)).limit(1000).all()
        serialized_docs = [_serialize_doc(doc) for doc in docs]

        total_docs = db.query(func.count(PolicyDocument.id)).scalar() or 0
        korean_docs = db.query(func.count(PolicyDocument.id)).filter(PolicyDocument.lang == "ko").scalar() or 0
        global_docs = db.query(func.count(PolicyDocument.id)).filter(PolicyDocument.lang != "ko").scalar() or 0

        cat_counts = db.query(PolicyDocument.category, func.count(PolicyDocument.id)).group_by(PolicyDocument.category).all()
        categories = {cat or "미분류": cnt for cat, cnt in cat_counts}

        reg_counts = db.query(PolicyDocument.region, func.count(PolicyDocument.id)).group_by(PolicyDocument.region).all()
        regions = {reg or "기타": cnt for reg, cnt in reg_counts}

        type_counts = db.query(PolicyDocument.doc_type, func.count(PolicyDocument.id)).group_by(PolicyDocument.doc_type).all()
        doc_types: dict[str, int] = {}
        for dtype, cnt in type_counts:
            key = dtype or "press"
            doc_types[key] = doc_types.get(key, 0) + cnt

        cfg = db.query(AutoCollectConfig).filter(AutoCollectConfig.id == 1).first()
        runs = db.query(CollectionRun).order_by(desc(CollectionRun.started_at)).limit(10).all()
        reports = db.query(PolicyReport).order_by(desc(PolicyReport.created_at)).all()

        stats_payload = {
            "total_count": total_docs,
            "korean_count": korean_docs,
            "global_count": global_docs,
            "categories": categories,
            "available_categories": CATEGORIES,
            "regions": regions,
            "doc_types": doc_types,
            "total_channels": TOTAL_CHANNEL_COUNT,
            "autosave": {
                "enabled": True,
                "interval_minutes": 30,
                "next_run_at": None,
                "mode": "github-pages",
            },
            "generated_at": generated_at,
        }

        insights_default = analyze_keyword_landscape(docs, top_n=90, min_edge=1, include_docs=False)
        insights_with_docs = analyze_keyword_landscape(docs, top_n=90, min_edge=1, include_docs=True)
        reports_payload = [_serialize_report(r) for r in reports]

        history_payload = [
            {
                "id": r.id,
                "trigger": r.trigger,
                "status": r.status,
                "started_at": r.started_at.isoformat() if r.started_at else None,
                "finished_at": r.finished_at.isoformat() if r.finished_at else None,
                "added_count": r.added_count,
                "scanned_sources": r.scanned_sources,
                "failed_count": r.failed_count,
                "error_message": r.error_message,
            }
            for r in runs
        ]

        autosave_payload = {
            "mode": "github-pages",
            "generated_at": generated_at,
            "trigger_event": event_name,
            "config": {
                "enabled": bool(cfg.enabled) if cfg else True,
                "interval_minutes": 30,
                "enabled_groups": _parse_groups(cfg.enabled_groups if cfg else None),
                "next_run_at": None,
                "running": False,
                "scanned_sources": TOTAL_CHANNEL_COUNT,
                "total_sources": TOTAL_CHANNEL_COUNT,
                "total_channels": TOTAL_CHANNEL_COUNT,
                "subscribers": 0,
                "static_mode": True,
                "generated_at": generated_at,
                "trigger_event": event_name,
                "last_run": history_payload[0] if history_payload else None,
            },
            "history": history_payload,
        }

        sizes = {
            "documents.json": _write_json(out_path / "documents.json", serialized_docs),
            "stats.json": _write_json(out_path / "stats.json", stats_payload),
            "insights.json": _write_json(out_path / "insights.json", insights_default),
            "insights_with_docs.json": _write_json(out_path / "insights_with_docs.json", insights_with_docs),
            "reports.json": _write_json(out_path / "reports.json", reports_payload),
            "autosave.json": _write_json(out_path / "autosave.json", autosave_payload),
        }

        return {
            "output_dir": str(out_path),
            "generated_at": generated_at,
            "doc_count": len(serialized_docs),
            "report_count": len(reports_payload),
            "collect": collect_summary,
            "files": sizes,
        }
    finally:
        db.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Export K-EPASS static JSON snapshot for GitHub Pages.")
    parser.add_argument(
        "--output-dir",
        default=os.path.join(REPO_ROOT, "frontend", "public", "data"),
        help="Output directory for generated static JSON files",
    )
    parser.add_argument(
        "--collect",
        action="store_true",
        help="Run live 42-channel collection before exporting static snapshot",
    )
    parser.add_argument(
        "--refresh-report",
        action="store_true",
        help="Generate/refresh today's overall summary report before exporting",
    )
    args = parser.parse_args()

    result = export_static_snapshot(
        output_dir=args.output_dir,
        collect=args.collect,
        refresh_report=args.refresh_report,
    )
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
