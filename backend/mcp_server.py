#!/usr/bin/env python3
"""
K-EPASS Local MCP Server (Model Context Protocol · JSON-RPC 2.0 over stdio).

Claude Desktop, Cursor, Gemini CLI, Antigravity 등 외부 AI 에이전트가
로컬 K-EPASS SQLite 교육정책 DB(42개 채널)를 직접 검색·비교·브리핑할 수 있도록
표준 MCP 프로토콜(외부 SDK 무의존, 순수 Python stdlib + K-EPASS 코어)로 제공합니다.

실행 예시:
  python backend/mcp_server.py
"""

from __future__ import annotations

import json
import os
import sys
from typing import Any

os.environ["KEPASS_DISABLE_SCHEDULER"] = "1"

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from sqlalchemy import desc, or_  # noqa: E402

from agents.compare_engine import (  # noqa: E402
    build_global_comparison,
    build_regional_comparison,
    find_related_policies,
)
from agents.keyword_engine import analyze_keyword_landscape  # noqa: E402
from agents.report_agent import ReportAgent  # noqa: E402
from database import (  # noqa: E402
    PolicyDocument,
    SessionLocal,
    init_db,
    normalize_source_name,
    search_fts5_ranked,
)

MCP_PROTOCOL_VERSION = "2024-11-05"
SERVER_INFO = {"name": "k-epass-policy-intelligence", "version": "3.5.0"}

MCP_TOOLS: list[dict[str, Any]] = [
    {
        "name": "search_policies",
        "description": "대한민국 교육부·16개 시도교육청·국책연구·입법·해외 학술 42개 채널 로컬 DB에서 FTS5 전문 검색 및 다차원 필터링을 수행합니다.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "검색어 (예: 늘봄학교, AI 디지털교과서, 고교학점제)"},
                "category": {"type": "string", "description": "12대 정책 분야 필터 (선택)"},
                "region": {"type": "string", "description": "지역/시도 또는 '해외' 필터 (선택)"},
                "doc_type": {"type": "string", "enum": ["press", "research", "media", "legislation", "academic"]},
                "limit": {"type": "integer", "default": 10, "minimum": 1, "maximum": 50},
            },
        },
    },
    {
        "name": "get_policy_detail",
        "description": "특정 정책 문서 ID의 원문, 원문 확보 등급(full/partial/stub), 첨부 공문서 추출 본문(HWPX/PDF/HWP/DOCX), 예산/일정, 유사 연관 정책 Top 5를 조회합니다.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "doc_id": {"type": "integer", "description": "정책 문서 ID"},
            },
            "required": ["doc_id"],
        },
    },
    {
        "name": "get_burst_trends",
        "description": "최근 교육정책 코퍼스의 급상승 의제(Burst), 5대 정책 패싯 분포, 정책 핵심 키워드 TOP 15, PMI 동시출현 연결축 및 4대 정책 시그널을 분석합니다.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "category": {"type": "string", "description": "분야 필터 (선택)"},
                "region": {"type": "string", "description": "지역 필터 (선택)"},
                "keyword_mode": {
                    "type": "string",
                    "enum": ["policy", "broad"],
                    "default": "policy",
                    "description": "정책 핵심어 전용(policy) 또는 확장 탐색(broad)",
                },
                "facet": {
                    "type": "string",
                    "enum": ["program", "law", "finance", "issue", "global"],
                    "description": "5대 정책 의제 패싯 필터 (선택)",
                },
                "top_n": {"type": "integer", "default": 25, "minimum": 10, "maximum": 100},
            },
        },
    },
    {
        "name": "compare_regions",
        "description": "전국 16개 시도교육청 및 교육부의 정책 확산 현황을 히트맵 및 최대 4개 지역 나란히 비교로 분석합니다.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "regions": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "비교할 시도 목록 (예: ['서울', '경기', '부산', '경북'])",
                },
                "category": {"type": "string", "description": "분야 필터 (선택)"},
                "keyword": {"type": "string", "description": "특정 정책 키워드 필터 (선택)"},
            },
        },
    },
    {
        "name": "compare_global",
        "description": "동일 교육정책 실질 영역에서 국내(교육부·시도·국책연구)와 해외(11개국·OECD·UNESCO·arXiv) 동향을 대조 분석합니다.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "domain": {"type": "string", "description": "비교할 실질 정책 영역 (예: AI/디지털 교육, 유아·돌봄·복지)"},
                "keyword": {"type": "string", "description": "세부 키워드 필터 (선택)"},
            },
        },
    },
    {
        "name": "generate_policy_brief",
        "description": "지정 주제·템플릿(종합/의제심층/시도해외비교/원페이지)·지역·문서유형 기준으로 사실 기반 마크다운 교육정책 보고서를 즉시 생성합니다.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "theme": {"type": "string", "default": "전체 종합", "description": "주제 또는 분야명"},
                "template": {
                    "type": "string",
                    "enum": ["executive", "issue_deep_dive", "comparative", "one_page_brief", "workspace_review"],
                    "default": "executive",
                    "description": "보고서 템플릿 유형",
                },
                "region": {"type": "string", "description": "특정 시도 또는 '해외' (선택)"},
                "doc_type": {"type": "string", "description": "press/research/media/legislation/academic (선택)"},
                "limit": {"type": "integer", "default": 60, "minimum": 5, "maximum": 150},
            },
        },
    },
]


def _execute_tool(name: str, arguments: dict[str, Any]) -> Any:
    db = SessionLocal()
    try:
        if name == "search_policies":
            q = (arguments.get("query") or "").strip()
            cat = arguments.get("category")
            reg = arguments.get("region")
            dtype = arguments.get("doc_type")
            limit = max(1, min(50, int(arguments.get("limit", 10))))

            query = db.query(PolicyDocument)
            if cat and cat != "전체":
                query = query.filter(PolicyDocument.category == cat)
            if dtype and dtype != "전체":
                query = query.filter(PolicyDocument.doc_type == dtype)
            if reg and reg != "전체":
                if reg == "해외":
                    query = query.filter(PolicyDocument.region.like("해외%") | PolicyDocument.region.like("국제기구%"))
                else:
                    query = query.filter(PolicyDocument.region.like(f"%{reg}%"))
            if q:
                fts = search_fts5_ranked(db, q, limit=300)
                if fts is not None:
                    doc_ids, _, _ = fts
                    query = query.filter(PolicyDocument.id.in_(doc_ids) if doc_ids else (PolicyDocument.id == -1))
                else:
                    fmt = f"%{q}%"
                    query = query.filter(
                        or_(
                            PolicyDocument.title.ilike(fmt),
                            PolicyDocument.content.ilike(fmt),
                            PolicyDocument.attachment_text.ilike(fmt),
                            PolicyDocument.keywords.ilike(fmt),
                            PolicyDocument.source_name.ilike(fmt),
                        )
                    )
            total = query.count()
            docs = query.order_by(desc(PolicyDocument.published_at)).limit(limit).all()
            return {
                "total": total,
                "items": [
                    {
                        "id": d.id,
                        "title": d.translated_title or d.title,
                        "source_name": normalize_source_name(d.source_name),
                        "region": d.region,
                        "category": d.category,
                        "doc_type": d.doc_type,
                        "impact_level": d.impact_level,
                        "impact_score": d.impact_score,
                        "content_status": d.content_status or "stub",
                        "budget_text": d.budget_text,
                        "published_at": d.published_at.isoformat() if d.published_at else None,
                        "url": d.canonical_url or d.url,
                    }
                    for d in docs
                ],
            }

        if name == "get_policy_detail":
            doc_id = int(arguments["doc_id"])
            doc = db.query(PolicyDocument).filter(PolicyDocument.id == doc_id).first()
            if not doc:
                return {"error": f"Document {doc_id} not found"}
            corpus = db.query(PolicyDocument).order_by(desc(PolicyDocument.published_at)).limit(400).all()
            related = find_related_policies(doc, corpus, top_k=5)
            return {
                "id": doc.id,
                "title": doc.title,
                "translated_title": doc.translated_title,
                "source_name": normalize_source_name(doc.source_name),
                "region": doc.region,
                "category": doc.category,
                "secondary_categories": doc.secondary_categories,
                "school_level": doc.school_level,
                "impact_level": doc.impact_level,
                "impact_score": doc.impact_score,
                "impact_reasons": doc.impact_reasons,
                "budget_text": doc.budget_text,
                "deadline_date": doc.deadline_date,
                "summary_3lines": doc.summary_3lines,
                "content_status": doc.content_status or "stub",
                "content_source": doc.content_source or "rss",
                "canonical_url": doc.canonical_url or doc.url,
                "content": (doc.content or "")[:4000],
                "attachment_text": (doc.attachment_text or "")[:4000] if doc.attachment_text else None,
                "url": doc.url,
                "related_policies": related,
            }

        if name == "get_burst_trends":
            query = db.query(PolicyDocument)
            if arguments.get("category") and arguments["category"] != "전체":
                query = query.filter(PolicyDocument.category == arguments["category"])
            if arguments.get("region") and arguments["region"] != "전체":
                query = query.filter(PolicyDocument.region.like(f"%{arguments['region']}%"))
            docs = query.order_by(desc(PolicyDocument.published_at)).limit(600).all()
            top_n = max(10, min(100, int(arguments.get("top_n", 25))))
            kw_mode = arguments.get("keyword_mode") if arguments.get("keyword_mode") in ("policy", "broad") else "policy"
            facet = arguments.get("facet") or None
            res = analyze_keyword_landscape(docs, top_n=top_n, min_edge=2, keyword_mode=kw_mode, facet=facet)
            return {
                "total_docs": res["total_docs"],
                "keyword_mode": res.get("keyword_mode", kw_mode),
                "facet_distribution": res.get("facet_distribution", []),
                "headline": res["headline"],
                "signals": res["signals"],
                "burst_keywords": res["burst_keywords"],
                "top_keywords": [
                    {
                        "label": n["label"],
                        "count": n["count"],
                        "share": n["share"],
                        "facet": n.get("facet"),
                        "facet_label": n.get("facet_label"),
                        "momentum": n.get("momentum"),
                    }
                    for n in res["network"]["nodes"][:15]
                ],
                "top_pairs": [
                    {"source": e["source"], "target": e["target"], "weight": e["weight"], "pmi": e.get("pmi")}
                    for e in res["network"]["edges"][:10]
                ],
            }

        if name == "compare_regions":
            docs = db.query(PolicyDocument).order_by(desc(PolicyDocument.published_at)).limit(800).all()
            return build_regional_comparison(
                docs,
                selected_regions=arguments.get("regions"),
                category=arguments.get("category"),
                keyword=arguments.get("keyword"),
            )

        if name == "compare_global":
            docs = db.query(PolicyDocument).order_by(desc(PolicyDocument.published_at)).limit(800).all()
            return build_global_comparison(
                docs,
                domain=arguments.get("domain"),
                keyword=arguments.get("keyword"),
            )

        if name == "generate_policy_brief":
            theme = arguments.get("theme") or "전체 종합"
            template = arguments.get("template") or "executive"
            region = arguments.get("region")
            doc_type = arguments.get("doc_type")
            limit = max(5, min(150, int(arguments.get("limit", 60))))
            query = db.query(PolicyDocument)
            if region and region != "전체":
                query = query.filter(PolicyDocument.region.like(f"%{region}%"))
            if doc_type and doc_type != "전체":
                query = query.filter(PolicyDocument.doc_type == doc_type)
            if theme != "전체 종합":
                query = query.filter(
                    or_(
                        PolicyDocument.category.ilike(f"%{theme}%"),
                        PolicyDocument.title.ilike(f"%{theme}%"),
                        PolicyDocument.keywords.ilike(f"%{theme}%"),
                    )
                )
            docs = query.order_by(desc(PolicyDocument.published_at)).limit(limit).all()
            agent = ReportAgent()
            md, src, meta = agent.generate_report_bundle(docs, theme=theme, template=template)
            return {
                "report_source": src,
                "template_type": meta.get("template_type", template),
                "doc_count": len(docs),
                "meta": meta,
                "markdown": md,
            }

        raise ValueError(f"Unknown tool: {name}")
    finally:
        db.close()


def handle_mcp_request(req: dict[str, Any]) -> dict[str, Any] | None:
    """단일 JSON-RPC 2.0 MCP 요청을 처리해 응답 dict를 반환합니다 (알림은 None)."""
    method = req.get("method")
    req_id = req.get("id")
    params = req.get("params") or {}

    # 알림(id 없음)은 응답하지 않음
    if req_id is None and method and method.startswith("notifications/"):
        return None

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": MCP_PROTOCOL_VERSION,
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": SERVER_INFO,
            },
        }
    if method == "ping":
        return {"jsonrpc": "2.0", "id": req_id, "result": {}}
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": req_id, "result": {"tools": MCP_TOOLS}}
    if method == "tools/call":
        tool_name = params.get("name")
        tool_args = params.get("arguments") or {}
        try:
            output = _execute_tool(tool_name, tool_args)
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [
                        {"type": "text", "text": json.dumps(output, ensure_ascii=False, indent=2)}
                    ],
                    "isError": False,
                },
            }
        except Exception as exc:
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": f"Error executing {tool_name}: {exc}"}],
                    "isError": True,
                },
            }

    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    }


def run_stdio_server() -> None:
    """표준 입력/출력(NDJSON) 기반 MCP 서버 메인 루프."""
    init_db()
    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError as exc:
            err = {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": f"Parse error: {exc}"}}
            sys.stdout.write(json.dumps(err, ensure_ascii=False) + "\n")
            sys.stdout.flush()
            continue

        resp = handle_mcp_request(req)
        if resp is not None:
            sys.stdout.write(json.dumps(resp, ensure_ascii=False) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    run_stdio_server()
