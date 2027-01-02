"""
GitHub Pages 정적 배포용 K-EPASS 데이터 스냅샷 생성기.

SQLite DB(education_policy.db)의 문서·통계·키워드 연결망·온톨로지·보고서·수집 이력을
프론트엔드 정적 JSON(frontend/public/data/*.json)으로 내보냅니다.

사용 예시:
  python backend/export_static_site.py
  python backend/export_static_site.py --collect --enrich-limit 15 --refresh-report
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

from sqlalchemy import and_, desc, func, or_  # noqa: E402

from agents.classifier_agent import CATEGORIES, SCHOOL_LEVELS  # noqa: E402
from agents.keyword_engine import (  # noqa: E402
    _sanitize_stored_keywords,
    analyze_keyword_landscape,
    export_taxonomy_payload,
    extract_policy_keywords,
)
from agents.report_agent import ReportAgent  # noqa: E402
from database import (  # noqa: E402
    ALL_SOURCE_GROUPS,
    AutoCollectConfig,
    ChannelHealth,
    CollectionRun,
    PolicyDocument,
    PolicyReport,
    SessionLocal,
    init_db,
    rebuild_fts5_index,
    utc_now,
)
from main import (  # noqa: E402
    TOTAL_CHANNEL_COUNT,
    _enrich_single_document,
    _parse_groups,
    _serialize_doc,
    _serialize_report,
    run_collection_pipeline,
)


def _write_json(path: Path, payload: Any) -> int:
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), default=str)
    path.write_text(text, encoding="utf-8")
    return len(text.encode("utf-8"))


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


def _enrich_backfill_documents(limit: int = 15) -> dict[str, Any]:
    """기존 DB의 원문 미수집(stub/partial) 및 미파싱 첨부 문서를 점진적으로 보강합니다."""
    if limit <= 0:
        return {"scanned": 0, "updated": 0, "upgraded_to_full": 0}
    db = SessionLocal()
    try:
        targets = (
            db.query(PolicyDocument)
            .filter(
                or_(
                    PolicyDocument.content_status.is_(None),
                    PolicyDocument.content_status.in_(["stub", "partial"]),
                    and_(
                        PolicyDocument.attachment_url.isnot(None),
                        PolicyDocument.attachment_url != "",
                        or_(
                            PolicyDocument.attachment_parse_status.is_(None),
                            PolicyDocument.attachment_parse_status == "none",
                        ),
                    ),
                )
            )
            .order_by(desc(PolicyDocument.published_at))
            .limit(limit)
            .all()
        )
        updated = 0
        upgraded = 0
        for doc in targets:
            prev_st = doc.content_status or "stub"
            try:
                res = _enrich_single_document(doc, include_attachments=True, force_web=False)
                if res["changed"]:
                    updated += 1
                if prev_st != "full" and res["content_status"] == "full":
                    upgraded += 1
            except Exception:
                continue
        db.commit()
        if updated > 0:
            rebuild_fts5_index(db)
        return {"scanned": len(targets), "updated": updated, "upgraded_to_full": upgraded}
    except Exception as exc:
        db.rollback()
        print(f"[StaticExport] Warning: backfill enrichment failed ({exc})")
        return {"scanned": 0, "updated": 0, "upgraded_to_full": 0, "error": str(exc)}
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
        report_md, report_source, meta_dict = agent.generate_report_bundle(
            docs,
            theme="전체 종합",
            template="executive",
            keyword_mode="policy",
        )
        meta_str = json.dumps(meta_dict, ensure_ascii=False)
        if existing:
            existing.content = report_md
            existing.report_source = report_source
            existing.template_type = meta_dict.get("template_type", "executive")
            existing.meta_json = meta_str
            existing.created_at = utc_now()
        else:
            db.add(
                PolicyReport(
                    report_date=today_str,
                    title=expected_title,
                    content=report_md,
                    report_source=report_source,
                    template_type=meta_dict.get("template_type", "executive"),
                    meta_json=meta_str,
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
    enrich_limit: int = 0,
    trigger_event: str | None = None,
) -> dict[str, Any]:
    """현재 SQLite DB 스냅샷을 정적 JSON 파일 세트로 내보냅니다."""
    init_db()

    event_name = trigger_event or os.getenv("KEPASS_TRIGGER_EVENT") or os.getenv("GITHUB_EVENT_NAME") or "local"
    trigger_kind = "manual" if event_name == "workflow_dispatch" else "auto"

    collect_summary = None
    if collect:
        collect_summary = _collect_fresh_documents(trigger_kind=trigger_kind)

    enrich_summary = None
    if enrich_limit and enrich_limit > 0:
        enrich_summary = _enrich_backfill_documents(limit=int(enrich_limit))

    if refresh_report:
        added_new = bool(
            (collect_summary and collect_summary.get("added_count", 0) > 0)
            or (enrich_summary and enrich_summary.get("updated", 0) > 0)
        )
        _maybe_refresh_daily_report(force=added_new)

    out_path = Path(output_dir)
    out_path.mkdir(parents=True, exist_ok=True)
    now_utc = datetime.datetime.now(datetime.timezone.utc)
    generated_at = now_utc.isoformat()
    # GitHub Actions 상주 수집기(collector.yml)는 매 :00/:30에 수집하므로 다음 슬롯을 안내
    next_slot = (now_utc + datetime.timedelta(minutes=30 - now_utc.minute % 30)).replace(second=0, microsecond=0)
    next_run_at = next_slot.isoformat()

    db = SessionLocal()
    try:
        docs = db.query(PolicyDocument).order_by(desc(PolicyDocument.published_at)).limit(5000).all()
        group_counts: dict[str, int] = {}
        for d in docs:
            if d.story_group_id:
                group_counts[d.story_group_id] = group_counts.get(d.story_group_id, 0) + 1
        serialized_docs = []
        for doc in docs:
            item = _serialize_doc(doc, story_peer_count=max(0, group_counts.get(doc.story_group_id or "", 1) - 1))
            sanitized_kws = _sanitize_stored_keywords(doc.keywords or "")
            if not sanitized_kws:
                sanitized_kws = extract_policy_keywords(
                    doc.title or "",
                    content=doc.content or "",
                    attachment_text=doc.attachment_text or "",
                    category=doc.category or "",
                    lang=doc.lang or "ko",
                    max_keywords=6,
                    keyword_mode="policy",
                    allow_category_fallback=True,
                )
            if sanitized_kws:
                item["keywords"] = ", ".join(sanitized_kws)
            serialized_docs.append(item)

        total_docs = db.query(func.count(PolicyDocument.id)).scalar() or 0
        korean_docs = db.query(func.count(PolicyDocument.id)).filter(PolicyDocument.lang == "ko").scalar() or 0
        global_docs = db.query(func.count(PolicyDocument.id)).filter(PolicyDocument.lang != "ko").scalar() or 0
        parsed_attachments = (
            db.query(func.count(PolicyDocument.id))
            .filter(PolicyDocument.attachment_parse_status == "parsed")
            .scalar()
            or 0
        )
        fulltext_count = (
            db.query(func.count(PolicyDocument.id))
            .filter(PolicyDocument.content_status == "full")
            .scalar()
            or 0
        )
        partial_count = (
            db.query(func.count(PolicyDocument.id))
            .filter(PolicyDocument.content_status == "partial")
            .scalar()
            or 0
        )
        stub_count = max(0, total_docs - fulltext_count - partial_count)

        cat_counts = db.query(PolicyDocument.category, func.count(PolicyDocument.id)).group_by(PolicyDocument.category).all()
        categories = {cat or "미분류": cnt for cat, cnt in cat_counts}

        reg_counts = db.query(PolicyDocument.region, func.count(PolicyDocument.id)).group_by(PolicyDocument.region).all()
        regions = {reg or "기타": cnt for reg, cnt in reg_counts}

        region_metrics: dict[str, dict[str, Any]] = {}
        for d in docs:
            rk = d.region or "기타"
            entry = region_metrics.setdefault(
                rk,
                {"count": 0, "high_count": 0, "_score_sum": 0.0, "latest_at": None},
            )
            entry["count"] += 1
            if (d.impact_level or "MEDIUM") == "HIGH":
                entry["high_count"] += 1
            entry["_score_sum"] += float(d.impact_score or 50.0)
            pub_iso = d.published_at.isoformat() if d.published_at else None
            if pub_iso and (entry["latest_at"] is None or pub_iso > entry["latest_at"]):
                entry["latest_at"] = pub_iso
        for rk, entry in region_metrics.items():
            cnt = max(1, entry["count"])
            entry["avg_impact"] = round(entry.pop("_score_sum") / cnt, 1)

        type_counts = db.query(PolicyDocument.doc_type, func.count(PolicyDocument.id)).group_by(PolicyDocument.doc_type).all()
        doc_types: dict[str, int] = {}
        for dtype, cnt in type_counts:
            key = dtype or "press"
            doc_types[key] = doc_types.get(key, 0) + cnt

        lvl_counts = db.query(PolicyDocument.school_level, func.count(PolicyDocument.id)).group_by(PolicyDocument.school_level).all()
        school_levels = {lvl or "전체": cnt for lvl, cnt in lvl_counts}

        cfg = db.query(AutoCollectConfig).filter(AutoCollectConfig.id == 1).first()
        runs = db.query(CollectionRun).order_by(desc(CollectionRun.started_at)).limit(10).all()
        reports = db.query(PolicyReport).order_by(desc(PolicyReport.created_at)).all()
        health_rows = db.query(ChannelHealth).order_by(desc(ChannelHealth.consecutive_failures), ChannelHealth.source_name.asc()).all()

        stats_payload = {
            "total_count": total_docs,
            "korean_count": korean_docs,
            "global_count": global_docs,
            "parsed_attachments_count": parsed_attachments,
            "fulltext_count": fulltext_count,
            "partial_count": partial_count,
            "stub_count": stub_count,
            "fts5_enabled": False,
            "categories": categories,
            "available_categories": CATEGORIES,
            "available_school_levels": SCHOOL_LEVELS,
            "school_levels": school_levels,
            "regions": regions,
            "region_metrics": region_metrics,
            "doc_types": doc_types,
            "total_channels": TOTAL_CHANNEL_COUNT,
            "autosave": {
                "enabled": True,
                "interval_minutes": 30,
                "next_run_at": next_run_at,
                "mode": "github-pages",
            },
            "generated_at": generated_at,
        }

        insights_default = analyze_keyword_landscape(
            docs, top_n=90, min_edge=1, include_docs=False, keyword_mode="policy"
        )
        insights_with_docs = analyze_keyword_landscape(
            docs, top_n=90, min_edge=1, include_docs=True, keyword_mode="policy"
        )
        taxonomy_payload = export_taxonomy_payload()
        reports_payload = [_serialize_report(r) for r in reports]

        history_payload = []
        for r in runs:
            try:
                failed_list = json.loads(r.failed_sources_json) if r.failed_sources_json else []
                if not isinstance(failed_list, list):
                    failed_list = []
            except Exception:
                failed_list = []
            history_payload.append({
                "id": r.id,
                "trigger": r.trigger,
                "status": r.status,
                "started_at": r.started_at.isoformat() if r.started_at else None,
                "finished_at": r.finished_at.isoformat() if r.finished_at else None,
                "added_count": r.added_count,
                "scanned_sources": r.scanned_sources,
                "failed_count": r.failed_count,
                "failed_sources": failed_list,
                "error_message": r.error_message,
            })

        health_channels = []
        healthy = warning = error_cnt = 0
        for h in health_rows:
            total_r = max(1, h.total_runs or 0)
            rate = round(((h.total_successes or 0) / total_r) * 100, 1)
            if h.last_status == "ok" and (h.consecutive_failures or 0) == 0:
                lvl = "healthy"
                healthy += 1
            elif (h.consecutive_failures or 0) >= 3 or h.last_status == "error":
                lvl = "error"
                error_cnt += 1
            else:
                lvl = "warning"
                warning += 1
            health_channels.append({
                "source_name": h.source_name,
                "doc_type": h.doc_type,
                "last_status": h.last_status,
                "health_level": lvl,
                "last_run_at": h.last_run_at.isoformat() if h.last_run_at else None,
                "last_success_at": h.last_success_at.isoformat() if h.last_success_at else None,
                "last_latency_ms": h.last_latency_ms or 0,
                "last_fetched_count": h.last_fetched_count or 0,
                "last_added_count": h.last_added_count or 0,
                "consecutive_failures": h.consecutive_failures or 0,
                "total_runs": h.total_runs or 0,
                "success_rate": rate,
                "last_error": h.last_error,
            })

        autosave_payload = {
            "mode": "github-pages",
            "generated_at": generated_at,
            "trigger_event": event_name,
            "config": {
                "enabled": bool(cfg.enabled) if cfg else True,
                "interval_minutes": 30,
                "enabled_groups": _parse_groups(cfg.enabled_groups if cfg else None),
                "next_run_at": next_run_at,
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
            "channel_health": {
                "total_channels": TOTAL_CHANNEL_COUNT,
                "monitored_count": len(health_channels),
                "healthy_count": healthy,
                "warning_count": warning,
                "error_count": error_cnt,
                "channels": health_channels,
            },
        }

        sizes = {
            "documents.json": _write_json(out_path / "documents.json", serialized_docs),
            "stats.json": _write_json(out_path / "stats.json", stats_payload),
            "insights.json": _write_json(out_path / "insights.json", insights_default),
            "insights_with_docs.json": _write_json(out_path / "insights_with_docs.json", insights_with_docs),
            "taxonomy.json": _write_json(out_path / "taxonomy.json", taxonomy_payload),
            "reports.json": _write_json(out_path / "reports.json", reports_payload),
            "autosave.json": _write_json(out_path / "autosave.json", autosave_payload),
        }

        return {
            "output_dir": str(out_path),
            "generated_at": generated_at,
            "doc_count": len(serialized_docs),
            "report_count": len(reports_payload),
            "collect": collect_summary,
            "enrich": enrich_summary,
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
        "--enrich-limit",
        type=int,
        default=0,
        help="Gradually enrich up to N stub/partial docs and unparsed attachments before export",
    )
    parser.add_argument(
        "--refresh-report",
        action="store_true",
        help="Generate/refresh today's overall summary report before exporting",
    )
    parser.add_argument(
        "--summary-json",
        default=None,
        help="Optional path to write the machine-readable run summary (used by GitHub Actions collector)",
    )
    args = parser.parse_args()

    result = export_static_snapshot(
        output_dir=args.output_dir,
        collect=args.collect,
        refresh_report=args.refresh_report,
        enrich_limit=args.enrich_limit,
    )
    print(json.dumps(result, ensure_ascii=False, indent=2))
    if args.summary_json:
        Path(args.summary_json).write_text(
            json.dumps(result, ensure_ascii=False, default=str), encoding="utf-8"
        )


if __name__ == "__main__":
    main()
