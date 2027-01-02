from sqlalchemy import create_engine, Column, Integer, String, Text, DateTime, Boolean, event, text
from sqlalchemy.orm import declarative_base, sessionmaker
import datetime
import os
import re
import sys


def utc_now() -> datetime.datetime:
    """SQLite 호환 UTC 기준 현재 시각 (deprecated utcnow 대체)"""
    return datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)


def clamp_published_at(
    dt: datetime.datetime | None,
    fallback: datetime.datetime | None = None,
) -> datetime.datetime:
    """시행예정일 등이 published_at으로 오인 저장되는 미래 타임스탬프를 현재 시각 기준으로 안전 보정합니다."""
    now = utc_now()
    max_valid = now + datetime.timedelta(days=1)
    if dt is None:
        return fallback if (fallback is not None and fallback <= max_valid) else now
    naive = dt.astimezone(datetime.timezone.utc).replace(tzinfo=None) if getattr(dt, "tzinfo", None) else dt
    if naive > max_valid:
        if fallback is not None:
            fb_naive = (
                fallback.astimezone(datetime.timezone.utc).replace(tzinfo=None)
                if getattr(fallback, "tzinfo", None)
                else fallback
            )
            if fb_naive <= max_valid:
                return fb_naive
        return now
    return naive


if getattr(sys, "frozen", False):
    # 실행파일(.exe)로 패키징된 경우: DB를 exe 옆에 저장해 데이터가 유지되도록 함
    BASE_DIR = os.path.dirname(os.path.abspath(sys.executable))
else:
    BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(BASE_DIR, "education_policy.db")
DATABASE_URL = f"sqlite:///{DB_PATH}"

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False, "timeout": 15})


@event.listens_for(engine, "connect")
def _set_sqlite_pragma(dbapi_connection, connection_record):
    """동시 읽기/쓰기(백그라운드 오토세이브 + 프론트엔드 조회) 경합 방지용 SQLite WAL 설정"""
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute("PRAGMA journal_mode=WAL;")
        cursor.execute("PRAGMA synchronous=NORMAL;")
        cursor.execute("PRAGMA busy_timeout=5000;")
    finally:
        cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# 구버전(v1.x) 파편화 출처명을 현행 42개 채널 표준 출처명으로 정규화
SOURCE_NAME_ALIASES: dict[str, str] = {
    "US ED": "미국 교육부 (ED)",
    "UK DfE": "영국 교육부 (DfE)",
    "OECD Education": "OECD 교육국 (OECD)",
}


def normalize_source_name(name: str | None) -> str:
    if not name:
        return "출처 미상"
    cleaned = name.strip()
    return SOURCE_NAME_ALIASES.get(cleaned, cleaned)


class PolicyDocument(Base):
    __tablename__ = "policy_documents"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(500), nullable=False)
    content = Column(Text, nullable=False)
    source_name = Column(String(100), nullable=False)  # 교육부, 서울시교육청, 영국 교육부 (DfE) 등
    url = Column(String(1000), unique=True, nullable=False)
    published_at = Column(DateTime, default=utc_now, index=True)
    lang = Column(String(10), default="ko")  # ko, en, etc.
    translated_title = Column(String(500), nullable=True)
    translated_content = Column(Text, nullable=True)
    category = Column(String(100), nullable=True, index=True)  # 12대 교육정책 영역
    keywords = Column(String(500), nullable=True)  # 쉼표 구분

    # 신규 메타데이터 필드
    region = Column(String(50), default="전국/중앙", index=True)  # 서울, 경기, 전국/중앙, 해외/영국 등
    department = Column(String(100), nullable=True)         # 담당 부서
    school_level = Column(String(50), default="전체", index=True)  # 유아/보육, 초등, 중고등, 대학/고등교육, 평생/직업, 전체
    summary_3lines = Column(Text, nullable=True)           # 핵심 문장 원문 발췌
    attachment_url = Column(String(1000), nullable=True)   # 첨부파일 다운로드 링크
    attachment_name = Column(String(500), nullable=True)   # 첨부파일 명칭

    # v2.1 고도화 필드: 첨부 공문서 파싱 본문, 스토리 그룹핑, 정형 엔티티(예산·일정)
    attachment_text = Column(Text, nullable=True)          # .hwpx / .pdf 첨부파일 추출 본문
    attachment_parse_status = Column(String(20), default="none", index=True)  # none | parsed | failed | skipped
    story_group_id = Column(String(64), nullable=True, index=True)  # 교차 출처 동일 정책 스토리 그룹 ID
    budget_text = Column(String(120), nullable=True)       # 추출된 예산 규모 (예: 1조 2,000억 원)
    deadline_date = Column(String(20), nullable=True)      # 추출된 시행/마감일 (YYYY-MM-DD)

    # v2.5 직교 분류 & 복합 정책 영향도 정량 점수
    scope = Column(String(30), default="central", index=True)  # central | regional | global
    secondary_categories = Column(String(200), nullable=True)  # 실질 도메인 보조/다중 태그 (쉼표 구분)
    impact_score = Column(Integer, default=50, index=True)     # 0~100 복합 정책 영향도 점수
    impact_reasons = Column(String(300), nullable=True)        # 점수 산출 근거 태그

    # v3.5 원문 품질 추적 필드 (실제 원문 URL · 수집 상태 · 본문 출처 · 보강 시각)
    canonical_url = Column(String(1000), nullable=True, index=True)
    content_status = Column(String(20), default="stub", index=True)  # full | partial | stub | failed
    content_source = Column(String(30), default="fallback_stub")     # html_body | attachment_hwpx | attachment_pdf | attachment_hwp | api_full | rss_summary | fallback_stub
    content_fetched_at = Column(DateTime, nullable=True)

    # 정책 영향도 및 출처 진위 메타데이터
    impact_level = Column(String(20), default="MEDIUM", index=True)  # HIGH, MEDIUM, LOW
    target_audience = Column(String(200), nullable=True)   # 초등교원, 학부모, 학생 등
    analysis_source = Column(String(20), default="rule", index=True)  # llm | rule
    is_sample = Column(Boolean, default=False)             # mock_mode 시연 데이터 여부
    doc_type = Column(String(40), default="press", index=True)  # press | research | media | legislation | academic

    created_at = Column(DateTime, default=utc_now)


class PolicyReport(Base):
    __tablename__ = "policy_reports"

    id = Column(Integer, primary_key=True, index=True)
    report_date = Column(String(50), nullable=False)  # e.g., "2026-12-16"
    title = Column(String(500), nullable=False)
    content = Column(Text, nullable=False)  # Markdown 형식
    report_source = Column(String(20), default="rule")  # llm | rule | hybrid_llm
    template_type = Column(String(40), default="executive")  # executive | issue_deep_dive | comparative | one_page_brief | workspace_review
    meta_json = Column(Text, nullable=True)  # KPI·분야·키워드·필터 구조화 JSON
    created_at = Column(DateTime, default=utc_now)


_STUB_CONTENT_RE = re.compile(
    r"본문\s*미수집|확인하실\s*수\s*있습니다|열람하실\s*수\s*있습니다|게시물입니다|"
    r"보도자료입니다|상세\s*소식을\s*제공합니다|배포\s*공문서입니다|원문\s*링크에서\s*확인|"
    r"관련\s*주요\s*추진\s*세부\s*내용입니다|Official policy announcement from|Educational policy and reform update from"
)


def classify_content_quality(
    content: str | None,
    attachment_text: str | None = None,
    title: str | None = None,
    source_hint: str | None = None,
) -> tuple[str, str]:
    """
    문서 본문과 첨부 공문서 텍스트 길이를 바탕으로 (content_status, content_source)를 판정합니다.
    - full: 실질 웹 본문 380자 이상 또는 첨부 공문서 추출 본문 200자 이상
    - partial: 실질 본문 150~379자 (초록·요약 등)
    - stub: 안내문/제목 반복/150자 미만
    """
    att = (attachment_text or "").strip()
    body = (content or "").strip()
    cleaned_body = re.sub(r"직장어린이집\s*설치의무\s*미이행\s*사업장\s*명단공표", "", body)
    cleaned_body = re.sub(r"위반사실의\s*공표\s*\(영유아보육법\s*제?\d+조의?\d*\)", "", cleaned_body).strip()

    is_placeholder = bool(_STUB_CONTENT_RE.search(cleaned_body))
    title_norm = re.sub(r"\s+", "", title or "")
    body_norm = re.sub(r"\s+", "", cleaned_body)
    is_title_only = bool(title_norm and len(body_norm) <= len(title_norm) + 40 and title_norm[:18] in body_norm)

    effective_body_len = 0 if (is_placeholder or is_title_only) else len(cleaned_body)

    if effective_body_len >= 380:
        return "full", source_hint or "html_body"
    if len(att) >= 200:
        att_src = source_hint if (source_hint and source_hint.startswith("attachment_")) else "attachment_hwpx"
        return "full", att_src
    if effective_body_len >= 150:
        return "partial", source_hint or "rss_summary"
    if len(att) >= 60:
        return "partial", source_hint or "attachment_hwpx"
    return "stub", source_hint or "fallback_stub"


ALL_SOURCE_GROUPS = ("press", "research", "media", "legislation", "academic")


class AutoCollectConfig(Base):
    """실시간 자동수집(오토세이브) 설정 영속화 테이블 (단일 행 id=1)"""
    __tablename__ = "auto_collect_config"

    id = Column(Integer, primary_key=True, default=1)
    enabled = Column(Boolean, default=True, nullable=False)
    interval_minutes = Column(Integer, default=20, nullable=False)
    enabled_groups = Column(String(200), default=",".join(ALL_SOURCE_GROUPS), nullable=False)
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now)


class CollectionRun(Base):
    """자동/수동 수집 실행 이력 테이블"""
    __tablename__ = "collection_runs"

    id = Column(Integer, primary_key=True, index=True)
    trigger = Column(String(20), default="auto", nullable=False)  # auto | manual
    status = Column(String(20), default="running", nullable=False)  # running | success | error
    started_at = Column(DateTime, default=utc_now, index=True)
    finished_at = Column(DateTime, nullable=True)
    added_count = Column(Integer, default=0)
    scanned_sources = Column(Integer, default=0)
    failed_count = Column(Integer, default=0)
    failed_sources_json = Column(Text, default="[]")
    error_message = Column(Text, nullable=True)


class ChannelHealth(Base):
    """42개 수집 채널별 실행 상태·응답 지연·성공률 헬스 모니터링 테이블"""
    __tablename__ = "channel_health"

    source_name = Column(String(100), primary_key=True)
    doc_type = Column(String(40), default="press", nullable=False, index=True)
    last_status = Column(String(20), default="ok", nullable=False)  # ok | empty | error
    last_run_at = Column(DateTime, default=utc_now, index=True)
    last_success_at = Column(DateTime, nullable=True)
    last_latency_ms = Column(Integer, default=0)
    last_fetched_count = Column(Integer, default=0)
    last_added_count = Column(Integer, default=0)
    consecutive_failures = Column(Integer, default=0)
    total_runs = Column(Integer, default=0)
    total_successes = Column(Integer, default=0)
    last_error = Column(Text, nullable=True)


class WorkspaceCollection(Base):
    """실무자 프로젝트별 스크랩 컬렉션(폴더) 테이블"""
    __tablename__ = "workspace_collections"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    color = Column(String(30), default="#1d4ed8")
    description = Column(String(300), nullable=True)
    created_at = Column(DateTime, default=utc_now)


class WorkspaceBookmark(Base):
    """SQLite 영속 스크랩 · 실무 검토 메모 · 검토 상태 테이블"""
    __tablename__ = "workspace_bookmarks"

    id = Column(Integer, primary_key=True, index=True)
    doc_id = Column(Integer, unique=True, nullable=False, index=True)
    collection_id = Column(Integer, default=1, index=True)
    status = Column(String(20), default="reviewing", nullable=False, index=True)  # unread | reviewing | applied
    memo = Column(Text, default="")
    tags = Column(String(300), default="")
    created_at = Column(DateTime, default=utc_now)
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now)


class WatchRule(Base):
    """관심 키워드 · 기관 · 입법 워치리스트 알림 규칙 테이블"""
    __tablename__ = "watch_rules"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    keywords = Column(String(300), default="")  # 쉼표 구분 OR 매칭
    category = Column(String(100), default="전체")
    region = Column(String(50), default="전체")
    doc_type = Column(String(40), default="전체")
    impact_level = Column(String(20), default="전체")
    webhook_url = Column(String(500), nullable=True)  # 선택적 Slack/Teams/Discord Webhook
    enabled = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=utc_now)


class WatchNotification(Base):
    """워치리스트 매칭 실시간 알림함 테이블"""
    __tablename__ = "watch_notifications"

    id = Column(Integer, primary_key=True, index=True)
    rule_id = Column(Integer, nullable=False, index=True)
    doc_id = Column(Integer, nullable=False, index=True)
    title = Column(String(500), nullable=False)
    source_name = Column(String(100), nullable=False)
    matched_reason = Column(String(200), default="")
    is_read = Column(Boolean, default=False, nullable=False, index=True)
    created_at = Column(DateTime, default=utc_now, index=True)


class AiProviderConfig(Base):
    """선택형 로컬 AI(Ollama / LM Studio / OpenAI-compat) 설정 테이블 (단일 행 id=1, 기본 비활성)"""
    __tablename__ = "ai_provider_config"

    id = Column(Integer, primary_key=True, default=1)
    provider = Column(String(30), default="none", nullable=False)  # none | ollama | openai_compat
    base_url = Column(String(300), default="http://127.0.0.1:11434", nullable=False)
    model_name = Column(String(120), default="qwen2.5:7b", nullable=False)
    api_key = Column(String(300), nullable=True)
    enabled = Column(Boolean, default=False, nullable=False)
    zero_ai_strict_mode = Column(Boolean, default=False, nullable=False)
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now)


_FTS5_AVAILABLE = False


def is_fts5_enabled() -> bool:
    """환경변수(KEPASS_ENABLE_FTS5)와 SQLite FTS5 trigram 가용성을 함께 확인합니다."""
    if os.getenv("KEPASS_ENABLE_FTS5", "1") == "0":
        return False
    return _FTS5_AVAILABLE


def _ensure_fts5_index(conn) -> bool:
    """policy_documents_fts (FTS5 trigram) 가상 테이블 및 자동 동기화 트리거를 보장합니다."""
    global _FTS5_AVAILABLE
    try:
        # 기존 FTS5 스키마에 attachment_text 컬럼이 없으면 재생성
        fts_exists = conn.execute(
            text("SELECT sql FROM sqlite_master WHERE type='table' AND name='policy_documents_fts';")
        ).scalar()
        if fts_exists and "attachment_text" not in fts_exists:
            conn.execute(text("DROP TRIGGER IF EXISTS trg_policy_docs_ai;"))
            conn.execute(text("DROP TRIGGER IF EXISTS trg_policy_docs_ad;"))
            conn.execute(text("DROP TRIGGER IF EXISTS trg_policy_docs_au;"))
            conn.execute(text("DROP TABLE IF EXISTS policy_documents_fts;"))
            fts_exists = None

        if not fts_exists:
            conn.execute(text("""
                CREATE VIRTUAL TABLE policy_documents_fts USING fts5(
                    title,
                    translated_title,
                    content,
                    attachment_text,
                    keywords,
                    source_name,
                    content='policy_documents',
                    content_rowid='id',
                    tokenize='trigram'
                );
            """))

        conn.execute(text("""
            CREATE TRIGGER IF NOT EXISTS trg_policy_docs_ai AFTER INSERT ON policy_documents BEGIN
                INSERT INTO policy_documents_fts(
                    rowid, title, translated_title, content, attachment_text, keywords, source_name
                ) VALUES (
                    new.id,
                    COALESCE(new.title, ''),
                    COALESCE(new.translated_title, ''),
                    COALESCE(new.content, ''),
                    COALESCE(new.attachment_text, ''),
                    COALESCE(new.keywords, ''),
                    COALESCE(new.source_name, '')
                );
            END;
        """))

        conn.execute(text("""
            CREATE TRIGGER IF NOT EXISTS trg_policy_docs_ad AFTER DELETE ON policy_documents BEGIN
                INSERT INTO policy_documents_fts(
                    policy_documents_fts, rowid, title, translated_title, content, attachment_text, keywords, source_name
                ) VALUES (
                    'delete',
                    old.id,
                    COALESCE(old.title, ''),
                    COALESCE(old.translated_title, ''),
                    COALESCE(old.content, ''),
                    COALESCE(old.attachment_text, ''),
                    COALESCE(old.keywords, ''),
                    COALESCE(old.source_name, '')
                );
            END;
        """))

        conn.execute(text("""
            CREATE TRIGGER IF NOT EXISTS trg_policy_docs_au AFTER UPDATE OF
                title, translated_title, content, attachment_text, keywords, source_name
            ON policy_documents BEGIN
                INSERT INTO policy_documents_fts(
                    policy_documents_fts, rowid, title, translated_title, content, attachment_text, keywords, source_name
                ) VALUES (
                    'delete',
                    old.id,
                    COALESCE(old.title, ''),
                    COALESCE(old.translated_title, ''),
                    COALESCE(old.content, ''),
                    COALESCE(old.attachment_text, ''),
                    COALESCE(old.keywords, ''),
                    COALESCE(old.source_name, '')
                );
                INSERT INTO policy_documents_fts(
                    rowid, title, translated_title, content, attachment_text, keywords, source_name
                ) VALUES (
                    new.id,
                    COALESCE(new.title, ''),
                    COALESCE(new.translated_title, ''),
                    COALESCE(new.content, ''),
                    COALESCE(new.attachment_text, ''),
                    COALESCE(new.keywords, ''),
                    COALESCE(new.source_name, '')
                );
            END;
        """))

        # 신규 생성 직후이거나 레코드 수가 다르면 FTS5 색인 자동 재구축
        doc_cnt = conn.execute(text("SELECT COUNT(*) FROM policy_documents;")).scalar() or 0
        fts_cnt = conn.execute(text("SELECT COUNT(*) FROM policy_documents_fts;")).scalar() or 0
        if not fts_exists or doc_cnt != fts_cnt:
            conn.execute(text("INSERT INTO policy_documents_fts(policy_documents_fts) VALUES('rebuild');"))

        _FTS5_AVAILABLE = True
        return True
    except Exception as exc:
        print(f"[DB Init] FTS5 unavailable, falling back to LIKE search: {exc}")
        _FTS5_AVAILABLE = False
        return False


def rebuild_fts5_index(db_session=None) -> bool:
    """FTS5 전문 검색 색인을 수동으로 재구축합니다."""
    if not _FTS5_AVAILABLE:
        return False
    try:
        if db_session is not None:
            db_session.execute(text("INSERT INTO policy_documents_fts(policy_documents_fts) VALUES('rebuild');"))
            db_session.commit()
        else:
            with engine.connect() as conn:
                conn.execute(text("INSERT INTO policy_documents_fts(policy_documents_fts) VALUES('rebuild');"))
                conn.commit()
        return True
    except Exception as exc:
        print(f"[DB] FTS5 rebuild failed: {exc}")
        return False


def parse_search_query(raw_query: str) -> tuple[list[str], list[str]]:
    """
    검색어에서 포함 토큰(positive)과 제외 토큰(-term, negative)을 분리합니다.
    따옴표 구문("고교학점제 도입")을 지원합니다.
    """
    if not raw_query:
        return [], []
    positives: list[str] = []
    negatives: list[str] = []
    # -"구문" | "구문" | -단어 | 단어
    for m in re.finditer(r'(-?)"([^"]+)"|(-?\S+)', raw_query.strip()):
        if m.group(2) is not None:
            neg = m.group(1) == "-"
            term = m.group(2).strip()
        else:
            tok = (m.group(3) or "").strip()
            if tok.upper() in ("AND", "OR"):
                continue
            neg = tok.startswith("-") and len(tok) > 1
            term = tok[1:] if neg else tok
        if not term:
            continue
        if neg:
            negatives.append(term)
        else:
            positives.append(term)
    return positives, negatives


def search_fts5_ranked(
    db_session,
    raw_query: str,
    limit: int = 500,
) -> tuple[list[int], dict[int, str], dict[int, float]] | None:
    """
    SQLite FTS5 trigram 검색으로 (매칭 doc_id 목록, id->하이라이트 스니펫, id->BM25 순위 점수)를 반환합니다.
    trigram 토크나이저는 3글자 이상 토큰에서 동작하므로, 1~2글자 포함 검색어가 있을 때는 None을 반환하여
    안전한 하이브리드/LIKE 폴백으로 넘깁니다.
    """
    if not is_fts5_enabled():
        return None
    positives, negatives = parse_search_query(raw_query)
    if not positives:
        return None
    # trigram은 최소 3자 토큰만 정확히 매칭 가능 (예: 'AI', '수능', '대학' 등 2자어는 LIKE 폴백 사용)
    if any(len(t) < 3 for t in positives) or any(len(t) < 3 for t in negatives):
        return None

    def _quote(term: str) -> str:
        safe = term.replace('"', '""')
        return f'"{safe}"'

    match_expr = " AND ".join(_quote(t) for t in positives)
    if negatives:
        match_expr = f"{match_expr} NOT " + " NOT ".join(_quote(t) for t in negatives)

    try:
        rows = db_session.execute(
            text("""
                SELECT
                    rowid AS doc_id,
                    bm25(policy_documents_fts, 6.0, 5.0, 1.5, 1.0, 3.0, 2.0) AS rank_score,
                    snippet(policy_documents_fts, 2, '<mark>', '</mark>', '…', 24) AS body_snip,
                    snippet(policy_documents_fts, 3, '<mark>', '</mark>', '…', 24) AS att_snip
                FROM policy_documents_fts
                WHERE policy_documents_fts MATCH :q
                ORDER BY rank_score ASC
                LIMIT :lim
            """),
            {"q": match_expr, "lim": limit},
        ).fetchall()
    except Exception as exc:
        print(f"[FTS5] MATCH query failed for {raw_query!r}: {exc}")
        return None

    doc_ids: list[int] = []
    snippets: dict[int, str] = {}
    scores: dict[int, float] = {}
    for row in rows:
        did = int(row[0])
        doc_ids.append(did)
        scores[did] = float(row[1]) if row[1] is not None else 0.0
        body_snip = row[2] or ""
        att_snip = row[3] or ""
        chosen = body_snip if "<mark>" in body_snip else (att_snip if "<mark>" in att_snip else body_snip)
        if chosen and "<mark>" in chosen:
            snippets[did] = chosen
    return doc_ids, snippets, scores


def init_db():
    Base.metadata.create_all(bind=engine)
    # 기존 SQLite DB 파일에 신규 컬럼이 없을 경우 자동 추가 (Migration)
    with engine.connect() as conn:
        existing_cols = [row[1] for row in conn.execute(text("PRAGMA table_info(policy_documents);"))]
        new_columns = {
            "region": "VARCHAR(50) DEFAULT '전국/중앙'",
            "department": "VARCHAR(100)",
            "school_level": "VARCHAR(50) DEFAULT '전체'",
            "summary_3lines": "TEXT",
            "attachment_url": "VARCHAR(1000)",
            "attachment_name": "VARCHAR(500)",
            "attachment_text": "TEXT",
            "attachment_parse_status": "VARCHAR(20) DEFAULT 'none'",
            "story_group_id": "VARCHAR(64)",
            "budget_text": "VARCHAR(120)",
            "deadline_date": "VARCHAR(20)",
            "scope": "VARCHAR(30) DEFAULT 'central'",
            "secondary_categories": "VARCHAR(200)",
            "impact_score": "INTEGER DEFAULT 50",
            "impact_reasons": "VARCHAR(300)",
            "canonical_url": "VARCHAR(1000)",
            "content_status": "VARCHAR(20) DEFAULT 'stub'",
            "content_source": "VARCHAR(30) DEFAULT 'fallback_stub'",
            "content_fetched_at": "DATETIME",
            "impact_level": "VARCHAR(20) DEFAULT 'MEDIUM'",
            "target_audience": "VARCHAR(200) DEFAULT '전체'",
            "analysis_source": "VARCHAR(20) DEFAULT 'rule'",
            "is_sample": "BOOLEAN DEFAULT 0",
            "doc_type": "VARCHAR(40) DEFAULT 'press'",
        }
        added_content_status = "content_status" not in existing_cols
        for col, col_type in new_columns.items():
            if col not in existing_cols:
                try:
                    conn.execute(text(f"ALTER TABLE policy_documents ADD COLUMN {col} {col_type};"))
                    print(f"[DB Init] Added column '{col}' to policy_documents table.")
                except Exception as e:
                    print(f"[DB Init] Migration error for {col}: {e}")

        report_cols = [row[1] for row in conn.execute(text("PRAGMA table_info(policy_reports);"))]
        report_new_cols = {
            "report_source": "VARCHAR(20) DEFAULT 'rule'",
            "template_type": "VARCHAR(40) DEFAULT 'executive'",
            "meta_json": "TEXT",
        }
        for col, col_type in report_new_cols.items():
            if col not in report_cols:
                try:
                    conn.execute(text(f"ALTER TABLE policy_reports ADD COLUMN {col} {col_type};"))
                    print(f"[DB Init] Added column '{col}' to policy_reports table.")
                except Exception as e:
                    print(f"[DB Init] Migration error for policy_reports.{col}: {e}")

        # 구버전 파편화 source_name 표준화 (US ED -> 미국 교육부 (ED) 등)
        for old_name, new_name in SOURCE_NAME_ALIASES.items():
            conn.execute(
                text("UPDATE policy_documents SET source_name = :new_n WHERE source_name = :old_n;"),
                {"new_n": new_name, "old_n": old_name},
            )

        # 기존 레코드의 원문 품질 상태(content_status / content_source) 초기 분류
        if added_content_status:
            rows = conn.execute(
                text("SELECT id, title, content, attachment_text FROM policy_documents;")
            ).fetchall()
            for r in rows:
                c_status, c_source = classify_content_quality(r[2], r[3], title=r[1])
                conn.execute(
                    text("UPDATE policy_documents SET content_status = :st, content_source = :src WHERE id = :id;"),
                    {"st": c_status, "src": c_source, "id": r[0]},
                )

        # 미래 시행일/발령일 등이 published_at으로 오인 저장된 레코드 자동 보정 (기간 필터·급상승 왜곡 방지)
        now_dt = utc_now()
        future_cutoff_str = (now_dt + datetime.timedelta(days=1)).strftime("%Y-%m-%d %H:%M:%S.%f")
        now_dt_str = now_dt.strftime("%Y-%m-%d %H:%M:%S.%f")
        conn.execute(
            text("""
                UPDATE policy_documents
                SET published_at = CASE
                    WHEN created_at IS NOT NULL AND created_at <= :cutoff THEN created_at
                    ELSE :now_dt
                END
                WHERE published_at > :cutoff;
            """),
            {"cutoff": future_cutoff_str, "now_dt": now_dt_str},
        )

        # 필터/정렬 성능용 인덱스 보장 (기존 DB에도 자동 적용)
        index_ddls = [
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_published_at ON policy_documents (published_at);",
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_category ON policy_documents (category);",
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_region ON policy_documents (region);",
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_school_level ON policy_documents (school_level);",
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_analysis_source ON policy_documents (analysis_source);",
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_doc_type ON policy_documents (doc_type);",
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_impact_level ON policy_documents (impact_level);",
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_story_group_id ON policy_documents (story_group_id);",
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_attachment_parse_status ON policy_documents (attachment_parse_status);",
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_scope ON policy_documents (scope);",
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_impact_score ON policy_documents (impact_score);",
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_canonical_url ON policy_documents (canonical_url);",
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_content_status ON policy_documents (content_status);",
        ]
        for ddl in index_ddls:
            conn.execute(text(ddl))

        # SQLite FTS5 trigram 전문 검색 가상 테이블 및 동기화 트리거 보장
        _ensure_fts5_index(conn)
        conn.commit()

    # 기본 자동수집 설정 · 기본 스크랩 폴더 · 기본 AI 설정(비활성) 시드 (최초 1회)
    db = SessionLocal()
    try:
        cfg = db.query(AutoCollectConfig).filter(AutoCollectConfig.id == 1).first()
        if not cfg:
            db.add(AutoCollectConfig(
                id=1,
                enabled=True,
                interval_minutes=20,
                enabled_groups=",".join(ALL_SOURCE_GROUPS),
            ))
        if db.query(WorkspaceCollection).count() == 0:
            db.add(WorkspaceCollection(
                id=1,
                name="주요 검토 자료",
                color="#1d4ed8",
                description="기본 실무 스크랩 및 검토 보관함",
            ))
        ai_cfg = db.query(AiProviderConfig).filter(AiProviderConfig.id == 1).first()
        if not ai_cfg:
            db.add(AiProviderConfig(
                id=1,
                provider="none",
                base_url="http://127.0.0.1:11434",
                model_name="qwen2.5:7b",
                enabled=False,
                zero_ai_strict_mode=False,
            ))
        db.commit()
    finally:
        db.close()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
