from contextlib import asynccontextmanager
from fastapi import FastAPI, Depends, HTTPException, BackgroundTasks, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, StreamingResponse, Response as FastApiResponse
from sqlalchemy.orm import Session
from sqlalchemy import or_, and_, not_, desc, func, case
from pydantic import BaseModel, Field
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger
import uvicorn
import os
import json
import datetime
import threading
import time
import urllib.parse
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
    ChannelHealth,
    WorkspaceCollection,
    WorkspaceBookmark,
    WatchRule,
    WatchNotification,
    AiProviderConfig,
    ALL_SOURCE_GROUPS,
    utc_now,
    clamp_published_at,
    normalize_source_name,
    parse_search_query,
    search_fts5_ranked,
    is_fts5_enabled,
    rebuild_fts5_index,
    classify_content_quality,
)
from event_bus import event_bus
from parsers.attachment_parser import (
    fetch_and_extract_attachment,
    find_matching_story_group,
    make_story_group_id,
)
from parsers.article_fetcher import fetch_full_article
from scrapers.kr_scraper import KrMinistryOfficialScraper, get_all_16_regional_scrapers
from scrapers.global_scraper import get_all_global_scrapers
from scrapers.extended_scrapers import get_extended_scrapers, normalize_url, EXTENDED_SOURCES_REGISTRY
from scrapers.open_api_scrapers import get_optional_openapi_scrapers
from agents.translate_agent import TranslationAgent
from agents.classifier_agent import ClassifierAgent, CATEGORIES, SCHOOL_LEVELS
from agents.report_agent import ALL_REPORT_SECTIONS, REPORT_TEMPLATES, ReportAgent
from agents.keyword_engine import (
    analyze_keyword_landscape,
    clean_policy_text,
    export_taxonomy_payload,
    extract_policy_keywords,
)
from agents.compare_engine import (
    build_global_comparison,
    build_policy_lifecycle,
    build_regional_comparison,
    find_related_policies,
)
from agents.watch_engine import (
    build_rss_xml,
    dispatch_webhook_async,
    evaluate_watch_rule,
    is_safe_webhook_url,
)
from agents.llm_adapter import (
    answer_policy_rag,
    summarize_4pulse_with_local_ai,
    test_ai_connection,
    translate_policy_with_local_ai,
)
from exporters.doc_exporter import (
    export_report_to_docx_bytes,
    export_report_to_html_bytes,
    export_report_to_hwpx_bytes,
)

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
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type"],
    expose_headers=["X-Total-Count"],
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


class ReportUpdatePayload(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=500)
    content: Optional[str] = Field(default=None, min_length=1)


class CollectionCreatePayload(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    color: str = Field(default="#1d4ed8", max_length=30)
    description: Optional[str] = Field(default="", max_length=300)


class BookmarkUpsertPayload(BaseModel):
    doc_id: int
    collection_id: int = 1
    status: str = Field(default="reviewing")  # unread | reviewing | applied
    memo: str = Field(default="")
    tags: str = Field(default="")


class BookmarkPatchPayload(BaseModel):
    collection_id: Optional[int] = None
    status: Optional[str] = None
    memo: Optional[str] = None
    tags: Optional[str] = None


class BookmarkSyncPayload(BaseModel):
    doc_ids: list[int] = Field(default_factory=list)


class WatchRuleCreatePayload(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    keywords: str = Field(default="", max_length=300)
    category: str = Field(default="전체", max_length=100)
    region: str = Field(default="전체", max_length=50)
    doc_type: str = Field(default="전체", max_length=40)
    impact_level: str = Field(default="전체", max_length=20)
    webhook_url: Optional[str] = Field(default=None, max_length=500)
    enabled: bool = True


class WatchRulePatchPayload(BaseModel):
    name: Optional[str] = None
    keywords: Optional[str] = None
    category: Optional[str] = None
    region: Optional[str] = None
    doc_type: Optional[str] = None
    impact_level: Optional[str] = None
    webhook_url: Optional[str] = None
    enabled: Optional[bool] = None


class AiConfigUpdatePayload(BaseModel):
    provider: str = Field(default="none")  # none | ollama | openai_compat
    base_url: str = Field(default="http://127.0.0.1:11434")
    model_name: str = Field(default="qwen2.5:7b")
    api_key: Optional[str] = None
    enabled: bool = False
    zero_ai_strict_mode: bool = False


class AiAskPayload(BaseModel):
    question: str = Field(..., min_length=2, max_length=500)
    category: Optional[str] = None
    region: Optional[str] = None
    doc_type: Optional[str] = None


def _serialize_doc(
    doc: PolicyDocument,
    search_snippet: Optional[str] = None,
    story_peer_count: int = 0,
) -> dict:
    """API 및 SSE 실시간 브로드캐스트용 PolicyDocument 직렬화 헬퍼"""
    c_status = doc.content_status
    if not c_status:
        c_status, _ = classify_content_quality(
            doc.content or "",
            doc.attachment_text or "",
            doc.title or "",
            source_hint=doc.content_source or "",
        )
    payload = {
        "id": doc.id,
        "title": doc.title,
        "content": doc.content,
        "source_name": normalize_source_name(doc.source_name),
        "url": doc.url,
        "canonical_url": doc.canonical_url or doc.url,
        "content_status": c_status,
        "content_source": doc.content_source or "rss",
        "content_fetched_at": doc.content_fetched_at.isoformat() if doc.content_fetched_at else None,
        "published_at": doc.published_at.isoformat() if doc.published_at else None,
        "lang": doc.lang,
        "translated_title": doc.translated_title,
        "translated_content": doc.translated_content,
        "category": doc.category,
        "scope": doc.scope or ClassifierAgent.classify_scope(doc.source_name or "", doc.region or "", doc.lang or "ko"),
        "secondary_categories": doc.secondary_categories,
        "keywords": doc.keywords,
        "region": doc.region,
        "department": doc.department,
        "school_level": doc.school_level,
        "summary_3lines": doc.summary_3lines,
        "attachment_url": doc.attachment_url,
        "attachment_name": doc.attachment_name,
        "attachment_text": doc.attachment_text,
        "attachment_parse_status": doc.attachment_parse_status or "none",
        "story_group_id": doc.story_group_id,
        "story_peer_count": story_peer_count,
        "budget_text": doc.budget_text,
        "deadline_date": doc.deadline_date,
        "impact_level": doc.impact_level,
        "impact_score": doc.impact_score if doc.impact_score is not None else 50,
        "impact_reasons": doc.impact_reasons,
        "target_audience": doc.target_audience,
        "analysis_source": doc.analysis_source,
        "is_sample": doc.is_sample,
        "doc_type": doc.doc_type or "press",
        "created_at": doc.created_at.isoformat() if doc.created_at else None,
    }
    if search_snippet:
        payload["search_snippet"] = search_snippet
    return payload


def _serialize_report(report: PolicyReport) -> dict:
    """PolicyReport 직렬화 헬퍼 (template_type 및 파싱된 meta 객체 포함)"""
    parsed_meta: dict = {}
    if report.meta_json:
        try:
            parsed_meta = json.loads(report.meta_json)
            if not isinstance(parsed_meta, dict):
                parsed_meta = {}
        except Exception:
            parsed_meta = {}
    return {
        "id": report.id,
        "report_date": report.report_date,
        "title": report.title,
        "content": report.content,
        "report_source": report.report_source or "rule",
        "template_type": report.template_type or parsed_meta.get("template_type") or "executive",
        "meta": parsed_meta,
        "meta_json": report.meta_json,
        "created_at": report.created_at.isoformat() if report.created_at else None,
    }


def _fetch_single_scraper(scraper):
    """단일 스크레이퍼 실행 (병렬 I/O 수집 + 응답시간 측정용)"""
    print(f"[Pipeline] Fetching real-time data from {scraper.source_name}...")
    t0 = time.perf_counter()
    doc_type = getattr(scraper, "doc_type", "press")
    try:
        items = scraper.fetch_latest()
        latency_ms = int((time.perf_counter() - t0) * 1000)
        return scraper.source_name, doc_type, items, None, latency_ms
    except Exception as e:
        latency_ms = int((time.perf_counter() - t0) * 1000)
        print(f"[Pipeline] Scraper {scraper.source_name} failed: {str(e)}")
        return scraper.source_name, doc_type, [], str(e), latency_ms


def _record_channel_health(
    db: Session,
    source_name: str,
    doc_type: str,
    status: str,
    latency_ms: int,
    fetched_count: int,
    added_count: int = 0,
    error_message: Optional[str] = None,
) -> None:
    """채널별 수집 상태·응답 지연·연속 실패 횟수를 channel_health 테이블에 기록합니다."""
    now = utc_now()
    norm_name = normalize_source_name(source_name)
    rec = db.query(ChannelHealth).filter(ChannelHealth.source_name == norm_name).first()
    if not rec:
        rec = ChannelHealth(
            source_name=norm_name,
            doc_type=doc_type or "press",
            total_runs=0,
            total_successes=0,
            consecutive_failures=0,
        )
        db.add(rec)
    rec.doc_type = doc_type or rec.doc_type or "press"
    rec.last_status = status
    rec.last_run_at = now
    rec.last_latency_ms = max(0, int(latency_ms))
    rec.last_fetched_count = fetched_count
    rec.last_added_count = added_count
    rec.total_runs = (rec.total_runs or 0) + 1
    if status == "ok":
        rec.last_success_at = now
        rec.consecutive_failures = 0
        rec.total_successes = (rec.total_successes or 0) + 1
        rec.last_error = None
    else:
        rec.consecutive_failures = (rec.consecutive_failures or 0) + 1
        rec.last_error = (error_message or ("수집 항목 0건" if status == "empty" else "알 수 없는 오류"))[:500]
    try:
        db.commit()
    except Exception:
        db.rollback()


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
    # 5. 선택형 공공 입법·법령 Open API (OPEN_ASSEMBLY_API_KEY / LAW_GO_KR_OC 설정 시에만 자동 활성)
    if "legislation" in active_groups:
        scrapers.extend(get_optional_openapi_scrapers(mock_mode=False))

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
    channel_metrics: dict[str, dict] = {}
    completed = 0
    with ThreadPoolExecutor(max_workers=6) as executor:
        future_map = {executor.submit(_fetch_single_scraper, sc): sc for sc in scrapers}
        for future in as_completed(future_map):
            source_name, doc_type, raw_items, err, latency_ms = future.result()
            completed += 1
            with _collection_lock:
                _collection_state["scanned_sources"] = completed
            status = "error" if err else ("ok" if raw_items else "empty")
            channel_metrics[source_name] = {
                "doc_type": doc_type,
                "status": status,
                "latency_ms": latency_ms,
                "fetched_count": len(raw_items),
                "added_count": 0,
                "error": err,
            }
            if err or not raw_items:
                if failed_sources_out is not None:
                    failed_sources_out.append(source_name)
            if raw_items:
                fetched_batches.append((source_name, raw_items))
            event_bus.publish("collection_progress", {
                "trigger": trigger,
                "scanned_sources": completed,
                "total_sources": total_sources,
                "last_source": source_name,
                "doc_type": doc_type,
                "status": status,
                "latency_ms": latency_ms,
                "fetched_count": len(raw_items),
            })

    new_docs_count = 0
    recent_cutoff = utc_now() - datetime.timedelta(days=14)
    story_cutoff = utc_now() - datetime.timedelta(days=7)

    # 최근 7일 내 문서 캐시 (교차 출처 스토리 그룹핑용)
    recent_story_rows = (
        db.query(PolicyDocument.id, PolicyDocument.title, PolicyDocument.story_group_id)
        .filter(PolicyDocument.published_at >= story_cutoff)
        .order_by(desc(PolicyDocument.published_at))
        .limit(250)
        .all()
    )
    story_candidates: list[tuple[str, Optional[str]]] = [(r[1], r[2]) for r in recent_story_rows]

    # 활성 워치리스트 알림 규칙 사전 로드
    active_watch_rules = db.query(WatchRule).filter(WatchRule.enabled.is_(True)).all()

    # 2단계: 순차 중복 제거 · 첨부 HWPX/PDF 파싱 · 스토리 그룹핑 · 규칙 기반 분류 · 건별 오토세이브 커밋
    for source_name, raw_items in fetched_batches:
        norm_source = normalize_source_name(source_name)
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
                        PolicyDocument.source_name == norm_source,
                        PolicyDocument.title == item["title"],
                        PolicyDocument.published_at >= recent_cutoff,
                    )
                    .first()
                )
                if dup_title:
                    continue

                pub_at = clamp_published_at(item.get("published_at"))
                canonical_url = normalize_url(item.get("canonical_url") or "") or None
                effective_url = canonical_url or clean_url

                # 1-b. 첨부 공문서(.hwpx / .pdf / .hwp / .docx) 텍스트 안전 추출 (mock 모드는 네트워크 호출 생략)
                att_url = item.get("attachment_url")
                att_name = item.get("attachment_name")
                att_text = ""
                att_status = "none"
                if att_url and not mock_mode:
                    parsed_att = fetch_and_extract_attachment(
                        att_url,
                        filename=att_name,
                        referer=effective_url,
                    )
                    att_status = parsed_att.get("status", "skipped")
                    att_text = parsed_att.get("text", "")

                # 1-c. 본문·첨부 원문 확보 품질 등급 판정
                raw_content = item.get("content") or ""
                c_status, c_source = classify_content_quality(
                    raw_content,
                    att_text,
                    item.get("title") or "",
                    source_hint=item.get("content_source") or "",
                )
                if att_status == "parsed" and att_text:
                    c_status = "full"
                    if c_source in ("", "rss"):
                        c_source = "attachment"
                    elif c_source != "attachment" and "attachment" not in c_source:
                        c_source = f"{c_source}+attachment"

                # 1-d. 교차 출처 동일 정책 스토리 그룹 매칭
                matched_gid = find_matching_story_group(item["title"], story_candidates)
                if matched_gid:
                    story_group_id = matched_gid
                else:
                    story_group_id = make_story_group_id(item["title"])

                doc = PolicyDocument(
                    title=item["title"],
                    content=raw_content,
                    source_name=norm_source,
                    url=clean_url,
                    canonical_url=canonical_url,
                    content_status=c_status,
                    content_source=c_source,
                    content_fetched_at=utc_now() if c_status in ("full", "partial") else None,
                    published_at=pub_at,
                    lang=item.get("lang", "ko"),
                    region=item.get("region", "전국/중앙"),
                    department=item.get("department", "교육청/담당부서"),
                    attachment_url=att_url,
                    attachment_name=att_name,
                    attachment_text=att_text or None,
                    attachment_parse_status=att_status,
                    story_group_id=story_group_id,
                    is_sample=bool(item.get("is_sample", False)),
                    doc_type=item.get("doc_type", "press"),
                )

                # 2. 해외 문서 국가/기관 키워드 태깅
                if doc.lang != "ko":
                    tag_res = translation_agent.translate_and_extract(doc.title, doc.content)
                    doc.keywords = ", ".join(tag_res.get("keywords", []))
                else:
                    doc.keywords = f"{doc.source_name}, 교육정책"

                # 3. 규칙 기반 직교 12대 영역 분류 · 복합 영향도 · 원문/첨부 발췌 · 예산/일정 추출
                analysis = classifier_agent.analyze_policy(
                    doc.title,
                    doc.content,
                    doc.source_name,
                    region=doc.region or "",
                    lang=doc.lang or "ko",
                    attachment_text=att_text,
                    doc_type=doc.doc_type or "press",
                )

                doc.category = analysis.get("category", "초중등교육")
                doc.scope = analysis.get("scope", "central")
                doc.secondary_categories = analysis.get("secondary_categories")
                doc.school_level = analysis.get("school_level", "전체")
                doc.summary_3lines = analysis.get("summary_3lines", "")
                doc.impact_level = analysis.get("impact_level", "MEDIUM")
                doc.impact_score = analysis.get("impact_score", 50)
                doc.impact_reasons = analysis.get("impact_reasons")
                doc.target_audience = analysis.get("target_audience", "학교, 교원, 학생")
                doc.budget_text = analysis.get("budget_text")
                doc.deadline_date = analysis.get("deadline_date")
                doc.analysis_source = analysis.get("analysis_source", "rule")
                if analysis.get("keywords"):
                    doc.keywords = analysis.get("keywords")

                db.add(doc)
                db.commit()
                db.refresh(doc)
                new_docs_count += 1
                story_candidates.append((doc.title, doc.story_group_id))
                if source_name in channel_metrics:
                    channel_metrics[source_name]["added_count"] += 1
                with _collection_lock:
                    _collection_state["added_count"] = new_docs_count

                # 오토세이브 실시간 브로드캐스트: 커밋 직후 대시보드에 즉시 전달
                event_bus.publish("doc_saved", {
                    "trigger": trigger,
                    "added_so_far": new_docs_count,
                    "document": _serialize_doc(doc),
                })

                # 워치리스트 알림 규칙 매칭 -> 알림함 저장 + SSE watch_alert + 선택적 Webhook 발송
                for rule in active_watch_rules:
                    matched_reason = evaluate_watch_rule(doc, rule)
                    if matched_reason:
                        notif = WatchNotification(
                            rule_id=rule.id,
                            doc_id=doc.id,
                            title=doc.translated_title or doc.title,
                            source_name=doc.source_name,
                            matched_reason=f"{rule.name} ({matched_reason})",
                            is_read=False,
                        )
                        db.add(notif)
                        db.commit()
                        db.refresh(notif)
                        event_bus.publish("watch_alert", {
                            "notification_id": notif.id,
                            "rule_id": rule.id,
                            "rule_name": rule.name,
                            "doc_id": doc.id,
                            "title": notif.title,
                            "source_name": doc.source_name,
                            "matched_reason": notif.matched_reason,
                        })
                        if rule.webhook_url:
                            dispatch_webhook_async(
                                rule.webhook_url,
                                title=notif.title,
                                source_name=doc.source_name,
                                url=doc.url,
                                reason=notif.matched_reason,
                            )
            except Exception as item_err:
                db.rollback()
                print(f"[Pipeline] Failed to save item '{item.get('title')}': {str(item_err)}")
                continue

    # 3단계: 42개 채널별 헬스 메트릭 영속화
    for src_name, met in channel_metrics.items():
        _record_channel_health(
            db,
            source_name=src_name,
            doc_type=met["doc_type"],
            status=met["status"],
            latency_ms=met["latency_ms"],
            fetched_count=met["fetched_count"],
            added_count=met["added_count"],
            error_message=met["error"],
        )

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
    """최근 자동/수동 수집 실행 이력 조회 (실패 채널 목록 포함)"""
    runs = db.query(CollectionRun).order_by(desc(CollectionRun.started_at)).limit(limit).all()
    results = []
    for r in runs:
        try:
            failed_list = json.loads(r.failed_sources_json) if r.failed_sources_json else []
            if not isinstance(failed_list, list):
                failed_list = []
        except Exception:
            failed_list = []
        results.append({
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
    return results


@app.get("/api/channels/health")
def get_channels_health(db: Session = Depends(get_db)):
    """42개 수집 채널의 실행 상태·성공률·응답지연·연속 실패 현황 조회"""
    rows = db.query(ChannelHealth).order_by(
        desc(ChannelHealth.consecutive_failures),
        ChannelHealth.source_name.asc(),
    ).all()
    channels = []
    healthy = 0
    warning = 0
    error_cnt = 0
    for r in rows:
        total_r = max(1, r.total_runs or 0)
        success_rate = round(((r.total_successes or 0) / total_r) * 100, 1)
        if r.last_status == "ok" and (r.consecutive_failures or 0) == 0:
            health_level = "healthy"
            healthy += 1
        elif (r.consecutive_failures or 0) >= 3 or r.last_status == "error":
            health_level = "error"
            error_cnt += 1
        else:
            health_level = "warning"
            warning += 1
        channels.append({
            "source_name": r.source_name,
            "doc_type": r.doc_type,
            "last_status": r.last_status,
            "health_level": health_level,
            "last_run_at": r.last_run_at.isoformat() if r.last_run_at else None,
            "last_success_at": r.last_success_at.isoformat() if r.last_success_at else None,
            "last_latency_ms": r.last_latency_ms or 0,
            "last_fetched_count": r.last_fetched_count or 0,
            "last_added_count": r.last_added_count or 0,
            "consecutive_failures": r.consecutive_failures or 0,
            "total_runs": r.total_runs or 0,
            "success_rate": success_rate,
            "last_error": r.last_error,
        })
    return {
        "total_channels": TOTAL_CHANNEL_COUNT,
        "monitored_count": len(channels),
        "healthy_count": healthy,
        "warning_count": warning,
        "error_count": error_cnt,
        "channels": channels,
    }


def _apply_document_filters(
    query,
    category: Optional[str] = None,
    region: Optional[str] = None,
    school_level: Optional[str] = None,
    doc_type: Optional[str] = None,
    impact_level: Optional[str] = None,
    days_ago: Optional[int] = None,
    search: Optional[str] = None,
    fts_doc_ids: Optional[list[int]] = None,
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
    if impact_level and impact_level != "전체":
        query = query.filter(PolicyDocument.impact_level == impact_level.upper())
    if days_ago and days_ago > 0:
        cutoff = utc_now() - datetime.timedelta(days=days_ago)
        query = query.filter(PolicyDocument.published_at >= cutoff)
    if search and search.strip():
        if fts_doc_ids is not None:
            if not fts_doc_ids:
                query = query.filter(PolicyDocument.id == -1)
            else:
                query = query.filter(PolicyDocument.id.in_(fts_doc_ids))
        else:
            positives, negatives = parse_search_query(search)
            for term in positives:
                fmt = f"%{term}%"
                query = query.filter(
                    or_(
                        PolicyDocument.title.ilike(fmt),
                        PolicyDocument.translated_title.ilike(fmt),
                        PolicyDocument.content.ilike(fmt),
                        PolicyDocument.attachment_text.ilike(fmt),
                        PolicyDocument.keywords.ilike(fmt),
                        PolicyDocument.source_name.ilike(fmt),
                    )
                )
            for neg in negatives:
                fmt = f"%{neg}%"
                query = query.filter(
                    not_(
                        or_(
                            PolicyDocument.title.ilike(fmt),
                            PolicyDocument.content.ilike(fmt),
                            PolicyDocument.keywords.ilike(fmt),
                        )
                    )
                )
    return query


@app.get("/api/documents")
def get_documents(
    response: Response,
    category: Optional[str] = None,
    region: Optional[str] = None,
    school_level: Optional[str] = None,
    doc_type: Optional[str] = None,
    impact_level: Optional[str] = None,
    search: Optional[str] = None,
    days_ago: Optional[int] = None,
    sort_by: Optional[str] = "latest",
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=1000),
    include_meta: bool = Query(False),
    db: Session = Depends(get_db),
):
    """
    수집된 정책 문서 다차원 필터링 · FTS5 전문 검색 · 페이지네이션 API.
    - 기본(include_meta=false): 하위 호환 리스트 반환 + X-Total-Count 헤더 제공
    - include_meta=true: {items, total, offset, limit, has_more, fts5_used} 구조 반환
    """
    fts_doc_ids: Optional[list[int]] = None
    fts_snippets: dict[int, str] = {}
    fts_scores: dict[int, float] = {}
    fts_used = False

    if search and search.strip():
        fts_res = search_fts5_ranked(db, search.strip(), limit=1000)
        if fts_res is not None:
            fts_doc_ids, fts_snippets, fts_scores = fts_res
            fts_used = True

    query = _apply_document_filters(
        db.query(PolicyDocument),
        category=category,
        region=region,
        school_level=school_level,
        doc_type=doc_type,
        impact_level=impact_level,
        days_ago=days_ago,
        search=search,
        fts_doc_ids=fts_doc_ids,
    )

    total_count = query.count()
    response.headers["X-Total-Count"] = str(total_count)

    # 정렬 기준 분기
    if sort_by == "relevance" and fts_used and fts_scores:
        order_case = case(
            *[(PolicyDocument.id == did, idx) for idx, did in enumerate(fts_doc_ids or [])],
            else_=999999,
        )
        query = query.order_by(order_case.asc(), desc(PolicyDocument.published_at))
    elif sort_by == "importance":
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

    docs = query.offset(offset).limit(limit).all()

    # 스토리 그룹 동료 문서 수 일괄 조회 (교차 출처 관련 기사 배지 표시용)
    group_ids = {d.story_group_id for d in docs if d.story_group_id}
    peer_counts: dict[str, int] = {}
    if group_ids:
        rows = (
            db.query(PolicyDocument.story_group_id, func.count(PolicyDocument.id))
            .filter(PolicyDocument.story_group_id.in_(group_ids))
            .group_by(PolicyDocument.story_group_id)
            .all()
        )
        peer_counts = {gid: max(0, int(cnt) - 1) for gid, cnt in rows if gid}

    serialized = [
        _serialize_doc(
            d,
            search_snippet=fts_snippets.get(d.id),
            story_peer_count=peer_counts.get(d.story_group_id or "", 0),
        )
        for d in docs
    ]

    if include_meta:
        return {
            "items": serialized,
            "total": total_count,
            "offset": offset,
            "limit": limit,
            "has_more": (offset + len(serialized)) < total_count,
            "fts5_used": fts_used,
        }
    return serialized


def _enrich_single_document(
    doc: PolicyDocument,
    *,
    include_attachments: bool = True,
    force_web: bool = False,
) -> dict:
    """단일 정책 문서의 원문 본문 및 첨부 공문서를 보강하고 분류·요약·키워드를 재계산합니다."""
    changed = False
    web_status = "skipped"
    att_status = doc.attachment_parse_status or "none"
    target_url = doc.canonical_url or doc.url or ""

    cur_status = doc.content_status or classify_content_quality(
        doc.content or "",
        doc.attachment_text or "",
        doc.title or "",
        source_hint=doc.content_source or "",
    )[0]

    # 1. 웹 원문 보강
    if target_url and (force_web or cur_status != "full"):
        res = fetch_full_article(
            target_url,
            title=doc.title or "",
            doc_type=doc.doc_type or "press",
            source_name=doc.source_name or "",
        )
        web_status = res.get("status", "failed")
        resolved_canonical = normalize_url(res.get("canonical_url") or "")
        if resolved_canonical and resolved_canonical != (doc.canonical_url or "") and "news.google.com" not in resolved_canonical:
            doc.canonical_url = resolved_canonical
            changed = True

        fetched_body = (res.get("content") or "").strip()
        if fetched_body and (len(fetched_body) > len((doc.content or "").strip()) + 30 or cur_status == "stub"):
            doc.content = fetched_body
            doc.content_source = res.get("content_source") or "html_body"
            doc.content_fetched_at = utc_now()
            changed = True

        # 첨부 공문서 링크 신규 발견 또는 기존 잘못된 링크(HTML 페이지 자체) 교정
        new_att_url = res.get("attachment_url")
        new_att_name = res.get("attachment_name")
        if new_att_url and (
            not doc.attachment_url
            or doc.attachment_url.rstrip("/") == (doc.url or "").rstrip("/")
            or doc.attachment_url.rstrip("/") == (doc.canonical_url or "").rstrip("/")
        ):
            doc.attachment_url = new_att_url
            doc.attachment_name = new_att_name or doc.attachment_name
            if doc.attachment_parse_status in ("failed", "skipped"):
                doc.attachment_parse_status = "none"
            changed = True

    # 2. 첨부 공문서 텍스트 보강 (.hwpx / .pdf / .hwp / .docx)
    if (
        include_attachments
        and doc.attachment_url
        and (force_web or not doc.attachment_text or (doc.attachment_parse_status or "none") in ("none", "failed"))
    ):
        att_res = fetch_and_extract_attachment(
            doc.attachment_url,
            filename=doc.attachment_name,
            referer=doc.canonical_url or doc.url,
        )
        att_status = att_res.get("status", "skipped")
        doc.attachment_parse_status = att_status
        if att_status == "parsed" and att_res.get("text"):
            doc.attachment_text = att_res["text"]
            doc.content_fetched_at = utc_now()
            changed = True

    # 3. 원문 품질 등급 재판정 및 분류/요약/정책 키워드 갱신
    new_c_status, new_c_source = classify_content_quality(
        doc.content or "",
        doc.attachment_text or "",
        doc.title or "",
        source_hint=doc.content_source or "",
    )
    if doc.attachment_parse_status == "parsed" and doc.attachment_text:
        new_c_status = "full"
        if new_c_source in ("", "rss", "fallback_stub"):
            new_c_source = "attachment"
        elif "attachment" not in new_c_source:
            new_c_source = f"{new_c_source}+attachment"

    if new_c_status != doc.content_status or new_c_source != doc.content_source:
        doc.content_status = new_c_status
        doc.content_source = new_c_source
        changed = True

    if changed:
        analysis = classifier_agent.analyze_policy(
            doc.title or "",
            doc.content or "",
            doc.source_name or "",
            region=doc.region or "",
            lang=doc.lang or "ko",
            attachment_text=doc.attachment_text or "",
            doc_type=doc.doc_type or "press",
        )
        if analysis.get("summary_3lines"):
            doc.summary_3lines = analysis["summary_3lines"]
        if analysis.get("budget_text"):
            doc.budget_text = analysis["budget_text"]
        if analysis.get("deadline_date"):
            doc.deadline_date = analysis["deadline_date"]
        if analysis.get("keywords"):
            doc.keywords = analysis["keywords"]
        if analysis.get("secondary_categories"):
            doc.secondary_categories = analysis["secondary_categories"]
        if analysis.get("impact_level"):
            doc.impact_level = analysis["impact_level"]
        if analysis.get("impact_score") is not None:
            doc.impact_score = analysis["impact_score"]
        if analysis.get("impact_reasons"):
            doc.impact_reasons = analysis["impact_reasons"]
        if doc.school_level in (None, "", "전체") and analysis.get("school_level") != "전체":
            doc.school_level = analysis["school_level"]

    return {
        "changed": changed,
        "web_status": web_status,
        "attachment_status": att_status,
        "content_status": doc.content_status or new_c_status,
    }


@app.post("/api/documents/enrich-fulltext")
def enrich_documents_fulltext(
    limit: int = Query(25, ge=1, le=100),
    include_attachments: bool = Query(True),
    db: Session = Depends(get_db),
):
    """
    원문 미수집(stub/partial) 또는 첨부 미파싱 문서를 일괄 보강해
    본문·첨부 전문·정책 키워드·요약·FTS5 색인을 업그레이드합니다.
    """
    conditions = [
        PolicyDocument.content_status.is_(None),
        PolicyDocument.content_status.in_(["stub", "partial"]),
    ]
    if include_attachments:
        conditions.append(
            and_(
                PolicyDocument.attachment_url.isnot(None),
                PolicyDocument.attachment_url != "",
                or_(
                    PolicyDocument.attachment_parse_status.is_(None),
                    PolicyDocument.attachment_parse_status == "none",
                ),
            )
        )
    targets = (
        db.query(PolicyDocument)
        .filter(or_(*conditions))
        .order_by(desc(PolicyDocument.published_at))
        .limit(limit)
        .all()
    )

    updated_cnt = 0
    upgraded_full_cnt = 0
    parsed_att_cnt = 0
    failed_cnt = 0
    for doc in targets:
        prev_status = doc.content_status or "stub"
        prev_att = doc.attachment_parse_status or "none"
        try:
            res = _enrich_single_document(doc, include_attachments=include_attachments, force_web=False)
            if res["changed"]:
                updated_cnt += 1
            if prev_status != "full" and res["content_status"] == "full":
                upgraded_full_cnt += 1
            if prev_att != "parsed" and res["attachment_status"] == "parsed":
                parsed_att_cnt += 1
            if res["web_status"] == "failed" and res["attachment_status"] != "parsed":
                failed_cnt += 1
        except Exception:
            failed_cnt += 1

    db.commit()
    if updated_cnt > 0:
        rebuild_fts5_index(db)

    return {
        "scanned": len(targets),
        "updated": updated_cnt,
        "upgraded_to_full": upgraded_full_cnt,
        "parsed_attachments": parsed_att_cnt,
        "failed": failed_cnt,
    }


@app.get("/api/documents/{doc_id}")
def get_document_detail(doc_id: int, db: Session = Depends(get_db)):
    """단일 정책 문서 전문 조회 API (워드클라우드·연결망 드릴다운 + 동일 스토리 관련 문서 포함)"""
    doc = db.query(PolicyDocument).filter(PolicyDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    peers = []
    if doc.story_group_id:
        peer_rows = (
            db.query(PolicyDocument)
            .filter(
                PolicyDocument.story_group_id == doc.story_group_id,
                PolicyDocument.id != doc.id,
            )
            .order_by(desc(PolicyDocument.published_at))
            .limit(5)
            .all()
        )
        peers = [
            {
                "id": p.id,
                "title": p.translated_title or p.title,
                "source_name": normalize_source_name(p.source_name),
                "doc_type": p.doc_type or "press",
                "published_at": p.published_at.isoformat() if p.published_at else None,
                "url": p.canonical_url or p.url,
            }
            for p in peer_rows
        ]
    data = _serialize_doc(doc, story_peer_count=len(peers))
    data["related_story_docs"] = peers
    return data


@app.post("/api/documents/{doc_id}/fetch-fulltext")
def fetch_single_document_fulltext(doc_id: int, db: Session = Depends(get_db)):
    """단일 정책 문서의 웹 원문과 첨부 공문서를 즉시 다시 가져와 본문·요약·키워드를 갱신합니다."""
    doc = db.query(PolicyDocument).filter(PolicyDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    res = _enrich_single_document(doc, include_attachments=True, force_web=True)
    db.commit()
    db.refresh(doc)
    if res["changed"]:
        rebuild_fts5_index(db)

    return {
        "updated": res["changed"],
        "web_status": res["web_status"],
        "attachment_status": res["attachment_status"],
        "content_status": res["content_status"],
        "document": _serialize_doc(doc),
    }


@app.get("/api/documents/{doc_id}/related")
def get_related_documents(
    doc_id: int,
    top_k: int = Query(5, ge=1, le=12),
    db: Session = Depends(get_db),
):
    """TF-IDF 코사인 유사도 및 한·영 교차 개념 기반 유사·연관 정책 Top K 추천"""
    doc = db.query(PolicyDocument).filter(PolicyDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    corpus = db.query(PolicyDocument).order_by(desc(PolicyDocument.published_at)).limit(500).all()
    return {"doc_id": doc_id, "related": find_related_policies(doc, corpus, top_k=top_k)}


@app.get("/api/analytics/compare/regions")
def get_regional_comparison_api(
    regions: Optional[str] = Query(None, description="쉼표 구분 비교 시도 (최대 4개)"),
    category: Optional[str] = Query(None),
    keyword: Optional[str] = Query(None),
    days_ago: Optional[int] = Query(None, ge=1, le=3650),
    db: Session = Depends(get_db),
):
    """전국 16개 시도교육청(+교육부) × 11대 분야 확산 히트맵 및 최대 4개 지역 나란히 비교"""
    query = db.query(PolicyDocument)
    if days_ago and days_ago > 0:
        query = query.filter(PolicyDocument.published_at >= utc_now() - datetime.timedelta(days=days_ago))
    docs = query.order_by(desc(PolicyDocument.published_at)).limit(1000).all()
    selected = [r.strip() for r in regions.split(",") if r.strip()] if regions else None
    return build_regional_comparison(docs, selected_regions=selected, category=category, keyword=keyword)


@app.get("/api/analytics/compare/global")
def get_global_comparison_api(
    domain: Optional[str] = Query(None),
    keyword: Optional[str] = Query(None),
    days_ago: Optional[int] = Query(None, ge=1, le=3650),
    db: Session = Depends(get_db),
):
    """동일 실질 정책 영역 기준 국내 vs 해외 교육정책 대조 비교 보드"""
    query = db.query(PolicyDocument)
    if days_ago and days_ago > 0:
        query = query.filter(PolicyDocument.published_at >= utc_now() - datetime.timedelta(days=days_ago))
    docs = query.order_by(desc(PolicyDocument.published_at)).limit(1000).all()
    return build_global_comparison(docs, domain=domain, keyword=keyword)


@app.get("/api/analytics/lifecycle")
def get_policy_lifecycle_api(
    keyword: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    days_ago: Optional[int] = Query(None, ge=1, le=3650),
    db: Session = Depends(get_db),
):
    """정책 생애주기 5레인 타임라인 (해외·학술 → 국책연구 → 입법 → 교육부·시도 → 언론)"""
    query = db.query(PolicyDocument)
    if days_ago and days_ago > 0:
        query = query.filter(PolicyDocument.published_at >= utc_now() - datetime.timedelta(days=days_ago))
    docs = query.order_by(desc(PolicyDocument.published_at)).limit(1000).all()
    return build_policy_lifecycle(docs, keyword=keyword, category=category)


@app.get("/api/analytics/insights")
def get_analytics_insights(
    category: Optional[str] = None,
    region: Optional[str] = None,
    school_level: Optional[str] = None,
    doc_type: Optional[str] = None,
    impact_level: Optional[str] = None,
    days_ago: Optional[int] = None,
    search: Optional[str] = None,
    keyword_mode: str = Query("policy", pattern="^(policy|broad)$"),
    facet: Optional[str] = Query(None),
    top_n: int = Query(45, ge=10, le=200),
    min_edge: int = Query(2, ge=1, le=10),
    include_docs: bool = Query(False),
    db: Session = Depends(get_db),
):
    """
    필터링된 정책 코퍼스에서 정책 핵심 키워드를 추출하여
    워드클라우드, 동시출현 연결망(노드·엣지·PMI·패싯·군집·중심성·선택적 문서 노드), 사실 기반 인사이트를 반환합니다.
    """
    query = _apply_document_filters(
        db.query(PolicyDocument),
        category=category,
        region=region,
        school_level=school_level,
        doc_type=doc_type,
        impact_level=impact_level,
        days_ago=days_ago,
        search=search,
    )
    docs = query.order_by(desc(PolicyDocument.published_at)).limit(5000).all()
    return analyze_keyword_landscape(
        docs,
        top_n=top_n,
        min_edge=min_edge,
        include_docs=include_docs,
        keyword_mode=keyword_mode,
        facet=facet if facet and facet != "all" else None,
    )


@app.get("/api/keywords/taxonomy")
def get_keyword_taxonomy():
    """정책 키워드 온톨로지(5대 패싯 · 정준 사전 · 동의어 · 불용어) 메타데이터 조회"""
    return export_taxonomy_payload()


@app.post("/api/keywords/reindex")
def reindex_policy_keywords(db: Session = Depends(get_db)):
    """
    저장된 전체 정책 문서의 12대 영역 카테고리, 정책 중심 키워드, 원문 품질 상태를 최신 엔진으로 일괄 재색인합니다.
    """
    docs = db.query(PolicyDocument).all()
    updated = 0
    recategorized = 0
    for doc in docs:
        analysis = classifier_agent.analyze_policy(
            doc.title or "",
            doc.content or "",
            doc.source_name or "",
            region=doc.region or "",
            lang=doc.lang or "ko",
            attachment_text=doc.attachment_text or "",
            doc_type=doc.doc_type or "press",
        )
        new_cat = analysis.get("category") or doc.category or "초중등교육"
        extracted = extract_policy_keywords(
            doc.title or "",
            content=doc.content or "",
            attachment_text=doc.attachment_text or "",
            category=new_cat,
            lang=doc.lang or "ko",
            max_keywords=6,
            keyword_mode="policy",
            allow_category_fallback=True,
        )
        new_kw = ", ".join(extracted)
        c_status, c_source = classify_content_quality(
            doc.content or "",
            doc.attachment_text or "",
            doc.title or "",
            source_hint=doc.content_source or "",
        )
        if doc.attachment_parse_status == "parsed" and doc.attachment_text:
            c_status = "full"

        changed = False
        if new_cat and new_cat != (doc.category or ""):
            doc.category = new_cat
            recategorized += 1
            changed = True
        if new_kw and new_kw != (doc.keywords or ""):
            doc.keywords = new_kw
            changed = True
        if analysis.get("secondary_categories") and analysis["secondary_categories"] != (doc.secondary_categories or ""):
            doc.secondary_categories = analysis["secondary_categories"]
            changed = True
        if analysis.get("budget_text") and not doc.budget_text:
            doc.budget_text = analysis["budget_text"]
            changed = True
        if analysis.get("deadline_date") and not doc.deadline_date:
            doc.deadline_date = analysis["deadline_date"]
            changed = True
        if c_status != (doc.content_status or ""):
            doc.content_status = c_status
            doc.content_source = c_source
            changed = True
        if changed:
            updated += 1
    db.commit()
    if updated > 0:
        rebuild_fts5_index(db)
    return {
        "total_count": len(docs),
        "updated_count": updated,
        "recategorized_count": recategorized,
        "categories": CATEGORIES,
    }


@app.post("/api/attachments/enrich")
def enrich_existing_attachments(
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """
    이미 저장된 첨부파일(.hwpx / .pdf / .hwp / .docx) 보유 문서 중 미파싱 문서를 일괄 파싱하여
    attachment_text · summary_3lines · budget_text · deadline_date · content_status · FTS5 색인을 보강합니다.
    """
    targets = (
        db.query(PolicyDocument)
        .filter(
            PolicyDocument.attachment_url.isnot(None),
            PolicyDocument.attachment_url != "",
            or_(
                PolicyDocument.attachment_parse_status.is_(None),
                PolicyDocument.attachment_parse_status == "none",
            ),
        )
        .order_by(desc(PolicyDocument.published_at))
        .limit(limit)
        .all()
    )
    parsed_cnt = 0
    failed_cnt = 0
    skipped_cnt = 0
    for doc in targets:
        res = fetch_and_extract_attachment(
            doc.attachment_url,
            filename=doc.attachment_name,
            referer=doc.canonical_url or doc.url,
        )
        status = res.get("status", "skipped")
        doc.attachment_parse_status = status
        if status == "parsed" and res.get("text"):
            doc.attachment_text = res["text"]
            doc.content_status = "full"
            doc.content_source = (
                f"{doc.content_source}+attachment"
                if doc.content_source and "attachment" not in doc.content_source and doc.content_source not in ("rss", "fallback_stub")
                else "attachment"
            )
            doc.content_fetched_at = utc_now()
            analysis = classifier_agent.analyze_policy(
                doc.title or "",
                doc.content or "",
                doc.source_name or "",
                region=doc.region or "",
                lang=doc.lang or "ko",
                attachment_text=res["text"],
                doc_type=doc.doc_type or "press",
            )
            if analysis.get("summary_3lines"):
                doc.summary_3lines = analysis["summary_3lines"]
            if analysis.get("budget_text"):
                doc.budget_text = analysis["budget_text"]
            if analysis.get("deadline_date"):
                doc.deadline_date = analysis["deadline_date"]
            if analysis.get("keywords"):
                doc.keywords = analysis["keywords"]
            if analysis.get("secondary_categories"):
                doc.secondary_categories = analysis["secondary_categories"]
            if doc.school_level in (None, "", "전체") and analysis.get("school_level") != "전체":
                doc.school_level = analysis["school_level"]
            parsed_cnt += 1
        elif status == "failed":
            failed_cnt += 1
        else:
            skipped_cnt += 1
    db.commit()
    if parsed_cnt > 0:
        rebuild_fts5_index(db)
    return {
        "scanned": len(targets),
        "parsed": parsed_cnt,
        "failed": failed_cnt,
        "skipped": skipped_cnt,
    }


@app.get("/api/stats")
def get_stats(db: Session = Depends(get_db)):
    """
    대시보드 통계 카드 및 인사이트용 지표 API
    """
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

    # 카테고리별 집계
    cat_counts = db.query(PolicyDocument.category, func.count(PolicyDocument.id)).group_by(PolicyDocument.category).all()
    categories = {cat or "미분류": cnt for cat, cnt in cat_counts}

    # 지역별 집계 + 상황실 텔레메트리 요약 (region_metrics)
    reg_counts = db.query(PolicyDocument.region, func.count(PolicyDocument.id)).group_by(PolicyDocument.region).all()
    regions = {reg or "기타": cnt for reg, cnt in reg_counts}

    reg_metric_rows = (
        db.query(
            PolicyDocument.region,
            func.count(PolicyDocument.id),
            func.sum(case((PolicyDocument.impact_level == "HIGH", 1), else_=0)),
            func.avg(PolicyDocument.impact_score),
            func.max(PolicyDocument.published_at),
        )
        .group_by(PolicyDocument.region)
        .all()
    )
    region_metrics = {}
    for reg, cnt, high_cnt, avg_imp, latest_dt in reg_metric_rows:
        key = reg or "기타"
        region_metrics[key] = {
            "count": int(cnt or 0),
            "high_count": int(high_cnt or 0),
            "avg_impact": round(float(avg_imp or 50.0), 1),
            "latest_at": latest_dt.isoformat() if latest_dt else None,
        }

    # 문서 유형별 집계
    type_counts = db.query(PolicyDocument.doc_type, func.count(PolicyDocument.id)).group_by(PolicyDocument.doc_type).all()
    doc_types: dict[str, int] = {}
    for dtype, cnt in type_counts:
        key = dtype or "press"
        doc_types[key] = doc_types.get(key, 0) + cnt

    # 학교급별 집계
    lvl_counts = db.query(PolicyDocument.school_level, func.count(PolicyDocument.id)).group_by(PolicyDocument.school_level).all()
    school_levels = {lvl or "전체": cnt for lvl, cnt in lvl_counts}

    cfg = db.query(AutoCollectConfig).filter(AutoCollectConfig.id == 1).first()

    return {
        "total_count": total_docs,
        "korean_count": korean_docs,
        "global_count": global_docs,
        "parsed_attachments_count": parsed_attachments,
        "fulltext_count": fulltext_count,
        "partial_count": partial_count,
        "stub_count": stub_count,
        "fts5_enabled": is_fts5_enabled(),
        "categories": categories,
        "available_categories": CATEGORIES,
        "available_school_levels": SCHOOL_LEVELS,
        "school_levels": school_levels,
        "regions": regions,
        "region_metrics": region_metrics,
        "doc_types": doc_types,
        "total_channels": TOTAL_CHANNEL_COUNT,
        "autosave": {
            "enabled": bool(cfg.enabled) if cfg else True,
            "interval_minutes": int(cfg.interval_minutes) if cfg else 20,
            "next_run_at": _get_next_run_iso(),
        },
    }


@app.get("/api/reports/templates")
def list_report_templates():
    """보고서 스튜디오용 5종 템플릿 및 선택 가능 섹션 메타데이터를 반환합니다."""
    return {
        "templates": REPORT_TEMPLATES,
        "sections": ALL_REPORT_SECTIONS,
    }


@app.post("/api/reports/generate")
def generate_report_api(
    theme: Optional[str] = Query("전체 종합"),
    template: str = Query("executive"),
    days_ago: Optional[int] = Query(None, ge=1, le=3650),
    doc_type: Optional[str] = Query(None),
    region: Optional[str] = Query(None),
    school_level: Optional[str] = Query(None),
    impact_level: Optional[str] = Query(None),
    keyword: Optional[str] = Query(None, description="특정 정책 의제 키워드 필터"),
    doc_ids: Optional[str] = Query(None, description="스크랩 컬렉션 맞춤 보고서용 문서 ID 쉼표 목록"),
    collection_id: Optional[int] = Query(None, description="보관함 컬렉션 ID 기반 보고서 생성"),
    sections: Optional[str] = Query(None, description="포함할 섹션 ID 쉼표 목록"),
    date_from: Optional[str] = Query(None, description="시작일 YYYY-MM-DD"),
    date_to: Optional[str] = Query(None, description="종료일 YYYY-MM-DD"),
    use_local_ai: bool = Query(False, description="로컬 AI 시사점 보강 섹션 추가 여부"),
    keyword_mode: str = Query("policy", pattern="^(policy|broad)$"),
    db: Session = Depends(get_db),
):
    """
    수집 문서를 기반으로 5종 템플릿·정책 핵심 키워드·생애주기·비교·심층 원문 발췌·보관함 메모를
    결합한 차세대 교육정책 보고서를 생성하는 API.
    """
    prev_documents = None
    explicit_ids: list[int] = []
    collection_name_label: Optional[str] = None
    if doc_ids:
        for tok in doc_ids.split(","):
            tok = tok.strip()
            if tok.isdigit():
                explicit_ids.append(int(tok))

    # 컬렉션 ID 지정 또는 workspace_review 템플릿 기본 처리
    if not explicit_ids and collection_id is not None:
        col_obj = db.query(WorkspaceCollection).filter(WorkspaceCollection.id == collection_id).first()
        if col_obj:
            collection_name_label = col_obj.name
        bm_rows = (
            db.query(WorkspaceBookmark)
            .filter(WorkspaceBookmark.collection_id == collection_id)
            .order_by(desc(WorkspaceBookmark.updated_at))
            .all()
        )
        explicit_ids = [b.doc_id for b in bm_rows]
    elif not explicit_ids and template == "workspace_review":
        bm_rows = db.query(WorkspaceBookmark).order_by(desc(WorkspaceBookmark.updated_at)).limit(150).all()
        if bm_rows:
            explicit_ids = [b.doc_id for b in bm_rows]

    has_explicit_filter = bool(
        explicit_ids
        or collection_id is not None
        or (theme and theme != "전체 종합")
        or (keyword and keyword.strip())
        or (doc_type and doc_type != "전체")
        or (region and region != "전체")
        or (school_level and school_level != "전체")
        or (impact_level and impact_level != "전체")
        or date_from
        or date_to
    )

    if explicit_ids:
        documents = (
            db.query(PolicyDocument)
            .filter(PolicyDocument.id.in_(explicit_ids))
            .order_by(desc(PolicyDocument.published_at))
            .all()
        )
    elif collection_id is not None:
        documents = []
    else:
        query = _apply_document_filters(
            db.query(PolicyDocument),
            doc_type=doc_type,
            region=region,
            school_level=school_level,
            impact_level=impact_level,
            days_ago=days_ago,
            search=keyword.strip() if keyword and keyword.strip() else None,
        )
        if date_from:
            try:
                query = query.filter(PolicyDocument.published_at >= datetime.datetime.fromisoformat(date_from))
            except ValueError:
                pass
        if date_to:
            try:
                dt_end = datetime.datetime.fromisoformat(date_to) + datetime.timedelta(days=1)
                query = query.filter(PolicyDocument.published_at < dt_end)
            except ValueError:
                pass

        if theme and theme != "전체 종합":
            query = query.filter(
                or_(
                    PolicyDocument.category.ilike(f"%{theme}%"),
                    PolicyDocument.secondary_categories.ilike(f"%{theme}%"),
                    PolicyDocument.title.ilike(f"%{theme}%"),
                    PolicyDocument.keywords.ilike(f"%{theme}%"),
                )
            )

        documents = query.order_by(desc(PolicyDocument.published_at)).limit(150).all()

        # 직전 동기간 비교 데이터 조회 (days_ago 지정 시)
        if days_ago and days_ago > 0:
            now_dt = utc_now()
            prev_end = now_dt - datetime.timedelta(days=days_ago)
            prev_start = prev_end - datetime.timedelta(days=days_ago)
            prev_q = _apply_document_filters(
                db.query(PolicyDocument),
                doc_type=doc_type,
                region=region,
                school_level=school_level,
                impact_level=impact_level,
            ).filter(
                PolicyDocument.published_at >= prev_start,
                PolicyDocument.published_at < prev_end,
            )
            if theme and theme != "전체 종합":
                prev_q = prev_q.filter(
                    or_(
                        PolicyDocument.category.ilike(f"%{theme}%"),
                        PolicyDocument.secondary_categories.ilike(f"%{theme}%"),
                    )
                )
            prev_documents = prev_q.limit(150).all()

        # 명시적 필터가 전혀 없고 기간 내 자료만 0건일 때만 최신 전체 문서로 안전 폴백
        if not documents and not has_explicit_filter:
            documents = db.query(PolicyDocument).order_by(desc(PolicyDocument.published_at)).limit(100).all()

    if not documents:
        total_in_db = db.query(func.count(PolicyDocument.id)).scalar() or 0
        if total_in_db == 0:
            raise HTTPException(
                status_code=409,
                detail="수집된 정책 문서가 없습니다. 먼저 데이터 동기화(/api/collect)를 실행해 주세요.",
            )
        raise HTTPException(
            status_code=404,
            detail="선택한 필터 조건에 일치하는 정책 문서가 없습니다. 기간·키워드·필터 범위를 넓혀 주세요.",
        )

    # 선택 문서에 연결된 실무자 워크스페이스 메모 로드
    doc_id_list = [d.id for d in documents if d.id is not None]
    workspace_memos: dict[int, dict] = {}
    if doc_id_list:
        col_names = {c.id: c.name for c in db.query(WorkspaceCollection).all()}
        bm_matches = (
            db.query(WorkspaceBookmark)
            .filter(WorkspaceBookmark.doc_id.in_(doc_id_list))
            .all()
        )
        for b in bm_matches:
            workspace_memos[b.doc_id] = {
                "status": b.status,
                "memo": b.memo or "",
                "tags": b.tags or "",
                "collection_name": col_names.get(b.collection_id, "기본 보관함"),
            }

    suffixes = []
    if collection_name_label:
        suffixes.append(f"보관함:{collection_name_label}")
    elif explicit_ids:
        suffixes.append(f"선택 {len(documents)}건")
    if keyword and keyword.strip():
        suffixes.append(f"#{keyword.strip()}")
    if region and region != "전체":
        suffixes.append(region)
    if doc_type and doc_type != "전체":
        doc_type_map = {"press": "보도자료", "research": "국책연구", "media": "교육언론", "legislation": "정책·입법", "academic": "해외·학술"}
        suffixes.append(doc_type_map.get(doc_type, doc_type))
    if school_level and school_level != "전체":
        suffixes.append(school_level)
    if impact_level and impact_level != "전체":
        suffixes.append(f"영향도 {impact_level.upper()}")
    if date_from or date_to:
        suffixes.append(f"{date_from or '~'}~{date_to or '현재'}")
    elif days_ago:
        suffixes.append(f"최근 {days_ago}일")
    scope_suffix = (" · " + " / ".join(suffixes)) if suffixes else ""
    report_title_theme = f"{theme or '전체 종합'}{scope_suffix}"

    section_list = [s.strip() for s in sections.split(",") if s.strip()] if sections else None
    ai_cfg = _get_or_create_ai_config(db) if use_local_ai else None

    report_md, report_source, meta_dict = report_agent.generate_report_bundle(
        documents,
        theme=report_title_theme,
        template=template,
        prev_documents=prev_documents,
        sections=section_list,
        workspace_memos=workspace_memos,
        ai_config=ai_cfg,
        use_local_ai=use_local_ai,
        keyword_mode=keyword_mode,
        focus_keyword=(keyword.strip() if keyword and keyword.strip() else (theme if theme and theme != "전체 종합" else None)),
    )

    today_str = datetime.date.today().strftime("%Y-%m-%d")
    report = PolicyReport(
        report_date=today_str,
        title=f"[{report_title_theme} 교육정책 보고서] {today_str}",
        content=report_md,
        report_source=report_source,
        template_type=meta_dict.get("template_type", "executive"),
        meta_json=json.dumps(meta_dict, ensure_ascii=False),
    )
    db.add(report)
    db.commit()
    db.refresh(report)

    return _serialize_report(report)


@app.get("/api/reports/{report_id}/export")
def export_report_file(
    report_id: int,
    format: str = Query("hwpx", pattern="^(hwpx|docx|md|html)$"),
    approval_box: bool = Query(False, description="공문서 상단 결재란 포함 여부"),
    department: str = Query("", max_length=80, description="기관/부서 표기"),
    db: Session = Depends(get_db),
):
    """저장된 보고서를 네이티브 공문서(.hwpx / .docx / .html / .md)로 즉시 내려받습니다."""
    report = db.query(PolicyReport).filter(PolicyReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")

    safe_base = "".join(ch if ch.isalnum() or ch in ("-", "_", " ", "[", "]") else "_" for ch in (report.title or f"report_{report_id}")).strip() or f"report_{report_id}"
    filename = f"{safe_base}.{format}"
    quoted_fn = urllib.parse.quote(filename)

    if format == "hwpx":
        raw = export_report_to_hwpx_bytes(
            report.title,
            report.report_date,
            report.content,
            include_approval_box=approval_box,
            department_label=department.strip(),
        )
        media = "application/hwp+zip"
    elif format == "docx":
        raw = export_report_to_docx_bytes(
            report.title,
            report.report_date,
            report.content,
            include_approval_box=approval_box,
            department_label=department.strip(),
        )
        media = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    elif format == "html":
        raw = export_report_to_html_bytes(
            report.title,
            report.report_date,
            report.content,
            meta_json=report.meta_json,
            include_approval_box=approval_box,
        )
        media = "text/html; charset=utf-8"
    else:
        raw = (report.content or "").encode("utf-8")
        media = "text/markdown; charset=utf-8"

    return FastApiResponse(
        content=raw,
        media_type=media,
        headers={
            "Content-Disposition": f"attachment; filename=\"K-EPASS_report.{format}\"; filename*=UTF-8''{quoted_fn}"
        },
    )


@app.get("/api/reports")
def get_reports(db: Session = Depends(get_db)):
    """
    생성된 리포트 목록 조회 API
    """
    reports = db.query(PolicyReport).order_by(desc(PolicyReport.created_at)).all()
    return [_serialize_report(r) for r in reports]


@app.get("/api/reports/{report_id}")
def get_report_detail(report_id: int, db: Session = Depends(get_db)):
    """
    특정 리포트의 상세 내용을 조회하는 API
    """
    report = db.query(PolicyReport).filter(PolicyReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    return _serialize_report(report)


@app.patch("/api/reports/{report_id}")
def update_report(report_id: int, payload: ReportUpdatePayload, db: Session = Depends(get_db)):
    """특정 리포트의 제목 또는 본문을 수정합니다."""
    report = db.query(PolicyReport).filter(PolicyReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    if payload.title is not None:
        report.title = payload.title.strip()
    if payload.content is not None:
        report.content = payload.content
    db.commit()
    db.refresh(report)
    return _serialize_report(report)


@app.delete("/api/reports/{report_id}")
def delete_report(report_id: int, db: Session = Depends(get_db)):
    """특정 리포트를 아카이브에서 삭제합니다."""
    report = db.query(PolicyReport).filter(PolicyReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found")
    db.delete(report)
    db.commit()
    return {"deleted": True, "id": report_id}


# ==============================================================================
# M3: 실무자 워크스페이스 (SQLite 영속 스크랩 컬렉션 · 메모 · 검토 상태)
# ==============================================================================
@app.get("/api/workspace/collections")
def list_workspace_collections(db: Session = Depends(get_db)):
    cols = db.query(WorkspaceCollection).order_by(WorkspaceCollection.id.asc()).all()
    counts = dict(
        db.query(WorkspaceBookmark.collection_id, func.count(WorkspaceBookmark.id))
        .group_by(WorkspaceBookmark.collection_id)
        .all()
    )
    return [
        {
            "id": c.id,
            "name": c.name,
            "color": c.color,
            "description": c.description or "",
            "count": counts.get(c.id, 0),
            "created_at": c.created_at.isoformat() if c.created_at else None,
        }
        for c in cols
    ]


@app.post("/api/workspace/collections")
def create_workspace_collection(payload: CollectionCreatePayload, db: Session = Depends(get_db)):
    col = WorkspaceCollection(
        name=payload.name.strip(),
        color=payload.color.strip() or "#1d4ed8",
        description=(payload.description or "").strip(),
    )
    db.add(col)
    db.commit()
    db.refresh(col)
    return {
        "id": col.id,
        "name": col.name,
        "color": col.color,
        "description": col.description or "",
        "count": 0,
        "created_at": col.created_at.isoformat() if col.created_at else None,
    }


@app.delete("/api/workspace/collections/{collection_id}")
def delete_workspace_collection(collection_id: int, db: Session = Depends(get_db)):
    if collection_id == 1:
        raise HTTPException(status_code=400, detail="기본 보관함은 삭제할 수 없습니다.")
    col = db.query(WorkspaceCollection).filter(WorkspaceCollection.id == collection_id).first()
    if not col:
        raise HTTPException(status_code=404, detail="Collection not found")
    db.query(WorkspaceBookmark).filter(WorkspaceBookmark.collection_id == collection_id).update({"collection_id": 1})
    db.delete(col)
    db.commit()
    return {"deleted": True, "id": collection_id}


@app.get("/api/workspace/bookmarks")
def list_workspace_bookmarks(
    collection_id: Optional[int] = Query(None),
    status: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    q = db.query(WorkspaceBookmark)
    if collection_id is not None:
        q = q.filter(WorkspaceBookmark.collection_id == collection_id)
    if status and status != "전체":
        q = q.filter(WorkspaceBookmark.status == status)
    bms = q.order_by(desc(WorkspaceBookmark.updated_at)).all()
    if not bms:
        return []
    doc_ids = [b.doc_id for b in bms]
    doc_map = {d.id: d for d in db.query(PolicyDocument).filter(PolicyDocument.id.in_(doc_ids)).all()}
    result = []
    for b in bms:
        doc = doc_map.get(b.doc_id)
        if not doc:
            continue
        item = _serialize_doc(doc)
        item["workspace"] = {
            "bookmark_id": b.id,
            "collection_id": b.collection_id,
            "status": b.status,
            "memo": b.memo or "",
            "tags": b.tags or "",
            "updated_at": b.updated_at.isoformat() if b.updated_at else None,
        }
        result.append(item)
    return result


@app.post("/api/workspace/bookmarks")
def upsert_workspace_bookmark(payload: BookmarkUpsertPayload, db: Session = Depends(get_db)):
    doc = db.query(PolicyDocument).filter(PolicyDocument.id == payload.doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    safe_status = payload.status if payload.status in ("unread", "reviewing", "applied") else "reviewing"
    bm = db.query(WorkspaceBookmark).filter(WorkspaceBookmark.doc_id == payload.doc_id).first()
    if not bm:
        bm = WorkspaceBookmark(
            doc_id=payload.doc_id,
            collection_id=payload.collection_id or 1,
            status=safe_status,
            memo=payload.memo,
            tags=payload.tags,
        )
        db.add(bm)
    else:
        bm.collection_id = payload.collection_id or bm.collection_id or 1
        bm.status = safe_status
        bm.memo = payload.memo
        bm.tags = payload.tags
        bm.updated_at = utc_now()
    db.commit()
    db.refresh(bm)
    out = _serialize_doc(doc)
    out["workspace"] = {
        "bookmark_id": bm.id,
        "collection_id": bm.collection_id,
        "status": bm.status,
        "memo": bm.memo or "",
        "tags": bm.tags or "",
        "updated_at": bm.updated_at.isoformat() if bm.updated_at else None,
    }
    return out


@app.patch("/api/workspace/bookmarks/{doc_id}")
def patch_workspace_bookmark(doc_id: int, payload: BookmarkPatchPayload, db: Session = Depends(get_db)):
    bm = db.query(WorkspaceBookmark).filter(WorkspaceBookmark.doc_id == doc_id).first()
    if not bm:
        raise HTTPException(status_code=404, detail="Bookmark not found")
    if payload.collection_id is not None:
        bm.collection_id = payload.collection_id
    if payload.status is not None and payload.status in ("unread", "reviewing", "applied"):
        bm.status = payload.status
    if payload.memo is not None:
        bm.memo = payload.memo
    if payload.tags is not None:
        bm.tags = payload.tags
    bm.updated_at = utc_now()
    db.commit()
    db.refresh(bm)
    return {
        "doc_id": bm.doc_id,
        "collection_id": bm.collection_id,
        "status": bm.status,
        "memo": bm.memo or "",
        "tags": bm.tags or "",
        "updated_at": bm.updated_at.isoformat() if bm.updated_at else None,
    }


@app.delete("/api/workspace/bookmarks/{doc_id}")
def delete_workspace_bookmark(doc_id: int, db: Session = Depends(get_db)):
    bm = db.query(WorkspaceBookmark).filter(WorkspaceBookmark.doc_id == doc_id).first()
    if not bm:
        return {"deleted": False, "doc_id": doc_id}
    db.delete(bm)
    db.commit()
    return {"deleted": True, "doc_id": doc_id}


@app.post("/api/workspace/bookmarks/sync")
def sync_local_bookmarks(payload: BookmarkSyncPayload, db: Session = Depends(get_db)):
    """구버전 localStorage 북마크 ID 목록을 SQLite workspace_bookmarks로 1회 안전 이관합니다."""
    added = 0
    for did in payload.doc_ids[:200]:
        exists = db.query(WorkspaceBookmark.id).filter(WorkspaceBookmark.doc_id == did).first()
        if exists:
            continue
        doc_exists = db.query(PolicyDocument.id).filter(PolicyDocument.id == did).first()
        if not doc_exists:
            continue
        db.add(WorkspaceBookmark(doc_id=did, collection_id=1, status="reviewing"))
        added += 1
    db.commit()
    return {"synced": added}


# ==============================================================================
# M3: 워치리스트 알림 규칙 · 알림함 · 맞춤 RSS 2.0 · 정책 일정 캘린더
# ==============================================================================
@app.get("/api/watch/rules")
def list_watch_rules(db: Session = Depends(get_db)):
    rules = db.query(WatchRule).order_by(desc(WatchRule.created_at)).all()
    return [
        {
            "id": r.id,
            "name": r.name,
            "keywords": r.keywords or "",
            "category": r.category or "전체",
            "region": r.region or "전체",
            "doc_type": r.doc_type or "전체",
            "impact_level": r.impact_level or "전체",
            "has_webhook": bool(r.webhook_url),
            "enabled": bool(r.enabled),
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rules
    ]


@app.post("/api/watch/rules")
def create_watch_rule(payload: WatchRuleCreatePayload, db: Session = Depends(get_db)):
    wh = (payload.webhook_url or "").strip() or None
    if wh and not is_safe_webhook_url(wh):
        raise HTTPException(status_code=400, detail="Webhook URL은 공개 HTTPS 주소만 허용됩니다.")
    rule = WatchRule(
        name=payload.name.strip(),
        keywords=payload.keywords.strip(),
        category=payload.category or "전체",
        region=payload.region or "전체",
        doc_type=payload.doc_type or "전체",
        impact_level=payload.impact_level or "전체",
        webhook_url=wh,
        enabled=payload.enabled,
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)

    # 기존 최근 50건 중 즉시 매칭 건수도 함께 계산해 피드백 제공
    recent_docs = db.query(PolicyDocument).order_by(desc(PolicyDocument.published_at)).limit(50).all()
    matched_now = 0
    for d in recent_docs:
        reason = evaluate_watch_rule(d, rule)
        if reason:
            matched_now += 1
            if matched_now <= 3:
                db.add(WatchNotification(
                    rule_id=rule.id,
                    doc_id=d.id,
                    title=d.translated_title or d.title,
                    source_name=normalize_source_name(d.source_name),
                    matched_reason=f"{rule.name} ({reason})",
                    is_read=False,
                ))
    if matched_now > 0:
        db.commit()

    return {
        "id": rule.id,
        "name": rule.name,
        "keywords": rule.keywords,
        "category": rule.category,
        "region": rule.region,
        "doc_type": rule.doc_type,
        "impact_level": rule.impact_level,
        "has_webhook": bool(rule.webhook_url),
        "enabled": bool(rule.enabled),
        "matched_recent_count": matched_now,
    }


@app.patch("/api/watch/rules/{rule_id}")
def patch_watch_rule(rule_id: int, payload: WatchRulePatchPayload, db: Session = Depends(get_db)):
    rule = db.query(WatchRule).filter(WatchRule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Watch rule not found")
    if payload.name is not None:
        rule.name = payload.name.strip()
    if payload.keywords is not None:
        rule.keywords = payload.keywords.strip()
    if payload.category is not None:
        rule.category = payload.category
    if payload.region is not None:
        rule.region = payload.region
    if payload.doc_type is not None:
        rule.doc_type = payload.doc_type
    if payload.impact_level is not None:
        rule.impact_level = payload.impact_level
    if payload.webhook_url is not None:
        wh = payload.webhook_url.strip() or None
        if wh and not is_safe_webhook_url(wh):
            raise HTTPException(status_code=400, detail="Webhook URL은 공개 HTTPS 주소만 허용됩니다.")
        rule.webhook_url = wh
    if payload.enabled is not None:
        rule.enabled = payload.enabled
    db.commit()
    db.refresh(rule)
    return {"id": rule.id, "enabled": bool(rule.enabled), "name": rule.name}


@app.delete("/api/watch/rules/{rule_id}")
def delete_watch_rule(rule_id: int, db: Session = Depends(get_db)):
    rule = db.query(WatchRule).filter(WatchRule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="Watch rule not found")
    db.query(WatchNotification).filter(WatchNotification.rule_id == rule_id).delete()
    db.delete(rule)
    db.commit()
    return {"deleted": True, "id": rule_id}


@app.get("/api/watch/notifications")
def list_watch_notifications(limit: int = Query(30, ge=1, le=100), db: Session = Depends(get_db)):
    rows = db.query(WatchNotification).order_by(desc(WatchNotification.created_at)).limit(limit).all()
    unread_count = db.query(func.count(WatchNotification.id)).filter(WatchNotification.is_read.is_(False)).scalar() or 0
    return {
        "unread_count": unread_count,
        "items": [
            {
                "id": n.id,
                "rule_id": n.rule_id,
                "doc_id": n.doc_id,
                "title": n.title,
                "source_name": n.source_name,
                "matched_reason": n.matched_reason,
                "is_read": bool(n.is_read),
                "created_at": n.created_at.isoformat() if n.created_at else None,
            }
            for n in rows
        ],
    }


@app.post("/api/watch/notifications/read-all")
def mark_all_notifications_read(db: Session = Depends(get_db)):
    db.query(WatchNotification).filter(WatchNotification.is_read.is_(False)).update({"is_read": True})
    db.commit()
    return {"ok": True}


@app.get("/api/rss")
def get_custom_rss_feed(
    rule_id: Optional[int] = Query(None),
    category: Optional[str] = Query(None),
    region: Optional[str] = Query(None),
    doc_type: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    limit: int = Query(30, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """워치리스트 규칙 또는 다차원 필터 조건에 맞는 표준 RSS 2.0 XML 피드를 발행합니다."""
    feed_title = "K-EPASS 교육정책 실시간 피드"
    if rule_id is not None:
        rule = db.query(WatchRule).filter(WatchRule.id == rule_id).first()
        if not rule:
            raise HTTPException(status_code=404, detail="Watch rule not found")
        feed_title = f"K-EPASS 워치리스트 · {rule.name}"
        candidates = db.query(PolicyDocument).order_by(desc(PolicyDocument.published_at)).limit(300).all()
        docs = [d for d in candidates if evaluate_watch_rule(d, rule) is not None][:limit]
    else:
        q = _apply_document_filters(
            db.query(PolicyDocument),
            category=category,
            region=region,
            doc_type=doc_type,
            search=search,
        )
        docs = q.order_by(desc(PolicyDocument.published_at)).limit(limit).all()
    xml_text = build_rss_xml(docs, feed_title=feed_title)
    return FastApiResponse(content=xml_text, media_type="application/rss+xml; charset=utf-8")


@app.get("/api/calendar")
def get_policy_calendar(
    days_window: int = Query(90, ge=7, le=365),
    db: Session = Depends(get_db),
):
    """시행/마감 기준일(deadline_date)이 추출된 문서 + 최근 주요 정책(HIGH/입법)을 일정 캘린더 형식으로 반환합니다."""
    deadline_docs = (
        db.query(PolicyDocument)
        .filter(PolicyDocument.deadline_date.isnot(None), PolicyDocument.deadline_date != "")
        .order_by(PolicyDocument.deadline_date.asc())
        .limit(60)
        .all()
    )
    cutoff = utc_now() - datetime.timedelta(days=days_window)
    milestone_docs = (
        db.query(PolicyDocument)
        .filter(
            PolicyDocument.published_at >= cutoff,
            or_(PolicyDocument.impact_level == "HIGH", PolicyDocument.doc_type == "legislation"),
        )
        .order_by(desc(PolicyDocument.published_at))
        .limit(60)
        .all()
    )

    events = []
    seen_keys = set()
    for d in deadline_docs:
        key = (d.id, "deadline")
        seen_keys.add(key)
        events.append({
            "doc_id": d.id,
            "date": d.deadline_date,
            "kind": "deadline",
            "label": "시행·마감 기준일",
            "title": d.translated_title or d.title,
            "source_name": normalize_source_name(d.source_name),
            "region": d.region,
            "category": d.category,
            "impact_level": d.impact_level,
            "budget_text": d.budget_text,
        })
    for d in milestone_docs:
        pub_str = d.published_at.strftime("%Y-%m-%d") if d.published_at else ""
        if not pub_str:
            continue
        events.append({
            "doc_id": d.id,
            "date": pub_str,
            "kind": "legislation" if d.doc_type == "legislation" else "high_impact",
            "label": "입법·법령" if d.doc_type == "legislation" else "주요 정책 발표",
            "title": d.translated_title or d.title,
            "source_name": normalize_source_name(d.source_name),
            "region": d.region,
            "category": d.category,
            "impact_level": d.impact_level,
            "budget_text": d.budget_text,
        })

    events.sort(key=lambda e: (e["date"], 0 if e["kind"] == "deadline" else 1), reverse=True)
    return {
        "deadline_count": len(deadline_docs),
        "total_events": len(events),
        "events": events[:80],
    }


# ==============================================================================
# M4: 선택형(Opt-in) 로컬 AI (Ollama / LM Studio) · 번역 · 4요소 요약 · RAG Q&A
# ==============================================================================
def _get_or_create_ai_config(db: Session) -> AiProviderConfig:
    cfg = db.query(AiProviderConfig).filter(AiProviderConfig.id == 1).first()
    if not cfg:
        cfg = AiProviderConfig(
            id=1,
            provider="none",
            base_url="http://127.0.0.1:11434",
            model_name="qwen2.5:7b",
            enabled=False,
            zero_ai_strict_mode=False,
        )
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return cfg


@app.get("/api/ai/config")
def get_ai_config(db: Session = Depends(get_db)):
    cfg = _get_or_create_ai_config(db)
    return {
        "provider": cfg.provider,
        "base_url": cfg.base_url,
        "model_name": cfg.model_name,
        "has_api_key": bool(cfg.api_key),
        "enabled": bool(cfg.enabled),
        "zero_ai_strict_mode": bool(cfg.zero_ai_strict_mode),
        "updated_at": cfg.updated_at.isoformat() if cfg.updated_at else None,
    }


@app.post("/api/ai/config")
def update_ai_config(payload: AiConfigUpdatePayload, db: Session = Depends(get_db)):
    cfg = _get_or_create_ai_config(db)
    prov = payload.provider if payload.provider in ("none", "ollama", "openai_compat") else "none"
    cfg.provider = prov
    cfg.base_url = (payload.base_url or "http://127.0.0.1:11434").strip()
    cfg.model_name = (payload.model_name or "qwen2.5:7b").strip()
    if payload.api_key is not None:
        cfg.api_key = payload.api_key.strip() or None
    cfg.enabled = bool(payload.enabled) and prov != "none"
    cfg.zero_ai_strict_mode = bool(payload.zero_ai_strict_mode)
    cfg.updated_at = utc_now()
    db.commit()
    db.refresh(cfg)
    return {
        "provider": cfg.provider,
        "base_url": cfg.base_url,
        "model_name": cfg.model_name,
        "has_api_key": bool(cfg.api_key),
        "enabled": bool(cfg.enabled),
        "zero_ai_strict_mode": bool(cfg.zero_ai_strict_mode),
    }


@app.post("/api/ai/test")
def test_ai_provider_connection(payload: Optional[AiConfigUpdatePayload] = None, db: Session = Depends(get_db)):
    cfg = _get_or_create_ai_config(db)
    prov = payload.provider if payload else cfg.provider
    url = payload.base_url if payload else cfg.base_url
    key = payload.api_key if (payload and payload.api_key is not None) else cfg.api_key
    return test_ai_connection(prov, url, api_key=key)


@app.post("/api/ai/translate/{doc_id}")
def translate_document_local_ai(doc_id: int, db: Session = Depends(get_db)):
    doc = db.query(PolicyDocument).filter(PolicyDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    cfg = _get_or_create_ai_config(db)
    try:
        res = translate_policy_with_local_ai(doc, cfg)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"로컬 AI 번역 호출 실패: {exc}")

    doc.translated_title = res["translated_title"]
    doc.translated_content = res["translated_content"]
    doc.analysis_source = "local_llm"
    db.commit()
    db.refresh(doc)
    return _serialize_doc(doc)


@app.post("/api/ai/summarize/{doc_id}")
def summarize_document_local_ai(doc_id: int, db: Session = Depends(get_db)):
    doc = db.query(PolicyDocument).filter(PolicyDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    cfg = _get_or_create_ai_config(db)
    try:
        res = summarize_4pulse_with_local_ai(doc, cfg)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"로컬 AI 요약 호출 실패: {exc}")

    doc.summary_3lines = res["summary_4pulse"]
    doc.analysis_source = "local_llm"
    db.commit()
    db.refresh(doc)
    return _serialize_doc(doc)


@app.post("/api/ai/ask")
def ask_policy_assistant(payload: AiAskPayload, db: Session = Depends(get_db)):
    """
    로컬 정책 RAG 질의응답 (근거 문서 [#ID] 인용 강제).
    로컬 AI가 꺼져 있거나 순수 사실 모드일 경우, FTS5 기반 결정론적 원문 추출 브리핑을 반환합니다.
    """
    cfg = _get_or_create_ai_config(db)
    # 질문에서 핵심 토큰 추출하여 FTS5 또는 LIKE 검색으로 상위 6건 근거 문서 검색
    q_tokens = extract_policy_keywords(payload.question, max_keywords=4)
    search_terms = q_tokens if q_tokens else [payload.question.strip()[:30]]

    candidate_ids: list[int] = []
    for term in search_terms:
        fts = search_fts5_ranked(db, term, limit=25)
        if fts is not None:
            for did in fts[0]:
                if did not in candidate_ids:
                    candidate_ids.append(did)

    base_q = _apply_document_filters(
        db.query(PolicyDocument),
        category=payload.category,
        region=payload.region,
        doc_type=payload.doc_type,
    )
    if candidate_ids:
        docs = base_q.filter(PolicyDocument.id.in_(candidate_ids[:30])).order_by(desc(PolicyDocument.published_at)).limit(6).all()
    else:
        or_clauses = []
        for term in search_terms:
            fmt = f"%{term}%"
            or_clauses.extend([
                PolicyDocument.title.ilike(fmt),
                PolicyDocument.content.ilike(fmt),
                PolicyDocument.keywords.ilike(fmt),
            ])
        docs = base_q.filter(or_(*or_clauses)).order_by(desc(PolicyDocument.published_at)).limit(6).all() if or_clauses else []

    return answer_policy_rag(payload.question.strip(), docs, cfg)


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
