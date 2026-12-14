from contextlib import asynccontextmanager
from fastapi import FastAPI, Depends, HTTPException, BackgroundTasks, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import or_, desc, func, case
from pydantic import BaseModel, Field
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger
import uvicorn
import os
import json
import datetime
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Optional

from database import (
    init_db,
    get_db,
    SessionLocal,
    PolicyDocument,
    PolicyReport,
    AutoCollectConfig,
    CollectionRun,
    ALL_SOURCE_GROUPS,
    utc_now,
)
from event_bus import event_bus
from scrapers.kr_scraper import KrMinistryOfficialScraper, get_all_16_regional_scrapers
from scrapers.global_scraper import get_all_global_scrapers
from scrapers.extended_scrapers import get_extended_scrapers, normalize_url, EXTENDED_SOURCES_REGISTRY
from agents.translate_agent import TranslationAgent
from agents.classifier_agent import ClassifierAgent, CATEGORIES
from agents.report_agent import ReportAgent
from agents.keyword_engine import analyze_keyword_landscape, extract_policy_keywords, clean_policy_text

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

# APScheduler 백그라운드 자동수집 스케줄러
_scheduler = BackgroundScheduler(timezone="UTC")
AUTOSAVE_JOB_ID = "kepass_autosave_collect"
TOTAL_CHANNEL_COUNT = 28 + len(EXTENDED_SOURCES_REGISTRY)  # 42개 공식·연구·언론·입법·학술 채널


def _parse_groups(groups_str: Optional[str]) -> list[str]:
    if not groups_str:
        return list(ALL_SOURCE_GROUPS)
    parsed = [g.strip() for g in groups_str.split(",") if g.strip() in ALL_SOURCE_GROUPS]
    return parsed or list(ALL_SOURCE_GROUPS)


def _get_next_run_iso() -> Optional[str]:
    if not _scheduler.running:
        return None
    job = _scheduler.get_job(AUTOSAVE_JOB_ID)
    if job and job.next_run_time:
        return job.next_run_time.astimezone(datetime.timezone.utc).isoformat()
    return None


def _sync_scheduler_with_config(enabled: bool, interval_minutes: int) -> Optional[str]:
    """DB 설정에 맞춰 APScheduler 자동수집 주기를 즉시 반영합니다."""
    if not _scheduler.running:
        return None
    existing = _scheduler.get_job(AUTOSAVE_JOB_ID)
    if not enabled:
        if existing:
            _scheduler.remove_job(AUTOSAVE_JOB_ID)
        return None
    minutes = max(5, min(180, int(interval_minutes)))
    _scheduler.add_job(
        _trigger_scheduled_collection,
        trigger=IntervalTrigger(minutes=minutes),
        id=AUTOSAVE_JOB_ID,
        replace_existing=True,
        coalesce=True,
        max_instances=1,
        misfire_grace_time=300,
    )
    return _get_next_run_iso()


def _trigger_scheduled_collection():
    """APScheduler가 주기적으로 호출하는 오토세이브 자동수집 트리거"""
    with _collection_lock:
        if _collection_state["running"]:
            print("[AutoSave] Previous collection still running; skipping this tick.")
            return
        _collection_state["running"] = True
        _collection_state["trigger"] = "auto"
        _collection_state["started_at"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
        _collection_state["finished_at"] = None
        _collection_state["added_count"] = 0
        _collection_state["scanned_sources"] = 0
        _collection_state["failed_sources"] = []
        _collection_state["last_error"] = None

    _run_collection_job(mock_mode=False, trigger="auto")


@asynccontextmanager
async def lifespan(app_instance: FastAPI):
    init_db()
    if os.getenv("KEPASS_DISABLE_SCHEDULER") != "1":
        if not _scheduler.running:
            _scheduler.start()
        db = SessionLocal()
        try:
            cfg = db.query(AutoCollectConfig).filter(AutoCollectConfig.id == 1).first()
            if cfg:
                _sync_scheduler_with_config(cfg.enabled, cfg.interval_minutes)
        finally:
            db.close()
    yield
    if _scheduler.running:
        _scheduler.shutdown(wait=False)


app = FastAPI(
    title="K-EPASS (Korea Educational Policy Analysis & Support System) API",
    description="대한민국 교육정책 분석평가 지원시스템 백엔드 API",
    lifespan=lifespan,
)

LOCAL_CORS_ORIGINS = [
    "http://localhost:8000",
    "http://127.0.0.1:8000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=LOCAL_CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)

init_db()

translation_agent = TranslationAgent()
classifier_agent = ClassifierAgent()
report_agent = ReportAgent()

# 백그라운드 수집 작업 상태 및 중복 실행 방지 잠금
_collection_lock = threading.Lock()
_collection_state = {
    "running": False,
    "trigger": "manual",
    "started_at": None,
    "finished_at": None,
    "added_count": 0,
    "scanned_sources": 0,
    "total_sources": TOTAL_CHANNEL_COUNT,
    "failed_sources": [],
    "last_error": None,
}


class AutoSaveConfigUpdate(BaseModel):
    enabled: bool = True
    interval_minutes: int = Field(default=20, ge=5, le=180)
    enabled_groups: list[str] = Field(default_factory=lambda: list(ALL_SOURCE_GROUPS))


def _serialize_doc(doc: PolicyDocument) -> dict:
    """SSE 실시간 브로드캐스트용 PolicyDocument 직렬화 헬퍼"""
    return {
        "id": doc.id,
        "title": doc.title,
        "content": doc.content,
        "source_name": doc.source_name,
        "url": doc.url,
        "published_at": doc.published_at.isoformat() if doc.published_at else None,
        "lang": doc.lang,
        "translated_title": doc.translated_title,
        "translated_content": doc.translated_content,
        "category": doc.category,
        "keywords": doc.keywords,
        "region": doc.region,
        "department": doc.department,
        "school_level": doc.school_level,
        "summary_3lines": doc.summary_3lines,
        "attachment_url": doc.attachment_url,
        "attachment_name": doc.attachment_name,
        "impact_level": doc.impact_level,
        "target_audience": doc.target_audience,
        "analysis_source": doc.analysis_source,
        "is_sample": doc.is_sample,
        "doc_type": doc.doc_type or "press",
        "created_at": doc.created_at.isoformat() if doc.created_at else None,
    }


def _fetch_single_scraper(scraper):
    """단일 스크레이퍼 실행 (병렬 I/O 수집용)"""
    print(f"[Pipeline] Fetching real-time data from {scraper.source_name}...")
    try:
        items = scraper.fetch_latest()
        return scraper.source_name, items, None
    except Exception as e:
        print(f"[Pipeline] Scraper {scraper.source_name} failed: {str(e)}")
        return scraper.source_name, [], str(e)


def run_collection_pipeline(
    db: Session,
    mock_mode: bool = False,
    failed_sources_out: Optional[list] = None,
    enabled_groups: Optional[set[str]] = None,
    trigger: str = "manual",
):
    """
    기존 28개 공식 보도자료 채널 + 14개 확장 채널(국책연구기관, 교육언론, 정책·입법, 글로벌·학술)
    총 42개 채널로부터 병렬 수집하고, 건별 오토세이브 커밋 시마다 SSE로 실시간 브로드캐스트합니다.
    """
    active_groups = enabled_groups if enabled_groups is not None else set(ALL_SOURCE_GROUPS)
    scrapers = []
    if "press" in active_groups:
        scrapers.extend([
            # 1. 대한민국 교육부 공식 보도자료 (moe.go.kr)
            KrMinistryOfficialScraper(mock_mode=mock_mode),
            # 2. 전국 16개 시도 교육청 실시간 보도자료 전수 수집
            *get_all_16_regional_scrapers(mock_mode=mock_mode),
            # 3. 글로벌 11개 교육선진국 및 국제기구
            *get_all_global_scrapers(mock_mode=mock_mode),
        ])
    # 4. 4대 신규 데이터군 (국책연구기관, 교육언론, 정책·입법, 글로벌·학술)
    scrapers.extend(get_extended_scrapers(enabled_groups=active_groups, mock_mode=mock_mode))

    total_sources = len(scrapers)
    with _collection_lock:
        _collection_state["total_sources"] = total_sources
        _collection_state["scanned_sources"] = 0

    event_bus.publish("collection_started", {
        "trigger": trigger,
        "total_sources": total_sources,
        "started_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    })

    # 1단계: 네트워크 I/O 병렬 수집 (SQLite 쓰기 경합 방지를 위해 수집과 저장 단계 분리)
    fetched_batches = []
    completed = 0
    with ThreadPoolExecutor(max_workers=6) as executor:
        future_map = {executor.submit(_fetch_single_scraper, sc): sc for sc in scrapers}
        for future in as_completed(future_map):
            source_name, raw_items, err = future.result()
            completed += 1
            with _collection_lock:
                _collection_state["scanned_sources"] = completed
            if err or not raw_items:
                if failed_sources_out is not None:
                    failed_sources_out.append(source_name)
            if raw_items:
                fetched_batches.append((source_name, raw_items))
            if completed % 4 == 0 or completed == total_sources:
                event_bus.publish("collection_progress", {
                    "trigger": trigger,
                    "scanned_sources": completed,
                    "total_sources": total_sources,
                    "last_source": source_name,
                })

    new_docs_count = 0
    recent_cutoff = utc_now() - datetime.timedelta(days=14)

    # 2단계: 순차 중복 제거 · 규칙 기반 분류 · 건별 오토세이브 커밋 및 SSE 실시간 푸시
    for source_name, raw_items in fetched_batches:
        for item in raw_items:
            try:
                clean_url = normalize_url(item.get("url", ""))
                if not clean_url:
                    continue

                # 1. URL 및 최근 14일 동일 출처/제목 이중 중복 체크
                existing = db.query(PolicyDocument).filter(PolicyDocument.url == clean_url).first()
                if existing:
                    continue

                dup_title = (
                    db.query(PolicyDocument.id)
                    .filter(
                        PolicyDocument.source_name == source_name,
                        PolicyDocument.title == item["title"],
                        PolicyDocument.published_at >= recent_cutoff,
                    )
                    .first()
                )
                if dup_title:
                    continue

                pub_at = item.get("published_at") or utc_now()
                if getattr(pub_at, "tzinfo", None) is not None:
                    pub_at = pub_at.astimezone(datetime.timezone.utc).replace(tzinfo=None)

                doc = PolicyDocument(
                    title=item["title"],
                    content=item["content"],
                    source_name=source_name,
                    url=clean_url,
                    published_at=pub_at,
                    lang=item.get("lang", "ko"),
                    region=item.get("region", "전국/중앙"),
                    department=item.get("department", "교육청/담당부서"),
                    attachment_url=item.get("attachment_url"),
                    attachment_name=item.get("attachment_name"),
                    is_sample=bool(item.get("is_sample", False)),
                    doc_type=item.get("doc_type", "press"),
                )

                # 2. 해외 문서 국가/기관 키워드 태깅
                if doc.lang != "ko":
                    tag_res = translation_agent.translate_and_extract(doc.title, doc.content)
                    doc.keywords = ", ".join(tag_res.get("keywords", []))
                else:
                    doc.keywords = f"{doc.source_name}, 교육정책"

                # 3. 규칙 기반 12대 영역 분류 및 원문 발췌
                analysis = classifier_agent.analyze_policy(
                    doc.title, doc.content, doc.source_name, region=doc.region or "", lang=doc.lang or "ko"
                )

                doc.category = analysis.get("category", "초중등교육")
                doc.school_level = analysis.get("school_level", "전체")
                doc.summary_3lines = analysis.get("summary_3lines", "")
                doc.impact_level = analysis.get("impact_level", "MEDIUM")
                doc.target_audience = analysis.get("target_audience", "학교, 교원, 학생")
                doc.analysis_source = analysis.get("analysis_source", "rule")
                if analysis.get("keywords"):
                    doc.keywords = analysis.get("keywords")

                db.add(doc)
                db.commit()
                db.refresh(doc)
                new_docs_count += 1
                with _collection_lock:
                    _collection_state["added_count"] = new_docs_count

                # 오토세이브 실시간 브로드캐스트: 커밋 직후 대시보드에 즉시 전달
                event_bus.publish("doc_saved", {
                    "trigger": trigger,
                    "added_so_far": new_docs_count,
                    "document": _serialize_doc(doc),
                })
            except Exception as item_err:
                db.rollback()
                print(f"[Pipeline] Failed to save item '{item.get('title')}': {str(item_err)}")
                continue

    print(f"[Pipeline] Finished ({trigger}). Added: {new_docs_count} new documents.")
    return new_docs_count


def _run_collection_job(mock_mode: bool = False, trigger: str = "manual"):
    """백그라운드 작업 전용 래퍼: 독립 DB 세션, 실행 이력 기록, SSE 완료 알림을 수행합니다."""
    db = SessionLocal()
    failed_sources: list[str] = []
    run_record = None
    added = 0
    try:
        cfg = db.query(AutoCollectConfig).filter(AutoCollectConfig.id == 1).first()
        enabled_groups = set(_parse_groups(cfg.enabled_groups if cfg else None))

        run_record = CollectionRun(
            trigger=trigger,
            status="running",
            started_at=utc_now(),
        )
        db.add(run_record)
        db.commit()
        db.refresh(run_record)

        added = run_collection_pipeline(
            db,
            mock_mode=mock_mode,
            failed_sources_out=failed_sources,
            enabled_groups=enabled_groups,
            trigger=trigger,
        )
        with _collection_lock:
            _collection_state["added_count"] = added
            _collection_state["failed_sources"] = failed_sources
            _collection_state["last_error"] = None
            scanned = _collection_state.get("scanned_sources", 0)

        run_record.status = "success"
        run_record.finished_at = utc_now()
        run_record.added_count = added
        run_record.scanned_sources = scanned
        run_record.failed_count = len(failed_sources)
        run_record.failed_sources_json = json.dumps(failed_sources, ensure_ascii=False)
        db.commit()
    except Exception as e:
        with _collection_lock:
            _collection_state["failed_sources"] = failed_sources
            _collection_state["last_error"] = str(e)
        if run_record is not None:
            try:
                run_record.status = "error"
                run_record.finished_at = utc_now()
                run_record.added_count = added
                run_record.failed_count = len(failed_sources)
                run_record.error_message = str(e)
                db.commit()
            except Exception:
                db.rollback()
        print(f"[Pipeline] Unhandled job error: {e}")
    finally:
        finished_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
        run_id = run_record.id if run_record is not None else None
        last_err = None
        with _collection_lock:
            _collection_state["running"] = False
            _collection_state["finished_at"] = finished_iso
            last_err = _collection_state["last_error"]
        db.close()

        event_bus.publish("collection_finished", {
            "run_id": run_id,
            "trigger": trigger,
            "added_count": added,
            "failed_count": len(failed_sources),
            "last_error": last_err,
            "finished_at": finished_iso,
            "next_run_at": _get_next_run_iso(),
        })


@app.post("/api/collect")
def collect_data(
    background_tasks: BackgroundTasks,
    mock: bool = False,
):
    """
    실제 보도자료·연구·언론·입법·학술 실시간 수집 파이프라인 트리거 API (중복 실행 방지 및 독립 DB 세션 사용)
    """
    with _collection_lock:
        if _collection_state["running"]:
            return {
                "started": False,
                "running": True,
                "message": "이미 정책 데이터 수집이 진행 중입니다.",
            }
        _collection_state["running"] = True
        _collection_state["trigger"] = "manual"
        _collection_state["started_at"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
        _collection_state["finished_at"] = None
        _collection_state["added_count"] = 0
        _collection_state["scanned_sources"] = 0
        _collection_state["failed_sources"] = []
        _collection_state["last_error"] = None

    background_tasks.add_task(_run_collection_job, mock, "manual")
    return {
        "started": True,
        "running": True,
        "message": "Real-time educational policy collection started in the background.",
    }


@app.get("/api/collect/status")
def get_collection_status():
    """백그라운드 수집 작업의 진행 상태를 반환합니다."""
    with _collection_lock:
        state = dict(_collection_state)
    state["next_run_at"] = _get_next_run_iso()
    return state


@app.get("/api/stream")
async def stream_realtime_events(request: Request, db: Session = Depends(get_db)):
    """오토세이브 실시간 수집·저장 이벤트 스트림 (Server-Sent Events)"""
    cfg = db.query(AutoCollectConfig).filter(AutoCollectConfig.id == 1).first()
    with _collection_lock:
        running = _collection_state["running"]
        added_count = _collection_state["added_count"]
    initial_payload = {
        "enabled": bool(cfg.enabled) if cfg else True,
        "interval_minutes": int(cfg.interval_minutes) if cfg else 20,
        "enabled_groups": _parse_groups(cfg.enabled_groups if cfg else None),
        "running": running,
        "added_count": added_count,
        "next_run_at": _get_next_run_iso(),
        "total_channels": TOTAL_CHANNEL_COUNT,
    }
    return StreamingResponse(
        event_bus.stream(request, initial_payload),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/api/autosave/config")
def get_autosave_config(db: Session = Depends(get_db)):
    """실시간 자동수집(오토세이브) 설정 및 스케줄러 상태 조회"""
    cfg = db.query(AutoCollectConfig).filter(AutoCollectConfig.id == 1).first()
    last_run = db.query(CollectionRun).order_by(desc(CollectionRun.started_at)).first()
    with _collection_lock:
        running = _collection_state["running"]
        scanned = _collection_state.get("scanned_sources", 0)
        total_src = _collection_state.get("total_sources", TOTAL_CHANNEL_COUNT)

    return {
        "enabled": bool(cfg.enabled) if cfg else True,
        "interval_minutes": int(cfg.interval_minutes) if cfg else 20,
        "enabled_groups": _parse_groups(cfg.enabled_groups if cfg else None),
        "next_run_at": _get_next_run_iso(),
        "running": running,
        "scanned_sources": scanned,
        "total_sources": total_src,
        "total_channels": TOTAL_CHANNEL_COUNT,
        "subscribers": event_bus.subscriber_count(),
        "last_run": {
            "id": last_run.id,
            "trigger": last_run.trigger,
            "status": last_run.status,
            "started_at": last_run.started_at.isoformat() if last_run.started_at else None,
            "finished_at": last_run.finished_at.isoformat() if last_run.finished_at else None,
            "added_count": last_run.added_count,
            "failed_count": last_run.failed_count,
        } if last_run else None,
    }


@app.post("/api/autosave/config")
def update_autosave_config(payload: AutoSaveConfigUpdate, db: Session = Depends(get_db)):
    """실시간 자동수집(오토세이브) ON/OFF, 주기, 활성 데이터군 변경"""
    valid_groups = [g for g in payload.enabled_groups if g in ALL_SOURCE_GROUPS]
    if not valid_groups:
        valid_groups = list(ALL_SOURCE_GROUPS)

    cfg = db.query(AutoCollectConfig).filter(AutoCollectConfig.id == 1).first()
    if not cfg:
        cfg = AutoCollectConfig(id=1)
        db.add(cfg)

    cfg.enabled = bool(payload.enabled)
    cfg.interval_minutes = int(payload.interval_minutes)
    cfg.enabled_groups = ",".join(valid_groups)
    cfg.updated_at = utc_now()
    db.commit()
    db.refresh(cfg)

    next_run_at = _sync_scheduler_with_config(cfg.enabled, cfg.interval_minutes)

    result = {
        "enabled": cfg.enabled,
        "interval_minutes": cfg.interval_minutes,
        "enabled_groups": valid_groups,
        "next_run_at": next_run_at,
        "total_channels": TOTAL_CHANNEL_COUNT,
    }
    event_bus.publish("autosave_config_updated", result)
    return result


@app.get("/api/autosave/history")
def get_autosave_history(limit: int = Query(20, ge=1, le=50), db: Session = Depends(get_db)):
    """최근 자동/수동 수집 실행 이력 조회"""
    runs = db.query(CollectionRun).order_by(desc(CollectionRun.started_at)).limit(limit).all()
    return [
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


def _apply_document_filters(
    query,
    category: Optional[str] = None,
    region: Optional[str] = None,
    school_level: Optional[str] = None,
    doc_type: Optional[str] = None,
    days_ago: Optional[int] = None,
    search: Optional[str] = None,
):
    """공통 정책 문서 다차원 필터 헬퍼 (/api/documents 및 /api/analytics/insights 공용)"""
    if category and category != "전체":
        query = query.filter(PolicyDocument.category == category)
    if doc_type and doc_type != "전체":
        if doc_type == "press":
            query = query.filter(or_(PolicyDocument.doc_type == "press", PolicyDocument.doc_type.is_(None)))
        else:
            query = query.filter(PolicyDocument.doc_type == doc_type)
    if region and region != "전체":
        if region == "해외":
            query = query.filter(PolicyDocument.region.like("해외%") | PolicyDocument.region.like("국제기구%"))
        else:
            query = query.filter(PolicyDocument.region.like(f"%{region}%"))
    if school_level and school_level != "전체":
        query = query.filter(PolicyDocument.school_level == school_level)
    if days_ago and days_ago > 0:
        cutoff = utc_now() - datetime.timedelta(days=days_ago)
        query = query.filter(PolicyDocument.published_at >= cutoff)
    if search:
        search_fmt = f"%{search}%"
        query = query.filter(
            or_(
                PolicyDocument.title.ilike(search_fmt),
                PolicyDocument.translated_title.ilike(search_fmt),
                PolicyDocument.content.ilike(search_fmt),
                PolicyDocument.keywords.ilike(search_fmt),
                PolicyDocument.source_name.ilike(search_fmt),
            )
        )
    return query


@app.get("/api/documents")
def get_documents(
    category: Optional[str] = None,
    region: Optional[str] = None,
    school_level: Optional[str] = None,
    doc_type: Optional[str] = None,
    search: Optional[str] = None,
    days_ago: Optional[int] = None,
    sort_by: Optional[str] = "latest",
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db)
):
    """
    수집된 정책 문서 다차원 필터링 및 검색 API (문서 유형, 기간 및 중요도 정렬 지원)
    """
    query = _apply_document_filters(
        db.query(PolicyDocument),
        category=category,
        region=region,
        school_level=school_level,
        doc_type=doc_type,
        days_ago=days_ago,
        search=search,
    )

    # 정렬 기준 분기
    if sort_by == "importance":
        importance_case = case(
            (PolicyDocument.impact_level == 'HIGH', 1),
            (PolicyDocument.impact_level == 'MEDIUM', 2),
            else_=3
        )
        query = query.order_by(importance_case.asc(), desc(PolicyDocument.published_at))
    elif sort_by == "oldest":
        query = query.order_by(PolicyDocument.published_at.asc())
    else:  # latest (기본값)
        query = query.order_by(desc(PolicyDocument.published_at))

    docs = query.limit(limit).all()
    return docs


@app.get("/api/documents/{doc_id}")
def get_document_detail(doc_id: int, db: Session = Depends(get_db)):
    """단일 정책 문서 전문 조회 API (워드클라우드·연결망 드릴다운용)"""
    doc = db.query(PolicyDocument).filter(PolicyDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return _serialize_doc(doc)


@app.get("/api/analytics/insights")
def get_analytics_insights(
    category: Optional[str] = None,
    region: Optional[str] = None,
    school_level: Optional[str] = None,
    doc_type: Optional[str] = None,
    days_ago: Optional[int] = None,
    search: Optional[str] = None,
    top_n: int = Query(45, ge=10, le=200),
    min_edge: int = Query(2, ge=1, le=10),
    include_docs: bool = Query(False),
    db: Session = Depends(get_db),
):
    """
    필터링된 정책 코퍼스에서 핵심 키워드를 추출하여
    워드클라우드, 동시출현 연결망(노드·엣지·군집·중심성·선택적 문서 노드), 사실 기반 인사이트를 반환합니다.
    """
    query = _apply_document_filters(
        db.query(PolicyDocument),
        category=category,
        region=region,
        school_level=school_level,
        doc_type=doc_type,
        days_ago=days_ago,
        search=search,
    )
    docs = query.order_by(desc(PolicyDocument.published_at)).limit(1000).all()
    return analyze_keyword_landscape(docs, top_n=top_n, min_edge=min_edge, include_docs=include_docs)


@app.post("/api/keywords/reindex")
def reindex_policy_keywords(db: Session = Depends(get_db)):
    """
    저장된 전체 정책 문서의 12대 영역 카테고리 및 키워드를 최신 엔진으로 일괄 재분류·재색인합니다.
    """
    docs = db.query(PolicyDocument).all()
    updated = 0
    recategorized = 0
    for doc in docs:
        new_cat = classifier_agent._rule_based_category(
            doc.title or "",
            doc.source_name or "",
            region=doc.region or "",
            lang=doc.lang or "ko",
        )
        extracted = extract_policy_keywords(
            doc.title or "",
            content=doc.content or "",
            category=new_cat,
            lang=doc.lang or "ko",
            max_keywords=6,
        )
        new_kw = ", ".join(extracted)
        changed = False
        if new_cat and new_cat != (doc.category or ""):
            doc.category = new_cat
            recategorized += 1
            changed = True
        if new_kw and new_kw != (doc.keywords or ""):
            doc.keywords = new_kw
            changed = True
        if changed:
            updated += 1
    db.commit()
    return {
        "total_count": len(docs),
        "updated_count": updated,
        "recategorized_count": recategorized,
        "categories": CATEGORIES,
    }


@app.get("/api/stats")
def get_stats(db: Session = Depends(get_db)):
    """
    대시보드 통계 카드 및 인사이트용 지표 API
    """
    total_docs = db.query(func.count(PolicyDocument.id)).scalar() or 0
    korean_docs = db.query(func.count(PolicyDocument.id)).filter(PolicyDocument.lang == "ko").scalar() or 0
    global_docs = db.query(func.count(PolicyDocument.id)).filter(PolicyDocument.lang != "ko").scalar() or 0

    # 카테고리별 집계
    cat_counts = db.query(PolicyDocument.category, func.count(PolicyDocument.id)).group_by(PolicyDocument.category).all()
    categories = {cat or "미분류": cnt for cat, cnt in cat_counts}

    # 지역별 집계
    reg_counts = db.query(PolicyDocument.region, func.count(PolicyDocument.id)).group_by(PolicyDocument.region).all()
    regions = {reg or "기타": cnt for reg, cnt in reg_counts}

    # 문서 유형별 집계
    type_counts = db.query(PolicyDocument.doc_type, func.count(PolicyDocument.id)).group_by(PolicyDocument.doc_type).all()
    doc_types: dict[str, int] = {}
    for dtype, cnt in type_counts:
        key = dtype or "press"
        doc_types[key] = doc_types.get(key, 0) + cnt

    cfg = db.query(AutoCollectConfig).filter(AutoCollectConfig.id == 1).first()

    return {
        "total_count": total_docs,
        "korean_count": korean_docs,
        "global_count": global_docs,
        "categories": categories,
        "available_categories": CATEGORIES,
        "regions": regions,
        "doc_types": doc_types,
        "total_channels": TOTAL_CHANNEL_COUNT,
        "autosave": {
            "enabled": bool(cfg.enabled) if cfg else True,
            "interval_minutes": int(cfg.interval_minutes) if cfg else 20,
            "next_run_at": _get_next_run_iso(),
        },
    }


@app.post("/api/reports/generate")
def generate_report_api(
    theme: Optional[str] = Query("전체 종합"),
    days_ago: Optional[int] = Query(None, ge=1, le=3650),
    doc_type: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """
    수집 문서를 기반으로 인사이트 · 키워드 연결망 · 현황 집계 보고서를 생성하는 API
    """
    query = db.query(PolicyDocument)
    if doc_type and doc_type != "전체":
        if doc_type == "press":
            query = query.filter(or_(PolicyDocument.doc_type == "press", PolicyDocument.doc_type.is_(None)))
        else:
            query = query.filter(PolicyDocument.doc_type == doc_type)
    if days_ago and days_ago > 0:
        cutoff = utc_now() - datetime.timedelta(days=days_ago)
        query = query.filter(PolicyDocument.published_at >= cutoff)

    if theme and theme != "전체 종합":
        query = query.filter(
            or_(
                PolicyDocument.category.ilike(f"%{theme}%"),
                PolicyDocument.title.ilike(f"%{theme}%"),
                PolicyDocument.keywords.ilike(f"%{theme}%")
            )
        )

    documents = query.order_by(desc(PolicyDocument.published_at)).limit(150).all()

    # 테마에 해당하는 문서가 너무 적을 경우 동일 기간/전체 최신 문서로 보충
    if len(documents) < 5:
        documents = db.query(PolicyDocument).order_by(desc(PolicyDocument.published_at)).limit(100).all()

    if not documents:
        raise HTTPException(
            status_code=409,
            detail="수집된 정책 문서가 없습니다. 먼저 데이터 동기화(/api/collect)를 실행해 주세요."
        )

    period_label = f" · 최근 {days_ago}일" if days_ago else ""
    report_title_theme = f"{theme or '전체 종합'}{period_label}"

    report_md, report_source = report_agent.generate_report_with_source(
        documents,
        theme=report_title_theme,
    )

    today_str = datetime.date.today().strftime("%Y-%m-%d")
    report = PolicyReport(
        report_date=today_str,
        title=f"[{report_title_theme} 교육정책 보고서] {today_str}",
        content=report_md,
        report_source=report_source,
    )
    db.add(report)
    db.commit()
    db.refresh(report)

    return report


@app.get("/api/reports")
def get_reports(db: Session = Depends(get_db)):
    """
    생성된 리포트 목록 조회 API
    """
    reports = db.query(PolicyReport).order_by(desc(PolicyReport.created_at)).all()
    return reports


@app.get("/api/reports/{report_id}")
def get_report_detail(report_id: int, db: Session = Depends(get_db)):
    """
    특정 리포트의 상세 내용을 조회하는 API
    """
    report = db.query(PolicyReport).filter(PolicyReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    return report


# ==============================================================================
# 프론트엔드 빌드 결과물(Single-Port Serving) 서빙
# ==============================================================================
import sys as _sys
if getattr(_sys, "frozen", False) and hasattr(_sys, "_MEIPASS"):
    frontend_dist = os.path.join(_sys._MEIPASS, "frontend_dist")
else:
    frontend_dist = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "frontend", "dist"))
if os.path.exists(frontend_dist):
    assets_dir = os.path.join(frontend_dist, "assets")
    if os.path.exists(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    dist_real = os.path.realpath(frontend_dist)

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        # API 경로는 위 FastAPI 라우터에서 이미 처리됨
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API route not found")
        if full_path:
            candidate = os.path.realpath(os.path.join(dist_real, full_path))
            if candidate.startswith(dist_real + os.sep) and os.path.isfile(candidate):
                return FileResponse(candidate)
        return FileResponse(os.path.join(dist_real, "index.html"))

if __name__ == "__main__":
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=False)
