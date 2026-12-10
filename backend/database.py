from sqlalchemy import create_engine, Column, Integer, String, Text, DateTime, Boolean
from sqlalchemy.orm import declarative_base, sessionmaker
import datetime
import os


def utc_now() -> datetime.datetime:
    """SQLite 호환 UTC 기준 현재 시각 (deprecated utcnow 대체)"""
    return datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(BASE_DIR, "education_policy.db")
DATABASE_URL = f"sqlite:///{DB_PATH}"

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

class PolicyDocument(Base):
    __tablename__ = "policy_documents"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(500), nullable=False)
    content = Column(Text, nullable=False)
    source_name = Column(String(100), nullable=False)  # 교육부, 서울시교육청, UK DfE 등
    url = Column(String(1000), unique=True, nullable=False)
    published_at = Column(DateTime, default=utc_now, index=True)
    lang = Column(String(10), default="ko")  # ko, en, etc.
    translated_title = Column(String(500), nullable=True)
    translated_content = Column(Text, nullable=True)
    category = Column(String(100), nullable=True, index=True)  # 초중등교육, AI/디지털 교육 등
    keywords = Column(String(500), nullable=True)  # 쉼표 구분
    
    # 신규 메타데이터 필드
    region = Column(String(50), default="전국/중앙", index=True)  # 서울, 경기, 전국/중앙, 해외/영국 등
    department = Column(String(100), nullable=True)         # 담당 부서
    school_level = Column(String(50), default="전체", index=True)  # 유아, 초등, 중고등, 대학, 전체
    summary_3lines = Column(Text, nullable=True)           # 3줄 핵심 요약
    attachment_url = Column(String(1000), nullable=True)   # 첨부파일 다운로드 링크
    attachment_name = Column(String(500), nullable=True)   # 첨부파일 명칭
    
    # AI 고도화 분석 필드 (추진배경, 지원내용, 일정, 기대효과 및 영향도)
    impact_level = Column(String(20), default="MEDIUM")    # HIGH, MEDIUM, LOW
    target_audience = Column(String(200), nullable=True)   # 초등교원, 학부모, 학생 등
    analysis_source = Column(String(20), default="rule", index=True)  # llm | rule (AI 분석 여부 구분)
    is_sample = Column(Boolean, default=False)             # mock_mode 시연 데이터 여부
    
    created_at = Column(DateTime, default=utc_now)

class PolicyReport(Base):
    __tablename__ = "policy_reports"

    id = Column(Integer, primary_key=True, index=True)
    report_date = Column(String(50), nullable=False)  # e.g., "2026-09-15"
    title = Column(String(500), nullable=False)
    content = Column(Text, nullable=False)  # Markdown 형식
    report_source = Column(String(20), default="rule")  # llm | rule
    created_at = Column(DateTime, default=utc_now)

def init_db():
    Base.metadata.create_all(bind=engine)
    # 기존 SQLite DB 파일에 신규 컬럼이 없을 경우 자동 추가 (Migration)
    with engine.connect() as conn:
        from sqlalchemy import text
        existing_cols = [row[1] for row in conn.execute(text("PRAGMA table_info(policy_documents);"))]
        new_columns = {
            "region": "VARCHAR(50) DEFAULT '전국/중앙'",
            "department": "VARCHAR(100)",
            "school_level": "VARCHAR(50) DEFAULT '전체'",
            "summary_3lines": "TEXT",
            "attachment_url": "VARCHAR(1000)",
            "attachment_name": "VARCHAR(500)",
            "impact_level": "VARCHAR(20) DEFAULT 'MEDIUM'",
            "target_audience": "VARCHAR(200) DEFAULT '전체'",
            "analysis_source": "VARCHAR(20) DEFAULT 'rule'",
            "is_sample": "BOOLEAN DEFAULT 0"
        }
        for col, col_type in new_columns.items():
            if col not in existing_cols:
                try:
                    conn.execute(text(f"ALTER TABLE policy_documents ADD COLUMN {col} {col_type};"))
                    print(f"[DB Init] Added column '{col}' to policy_documents table.")
                except Exception as e:
                    print(f"[DB Init] Migration error for {col}: {e}")

        report_cols = [row[1] for row in conn.execute(text("PRAGMA table_info(policy_reports);"))]
        if "report_source" not in report_cols:
            try:
                conn.execute(text("ALTER TABLE policy_reports ADD COLUMN report_source VARCHAR(20) DEFAULT 'rule';"))
                print("[DB Init] Added column 'report_source' to policy_reports table.")
            except Exception as e:
                print(f"[DB Init] Migration error for policy_reports.report_source: {e}")

        # 필터/정렬 성능용 인덱스 보장 (기존 DB에도 자동 적용)
        index_ddls = [
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_published_at ON policy_documents (published_at);",
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_category ON policy_documents (category);",
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_region ON policy_documents (region);",
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_school_level ON policy_documents (school_level);",
            "CREATE INDEX IF NOT EXISTS ix_policy_documents_analysis_source ON policy_documents (analysis_source);",
        ]
        for ddl in index_ddls:
            conn.execute(text(ddl))
        conn.commit()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
