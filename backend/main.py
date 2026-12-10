from fastapi import FastAPI, Depends, HTTPException, BackgroundTasks, Query, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from sqlalchemy import or_, desc, func, case
from pydantic import BaseModel
import uvicorn
import os
import datetime
from typing import Optional

from database import init_db, get_db, PolicyDocument, PolicyReport
from scrapers.kr_scraper import KrMinistryOfficialScraper, KrLocalOfficeScraper, get_all_16_regional_scrapers
from scrapers.global_scraper import GlobalGovScraper, get_all_global_scrapers
from agents.translate_agent import TranslationAgent
from agents.classifier_agent import ClassifierAgent
from agents.report_agent import ReportAgent
from agents.agent_factory import test_api_key, DEFAULT_GEMINI_MODEL

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

app = FastAPI(
    title="K-EPASS (Korea Educational Policy Analysis & Support System) API",
    description="대한민국 교육정책 분석평가 지원시스템 백엔드 API"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

init_db()

translation_agent = TranslationAgent()
classifier_agent = ClassifierAgent()
report_agent = ReportAgent()

class ValidateKeyRequest(BaseModel):
    api_key: str
    model_name: Optional[str] = DEFAULT_GEMINI_MODEL

@app.post("/api/settings/validate-key")
def validate_api_key_endpoint(req: ValidateKeyRequest):
    """
    사용자가 입력한 Gemini API 키 및 모델 연결 상태를 실시간 검증합니다.
    """
    result = test_api_key(req.api_key, req.model_name or DEFAULT_GEMINI_MODEL)
    return result

def run_collection_pipeline(db: Session, mock_mode: bool = False, api_key: Optional[str] = None, model_name: Optional[str] = None):
    """
    교육부 공식 사이트, 전국 16개 시도교육청,
    및 11개 글로벌 교육선진국/국제기구로부터 실시간 보도자료를 수집하고 AI 정제를 수행합니다.
    """
    scrapers = [
        # 1. 대한민국 교육부 공식 보도자료 (moe.go.kr)
        KrMinistryOfficialScraper(mock_mode=mock_mode),
        # 2. 전국 16개 시도 교육청 실시간 보도자료 전수 수집
        *get_all_16_regional_scrapers(mock_mode=mock_mode),
        # 3. 글로벌 11개 교육선진국 및 국제기구
        *get_all_global_scrapers(mock_mode=mock_mode)
    ]

    new_docs_count = 0
    
    for scraper in scrapers:
        print(f"[Pipeline] Fetching real-time data from {scraper.source_name}...")
        try:
            raw_items = scraper.fetch_latest()
        except Exception as e:
            print(f"[Pipeline] Scraper {scraper.source_name} failed: {str(e)}")
            continue
        
        for item in raw_items:
            try:
                # 1. URL 중복 체크
                existing = db.query(PolicyDocument).filter(PolicyDocument.url == item["url"]).first()
                if existing:
                    continue

                doc = PolicyDocument(
                    title=item["title"],
                    content=item["content"],
                    source_name=scraper.source_name,
                    url=item["url"],
                    published_at=item.get("published_at", datetime.datetime.utcnow()),
                    lang=item.get("lang", "ko"),
                    region=item.get("region", "전국/중앙"),
                    department=item.get("department", "교육청/담당부서"),
                    attachment_url=item.get("attachment_url"),
                    attachment_name=item.get("attachment_name")
                )

                # 2. 해외 문서는 번역 및 태깅 진행
                if doc.lang != "ko":
                    translated_res = translation_agent.translate_and_extract(
                        doc.title, doc.content, api_key=api_key, model_name=model_name
                    )
                    doc.translated_title = translated_res.get("translated_title")
                    doc.translated_content = translated_res.get("translated_content")
                    doc.keywords = ", ".join(translated_res.get("keywords", []))
                else:
                    doc.keywords = f"{doc.source_name}, 교육정책"

                # 3. AI 분석 에이전트 (4대 정책 펄스 요약, 영향도, 카테고리, 학교급 동시 추출)
                title_for_ai = doc.translated_title if doc.lang != "ko" else doc.title
                content_for_ai = doc.translated_content if doc.lang != "ko" else doc.content
                analysis = classifier_agent.analyze_policy(
                    title_for_ai, content_for_ai, doc.source_name,
                    api_key=api_key, model_name=model_name
                )

                doc.category = analysis.get("category", "초중등교육")
                doc.school_level = analysis.get("school_level", "전체")
                doc.summary_3lines = analysis.get("summary_3lines", "")
                doc.impact_level = analysis.get("impact_level", "MEDIUM")
                doc.target_audience = analysis.get("target_audience", "학교, 교원, 학생")
                if analysis.get("keywords"):
                    doc.keywords = analysis.get("keywords")

                db.add(doc)
                db.commit()
                new_docs_count += 1
            except Exception as item_err:
                db.rollback()
                print(f"[Pipeline] Failed to save item '{item.get('title')}': {str(item_err)}")
                continue
            
    print(f"[Pipeline] Finished. Added: {new_docs_count} new documents.")
    return new_docs_count

@app.post("/api/collect")
def collect_data(
    background_tasks: BackgroundTasks,
    mock: bool = False,
    x_gemini_api_key: Optional[str] = Header(None, alias="X-Gemini-Api-Key"),
    x_gemini_model: Optional[str] = Header(DEFAULT_GEMINI_MODEL, alias="X-Gemini-Model"),
    db: Session = Depends(get_db)
):
    """
    실제 보도자료 실시간 수집 파이프라인 트리거 API (헤더의 개인 API 키 반영)
    """
    background_tasks.add_task(run_collection_pipeline, db, mock, x_gemini_api_key, x_gemini_model)
    return {"message": "Real-time educational policy collection started in the background."}

@app.get("/api/documents")
def get_documents(
    category: Optional[str] = None,
    region: Optional[str] = None,
    school_level: Optional[str] = None,
    search: Optional[str] = None,
    days_ago: Optional[int] = None,
    sort_by: Optional[str] = "latest",
    limit: int = 50,
    db: Session = Depends(get_db)
):
    """
    수집된 정책 문서 다차원 필터링 및 검색 API (기간 및 중요도 정렬 지원)
    """
    query = db.query(PolicyDocument)
    
    if category and category != "전체":
        query = query.filter(PolicyDocument.category == category)
    if region and region != "전체":
        if region == "해외":
            query = query.filter(PolicyDocument.region.like("해외%") | PolicyDocument.region.like("국제기구%"))
        else:
            query = query.filter(PolicyDocument.region.like(f"%{region}%"))
    if school_level and school_level != "전체":
        query = query.filter(PolicyDocument.school_level == school_level)
    if days_ago and days_ago > 0:
        cutoff = datetime.datetime.utcnow() - datetime.timedelta(days=days_ago)
        query = query.filter(PolicyDocument.published_at >= cutoff)
    if search:
        search_fmt = f"%{search}%"
        query = query.filter(
            or_(
                PolicyDocument.title.ilike(search_fmt),
                PolicyDocument.translated_title.ilike(search_fmt),
                PolicyDocument.content.ilike(search_fmt),
                PolicyDocument.keywords.ilike(search_fmt),
                PolicyDocument.source_name.ilike(search_fmt)
            )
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

@app.post("/api/documents/{doc_id}/re-analyze")
def reanalyze_document_endpoint(
    doc_id: int,
    x_gemini_api_key: Optional[str] = Header(None, alias="X-Gemini-Api-Key"),
    x_gemini_model: Optional[str] = Header(DEFAULT_GEMINI_MODEL, alias="X-Gemini-Model"),
    db: Session = Depends(get_db)
):
    """
    특정 문서에 대해 최신 Gemini 모델로 4대 정책 펄스 및 영향도를 심층 재분석합니다.
    """
    doc = db.query(PolicyDocument).filter(PolicyDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    title_for_ai = doc.translated_title if doc.lang != "ko" else doc.title
    content_for_ai = doc.translated_content if doc.lang != "ko" else doc.content

    analysis = classifier_agent.analyze_policy(
        title_for_ai, content_for_ai, doc.source_name,
        api_key=x_gemini_api_key, model_name=x_gemini_model
    )

    doc.category = analysis.get("category", doc.category)
    doc.school_level = analysis.get("school_level", doc.school_level)
    doc.summary_3lines = analysis.get("summary_3lines", doc.summary_3lines)
    doc.impact_level = analysis.get("impact_level", "MEDIUM")
    doc.target_audience = analysis.get("target_audience", "초·중등 교원, 학부모")
    if analysis.get("keywords"):
        doc.keywords = analysis.get("keywords")

    db.commit()
    db.refresh(doc)
    return doc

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

    return {
        "total_count": total_docs,
        "korean_count": korean_docs,
        "global_count": global_docs,
        "categories": categories,
        "regions": regions
    }

@app.post("/api/reports/generate")
def generate_report_api(
    theme: Optional[str] = Query("전체 종합"),
    x_gemini_api_key: Optional[str] = Header(None, alias="X-Gemini-Api-Key"),
    x_gemini_model: Optional[str] = Header(DEFAULT_GEMINI_MODEL, alias="X-Gemini-Model"),
    db: Session = Depends(get_db)
):
    """
    최신 수집 문서를 기반으로 4대 챕터 전략 정책 리포트를 생성하는 API (테마 및 개인 API 키 반영)
    """
    query = db.query(PolicyDocument)
    if theme and theme != "전체 종합":
        query = query.filter(
            or_(
                PolicyDocument.category.ilike(f"%{theme}%"),
                PolicyDocument.title.ilike(f"%{theme}%"),
                PolicyDocument.keywords.ilike(f"%{theme}%")
            )
        )

    documents = query.order_by(desc(PolicyDocument.published_at)).limit(20).all()
    
    # 테마에 해당하는 문서가 적을 경우 전체 최신 문서로 보충
    if len(documents) < 5:
        documents = db.query(PolicyDocument).order_by(desc(PolicyDocument.published_at)).limit(20).all()
        
    if not documents:
        print("[Report API] No documents found. Running initial collection.")
        run_collection_pipeline(db, mock_mode=False, api_key=x_gemini_api_key, model_name=x_gemini_model)
        documents = db.query(PolicyDocument).all()

    report_md = report_agent.generate_report(
        documents,
        theme=theme or "전체 종합",
        api_key=x_gemini_api_key,
        model_name=x_gemini_model
    )
    
    today_str = datetime.date.today().strftime("%Y-%m-%d")
    report = PolicyReport(
        report_date=today_str,
        title=f"[{theme} 정책 인텔리전스 리포트] {today_str}",
        content=report_md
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
frontend_dist = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "frontend", "dist"))
if os.path.exists(frontend_dist):
    assets_dir = os.path.join(frontend_dist, "assets")
    if os.path.exists(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        # API 경로는 위 FastAPI 라우터에서 이미 처리됨
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API route not found")
        file_path = os.path.join(frontend_dist, full_path)
        if full_path and os.path.isfile(file_path):
            return FileResponse(file_path)
        return FileResponse(os.path.join(frontend_dist, "index.html"))

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
