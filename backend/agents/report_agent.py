from __future__ import annotations

import datetime
import re
from collections import Counter
from typing import Any, Optional

from agents.compare_engine import (
    build_global_comparison,
    build_policy_lifecycle,
    build_regional_comparison,
)
from agents.keyword_engine import analyze_keyword_landscape, clean_policy_text
from agents.llm_adapter import synthesize_report_insights_with_local_ai

SOURCE_RULE = "rule"
SOURCE_HYBRID_LLM = "hybrid_llm"

DOC_TYPE_LABELS = {
    "press": "보도자료",
    "research": "국책연구",
    "media": "교육언론",
    "legislation": "정책·입법",
    "academic": "해외·학술",
}

CONTENT_STATUS_LABELS = {
    "full": "원문 전문",
    "partial": "핵심 발췌",
    "stub": "요약 메타",
}

WORKSPACE_STATUS_LABELS = {
    "applied": "검토 완료 · 정책 반영",
    "reviewing": "검토 진행 중",
    "unread": "미열람 · 대기",
}

ROMAN_NUMERALS = ["Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ", "Ⅴ", "Ⅵ", "Ⅶ", "Ⅷ", "Ⅸ", "Ⅹ", "Ⅺ", "Ⅻ"]

ALL_REPORT_SECTIONS: list[dict[str, str]] = [
    {"id": "summary", "label": "핵심 요약 · 급상승 의제"},
    {"id": "lifecycle", "label": "정책 생애주기 5단계 추이"},
    {"id": "regional_compare", "label": "전국 시도교육청 확산·비교"},
    {"id": "global_compare", "label": "국내 vs 해외 정책 대조"},
    {"id": "workspace_memos", "label": "보관함 검토 현황 · 실무 메모"},
    {"id": "briefs", "label": "주요 정책 심층 브리프 (원문 발췌)"},
    {"id": "deadlines_budgets", "label": "시행·마감 일정 및 예산 점검표"},
    {"id": "keywords", "label": "정책 핵심 키워드 · 동시출현 분석"},
    {"id": "distribution", "label": "분야별 · 권역별 현황 (전기 비교)"},
    {"id": "domestic_list", "label": "국내 자료 목록"},
    {"id": "global_list", "label": "국외 자료 목록"},
]

REPORT_TEMPLATES: list[dict[str, Any]] = [
    {
        "id": "executive",
        "label": "종합 정책 동향 보고서",
        "short_label": "종합 동향",
        "description": "정책 핵심 키워드·분야 증감·심층 브리프·일정/예산·국내외 목록을 모두 담은 표준 보고서",
        "default_sections": [
            "summary",
            "keywords",
            "distribution",
            "briefs",
            "deadlines_budgets",
            "domestic_list",
            "global_list",
        ],
    },
    {
        "id": "issue_deep_dive",
        "label": "특정 정책 의제 심층 분석",
        "short_label": "의제 심층",
        "description": "해외·학술 → 국책연구 → 입법 → 교육부·시도 → 언론 5단계 생애주기와 심층 발췌 중심 분석",
        "default_sections": [
            "summary",
            "lifecycle",
            "briefs",
            "deadlines_budgets",
            "keywords",
            "domestic_list",
            "global_list",
        ],
    },
    {
        "id": "comparative",
        "label": "시도·국내외 비교 벤치마킹",
        "short_label": "시도·해외 비교",
        "description": "전국 16개 시도교육청 확산 비교표와 국내 vs 해외(OECD·주요국) 교차 벤치마킹 보고서",
        "default_sections": [
            "summary",
            "regional_compare",
            "global_compare",
            "keywords",
            "briefs",
            "domestic_list",
            "global_list",
        ],
    },
    {
        "id": "one_page_brief",
        "label": "원페이지 핵심 브리핑",
        "short_label": "원페이지",
        "description": "결재·보고 직전 1~2쪽 분량으로 핵심 KPI, Top 5 정책 브리프, 마감/예산, Top 8 정책어 압축",
        "default_sections": [
            "summary",
            "briefs",
            "deadlines_budgets",
            "keywords",
        ],
    },
    {
        "id": "workspace_review",
        "label": "보관함·실무 검토 종합 보고서",
        "short_label": "보관함·검토",
        "description": "스크랩한 정책과 실무자 검토 상태·메모·태그를 검토 단계별로 묶어 정리하는 실무용 보고서",
        "default_sections": [
            "summary",
            "workspace_memos",
            "briefs",
            "deadlines_budgets",
            "keywords",
        ],
    },
]

TEMPLATE_BY_ID: dict[str, dict[str, Any]] = {t["id"]: t for t in REPORT_TEMPLATES}


def _attr(doc: Any, key: str, default: Any = None) -> Any:
    if isinstance(doc, dict):
        return doc.get(key, default)
    return getattr(doc, key, default)


def _iso_date(dt: Any) -> str:
    if isinstance(dt, (datetime.datetime, datetime.date)):
        return dt.strftime("%Y-%m-%d")
    if isinstance(dt, str) and len(dt) >= 10:
        return dt[:10]
    return ""


def _doc_url(doc: Any) -> str:
    return (_attr(doc, "canonical_url") or _attr(doc, "url") or "").strip()


def _is_global_doc(doc: Any) -> bool:
    scope = _attr(doc, "scope")
    if scope == "global":
        return True
    region = _attr(doc, "region") or ""
    lang = _attr(doc, "lang") or "ko"
    return region.startswith("해외") or region.startswith("국제기구") or lang != "ko"


def _doc_content_status(doc: Any) -> str:
    st = _attr(doc, "content_status")
    if st in ("full", "partial", "stub"):
        return st
    att_status = _attr(doc, "attachment_parse_status")
    att_text = (_attr(doc, "attachment_text") or "").strip()
    if att_status == "parsed" and len(att_text) >= 120:
        return "full"
    content = (_attr(doc, "content") or "").strip()
    if len(content) >= 450:
        return "full"
    if len(content) >= 150:
        return "partial"
    return "stub"


def _extract_clean_excerpt(doc: Any, max_chars: int = 240) -> str:
    """요약·본문·첨부 공문서 순으로 군더더기 없는 2~3문장 핵심 발췌를 생성합니다."""
    summary_raw = (_attr(doc, "summary_3lines") or "").strip()
    if summary_raw:
        lines = []
        for ln in summary_raw.splitlines():
            cleaned = re.sub(r"^[\s•\-*·▪▫0-9.)]+\s*", "", ln).strip()
            if not cleaned:
                continue
            if any(skip in cleaned for skip in ("관련 보도자료입니다", "자세한 내용은 원문", "첨부파일을 참고")):
                continue
            lines.append(cleaned)
        if lines:
            joined = " ".join(lines[:2])
            if len(joined) > max_chars:
                return joined[: max_chars - 1].rstrip() + "…"
            return joined

    for field in ("translated_content", "content", "attachment_text"):
        raw = (_attr(doc, field) or "").strip()
        if not raw:
            continue
        cleaned = clean_policy_text(raw)
        if len(cleaned) < 25:
            continue
        # 첫 2~3문장 추출
        sentences = [s.strip() for s in re.split(r"(?<=[.!?다요])\s+|\n+", cleaned) if len(s.strip()) >= 12]
        if sentences:
            picked = []
            acc = 0
            for sent in sentences:
                if any(skip in sent for skip in ("관련 보도자료입니다", "자세한 내용은 원문", "무단전재")):
                    continue
                picked.append(sent)
                acc += len(sent)
                if len(picked) >= 2 or acc >= max_chars:
                    break
            if picked:
                text = " ".join(picked)
                return (text[: max_chars - 1].rstrip() + "…") if len(text) > max_chars else text
        return (cleaned[: max_chars - 1].rstrip() + "…") if len(cleaned) > max_chars else cleaned
    return ""


def _esc_md_cell(text: str, max_len: int = 90) -> str:
    s = re.sub(r"\s+", " ", str(text or "")).replace("|", "·").strip()
    if len(s) > max_len:
        s = s[: max_len - 1].rstrip() + "…"
    return s or "-"


class ReportAgent:
    """수집된 교육정책 자료의 정책 키워드·분야·생애주기·비교·심층 발췌를 구조화하는 차세대 보고서 엔진"""

    def generate_report(self, documents: list, theme: str = "전체 종합") -> str:
        """보고서 마크다운 문자열 반환 (하위 호환)"""
        report_md, _ = self.generate_report_with_source(documents, theme=theme)
        return report_md

    def generate_report_with_source(
        self,
        documents: list,
        theme: str = "전체 종합",
        prev_documents: list | None = None,
    ) -> tuple[str, str]:
        """수집된 정책 자료를 사실 기반으로 집계해 (markdown, report_source) 반환 (하위 호환)"""
        report_md, report_source, _ = self.generate_report_bundle(
            documents=documents,
            theme=theme,
            template="executive",
            prev_documents=prev_documents,
        )
        return report_md, report_source

    def generate_report_bundle(
        self,
        documents: list,
        theme: str = "전체 종합",
        template: str = "executive",
        prev_documents: list | None = None,
        sections: Optional[list[str]] = None,
        workspace_memos: Optional[dict[int, dict[str, Any]]] = None,
        ai_config: Any = None,
        use_local_ai: bool = False,
        keyword_mode: str = "policy",
        focus_keyword: Optional[str] = None,
    ) -> tuple[str, str, dict[str, Any]]:
        """
        템플릿·선택 섹션·비교/생애주기·보관함 메모·선택형 로컬 AI 보강을 결합해
        (markdown, report_source, meta_dict) 3-튜플을 반환합니다.
        """
        tpl = TEMPLATE_BY_ID.get(template, TEMPLATE_BY_ID["executive"])
        tpl_id = tpl["id"]
        is_compact = tpl_id == "one_page_brief"

        if not documents:
            empty_meta = {
                "template_type": tpl_id,
                "template_label": tpl["label"],
                "theme": theme,
                "total_docs": 0,
                "korean_count": 0,
                "global_count": 0,
                "high_impact_count": 0,
                "fulltext_count": 0,
                "attachment_parsed_count": 0,
                "budget_count": 0,
                "deadline_count": 0,
                "top_categories": [],
                "top_keywords": [],
                "facet_distribution": [],
                "doc_ids": [],
                "ai_enhanced": False,
            }
            return (
                f"# 교육정책 동향 보고서 — {theme}\n\n수집된 정책 자료가 없습니다.",
                SOURCE_RULE,
                empty_meta,
            )

        valid_section_ids = {s["id"] for s in ALL_REPORT_SECTIONS}
        if sections:
            active_sections = [s for s in sections if s in valid_section_ids]
            if not active_sections:
                active_sections = list(tpl["default_sections"])
        else:
            active_sections = list(tpl["default_sections"])

        today_str = datetime.date.today().strftime("%Y년 %m월 %d일")
        landscape = analyze_keyword_landscape(
            documents,
            top_n=35,
            min_edge=2,
            keyword_mode=keyword_mode if keyword_mode in ("policy", "broad") else "policy",
        )

        cat_counter: Counter[str] = Counter()
        impact_counter: Counter[str] = Counter()
        type_counter: Counter[str] = Counter()
        region_counter: Counter[str] = Counter()

        domestic_docs: list[Any] = []
        international_docs: list[Any] = []
        high_impact_docs: list[Any] = []
        budget_docs: list[Any] = []
        deadline_docs: list[Any] = []
        fulltext_count = 0
        attachment_parsed_count = 0
        doc_ids: list[int] = []

        for doc in documents:
            doc_id = _attr(doc, "id")
            if isinstance(doc_id, int):
                doc_ids.append(doc_id)
            category = _attr(doc, "category") or "미분류"
            impact = (_attr(doc, "impact_level") or "MEDIUM").upper()
            doc_type = _attr(doc, "doc_type") or "press"
            region = _attr(doc, "region") or "기타"
            status = _doc_content_status(doc)

            cat_counter[category] += 1
            impact_counter[impact] += 1
            type_counter[doc_type] += 1
            region_counter[region] += 1

            if status == "full":
                fulltext_count += 1
            if _attr(doc, "attachment_parse_status") == "parsed":
                attachment_parsed_count += 1
            if impact == "HIGH":
                high_impact_docs.append(doc)
            if _attr(doc, "budget_text"):
                budget_docs.append(doc)
            if _attr(doc, "deadline_date"):
                deadline_docs.append(doc)
            if _is_global_doc(doc):
                international_docs.append(doc)
            else:
                domestic_docs.append(doc)

        total_cnt = len(documents)
        prev_total = len(prev_documents) if prev_documents else 0
        prev_delta = None
        if prev_documents is not None and prev_total > 0:
            prev_delta = {
                "prev_total": prev_total,
                "delta_count": total_cnt - prev_total,
                "delta_pct": round(((total_cnt - prev_total) / prev_total) * 100, 1),
            }

        top_nodes = landscape.get("network", {}).get("nodes", [])
        top_cat_name, top_cat_cnt = cat_counter.most_common(1)[0]
        top_kw_label = top_nodes[0]["label"] if top_nodes else "-"
        top_kw_cnt = top_nodes[0]["count"] if top_nodes else 0

        type_summary = " · ".join(
            f"{DOC_TYPE_LABELS.get(dt, dt)} {cnt}건"
            for dt, cnt in type_counter.most_common()
        )
        fulltext_pct = round((fulltext_count / total_cnt) * 100, 1)

        # ---- 마크다운 본문 조립 ----
        parts: list[str] = [
            f"# 교육정책 동향 보고서 — {theme} ({today_str})",
            "",
            f"> **보고서 유형**: {tpl['label']}  ",
            f"> **핵심 요약**: {landscape.get('headline', '')}  ",
            f"> **분석 범위**: 총 **{total_cnt}건** (국내 {len(domestic_docs)}건 · 국외 {len(international_docs)}건 · 원문/첨부 전문 확보 {fulltext_count}건({fulltext_pct}%) / {type_summary})",
            "",
            "---",
        ]

        sec_idx = 0

        def _next_heading(title_text: str) -> str:
            nonlocal sec_idx
            roman = ROMAN_NUMERALS[sec_idx] if sec_idx < len(ROMAN_NUMERALS) else str(sec_idx + 1)
            sec_idx += 1
            return f"## {roman}. {title_text}"

        def _format_doc_bullet(doc: Any) -> str:
            did = _attr(doc, "id")
            raw_title = _attr(doc, "translated_title") or _attr(doc, "title") or ""
            title = clean_policy_text(raw_title) or raw_title
            source = _attr(doc, "source_name") or "출처 미상"
            region = _attr(doc, "region") or "기타"
            pub_str = _iso_date(_attr(doc, "published_at"))
            url = _doc_url(doc)
            budget = _attr(doc, "budget_text")
            deadline = _attr(doc, "deadline_date")
            date_prefix = f" ({pub_str})" if pub_str else ""
            budget_tag = f" · 예산 {budget}" if budget else ""
            deadline_tag = f" · 기한 {deadline}" if deadline else ""
            id_tag = f" `[#{did}]`" if did else ""
            cite_suffix = f" — [원문]({url})" if url else ""
            return f"- **[{source} · {region}]** {title}{date_prefix}{budget_tag}{deadline_tag}{id_tag}{cite_suffix}"

        # 섹션별 렌더링
        for sec_id in active_sections:
            if sec_id == "summary":
                facet_dist = landscape.get("facet_distribution", [])
                facet_top = " · ".join(
                    f"{f['label']} {f.get('doc_count', f.get('count', 0))}건"
                    for f in facet_dist[:4]
                    if f.get("doc_count", f.get("count", 0)) > 0
                )
                delta_line = ""
                if prev_delta:
                    sign = "+" if prev_delta["delta_pct"] > 0 else ""
                    delta_line = f" (전기 {prev_delta['prev_total']}건 대비 {sign}{prev_delta['delta_pct']}%)"

                burst_items = landscape.get("burst_keywords", [])[: (4 if is_compact else 6)]
                burst_lines = []
                for b in burst_items:
                    wow_val = b.get("wow_pct", 0)
                    mom_label = "신규 급부상" if b.get("momentum") in ("new", "emerging") else f"평균 대비 {wow_val:+.0f}%"
                    burst_lines.append(
                        f"- **{b['keyword']}** ({b.get('category', '교육정책')}): 최근 7일 **{b['recent_7d']}건** ({mom_label})"
                    )
                burst_str = "\n".join(burst_lines) if burst_lines else "- 단기 급상승 신호가 감지된 정책 키워드가 아직 충분하지 않습니다."

                sec_block = [
                    "",
                    _next_heading("요약 및 시그널"),
                    f"- **분석 규모**: 총 {total_cnt}건{delta_line} (원문·첨부 전문 확보 {fulltext_count}건, 첨부 공문서 파싱 {attachment_parsed_count}건)",
                    f"- **가장 활발한 분야**: {top_cat_name} ({top_cat_cnt}건, {round((top_cat_cnt / total_cnt) * 100, 1)}%)",
                    f"- **핵심 정책 키워드**: {top_kw_label} ({top_kw_cnt}건)",
                    f"- **주요 정책 (HIGH)**: {impact_counter.get('HIGH', 0)}건 · 예산 명시 {len(budget_docs)}건 · 시행·마감 명시 {len(deadline_docs)}건",
                ]
                if facet_top:
                    sec_block.append(f"- **정책 의제 유형 분포**: {facet_top}")
                sec_block.extend([
                    "",
                    "### 급상승 정책 의제 (최근 7일 모멘텀)",
                    burst_str,
                    "",
                    "---",
                ])
                parts.extend(sec_block)

            elif sec_id == "lifecycle":
                lc = build_policy_lifecycle(documents, keyword=focus_keyword)
                lane_rows = []
                for lane in lc.get("lanes", []):
                    rep_docs = lane.get("docs", [])
                    if rep_docs:
                        rep_title = _esc_md_cell(rep_docs[0].get("title", ""), 55)
                        rep_id = f" [#{rep_docs[0]['id']}]" if rep_docs[0].get("id") else ""
                        rep_str = f"{rep_title}{rep_id}"
                    else:
                        rep_str = "-"
                    span = "-"
                    if lane.get("first_date") and lane.get("last_date"):
                        span = (
                            lane["first_date"]
                            if lane["first_date"] == lane["last_date"]
                            else f"{lane['first_date']} ~ {lane['last_date']}"
                        )
                    lane_rows.append(
                        f"| {lane['step']}단계 | **{lane['label']}** | {lane['count']}건 | {span} | {rep_str} |"
                    )
                parts.extend([
                    "",
                    _next_heading("정책 생애주기 5단계 추이"),
                    f"해외·학술 선행연구에서 국책연구, 입법·법령, 교육부·시도교육청 공식 발표, 교육언론 현장 반응으로 이어지는 확산 흐름입니다 (매칭 {lc.get('total_matched', 0)}건).",
                    "",
                    "| 단계 | 정책 채널 레인 | 건수 | 보도 기간 | 대표 문서 |",
                    "| :---: | :--- | :---: | :--- | :--- |",
                    *(lane_rows or ["| - | 자료 없음 | 0건 | - | - |"]),
                    "",
                    "---",
                ])

            elif sec_id == "regional_compare":
                reg_cmp = build_regional_comparison(documents, keyword=focus_keyword)
                sbs = reg_cmp.get("side_by_side", [])
                reg_rows = []
                for item in sbs:
                    top_cats = ", ".join(f"{c['name']}({c['count']})" for c in item.get("top_categories", [])[:2]) or "-"
                    top_kws = ", ".join(k["keyword"] for k in item.get("top_keywords", [])[:4]) or "-"
                    budgets = ", ".join(item.get("budgets", [])[:2]) or "-"
                    reg_rows.append(
                        f"| **{item['region']}** | {item['total_count']}건 | {item['high_impact_count']}건 | {_esc_md_cell(top_cats, 40)} | {_esc_md_cell(top_kws, 40)} | {_esc_md_cell(budgets, 30)} |"
                    )
                parts.extend([
                    "",
                    _next_heading("전국 시도교육청 확산 · 비교"),
                    f"국내 문서 총 **{reg_cmp.get('total_domestic_docs', 0)}건** 중 활동량이 높은 주요 권역을 나란히 대조한 결과입니다.",
                    "",
                    "| 비교 권역 | 문서 수 | 주요 정책(HIGH) | 집중 분야 | 핵심 정책 키워드 | 확인 예산 |",
                    "| :--- | :---: | :---: | :--- | :--- | :--- |",
                    *(reg_rows or ["| 자료 없음 | 0건 | 0건 | - | - | - |"]),
                    "",
                    "---",
                ])

            elif sec_id == "global_compare":
                glob_cmp = build_global_comparison(documents, keyword=focus_keyword)
                dom_info = glob_cmp.get("domestic", {})
                glb_info = glob_cmp.get("global", {})
                shared = glob_cmp.get("shared_concepts", [])
                overview_rows = [
                    f"| {row['domain']} | {row['domestic_count']}건 | {row['global_count']}건 | {row['total']}건 |"
                    for row in glob_cmp.get("domain_overview", [])[:8]
                    if row.get("total", 0) > 0
                ]
                shared_lines = [
                    f"- **{s['domestic_term']} ↔ {s['global_term']}**: 국내 {s['domestic_count']}건 · 해외 {s['global_count']}건"
                    for s in shared[:6]
                ]
                dom_kws = ", ".join(f"{k['keyword']}({k['count']})" for k in dom_info.get("top_keywords", [])[:6]) or "-"
                glb_kws = ", ".join(f"{k['keyword']}({k['count']})" for k in glb_info.get("top_keywords", [])[:6]) or "-"
                glb_ctry = ", ".join(f"{c['region']}({c['count']})" for c in glb_info.get("countries", [])[:5]) or "-"

                parts.extend([
                    "",
                    _next_heading("국내 vs 해외 교육정책 대조 벤치마킹"),
                    f"- **비교 기준 영역**: {glob_cmp.get('active_domain', '전체')} (국내 {dom_info.get('count', 0)}건 vs 해외 {glb_info.get('count', 0)}건)",
                    f"- **국내 핵심 키워드**: {dom_kws}",
                    f"- **해외 핵심 키워드**: {glb_kws}",
                    f"- **주요 해외 발신 권역**: {glb_ctry}",
                    "",
                    "### 영역별 국내·해외 동향 대조",
                    "| 실질 정책 영역 | 국내 | 해외 | 합계 |",
                    "| :--- | :---: | :---: | :---: |",
                    *(overview_rows or ["| 자료 없음 | 0건 | 0건 | 0건 |"]),
                ])
                if shared_lines:
                    parts.extend(["", "### 한·영 교차 공통 정책 개념", *shared_lines])
                parts.extend(["", "---"])

            elif sec_id == "workspace_memos":
                memos = workspace_memos or {}
                grouped: dict[str, list[tuple[Any, dict[str, Any]]]] = {
                    "applied": [],
                    "reviewing": [],
                    "unread": [],
                }
                for doc in documents:
                    did = _attr(doc, "id")
                    info = memos.get(did) or memos.get(str(did)) if did is not None else None
                    st = (info or {}).get("status", "reviewing")
                    if st not in grouped:
                        st = "reviewing"
                    grouped[st].append((doc, info or {}))

                parts.extend([
                    "",
                    _next_heading("보관함 검토 현황 및 실무자 메모"),
                    f"선택된 **{total_cnt}건**의 정책 자료에 대한 실무 검토 진행 현황과 작성 메모를 단계별로 정리했습니다 "
                    f"(반영 완료 {len(grouped['applied'])}건 · 검토 중 {len(grouped['reviewing'])}건 · 미열람 {len(grouped['unread'])}건).",
                ])
                for st_key in ("applied", "reviewing", "unread"):
                    entries = grouped[st_key]
                    if not entries:
                        continue
                    parts.append("")
                    parts.append(f"### {WORKSPACE_STATUS_LABELS[st_key]} ({len(entries)}건)")
                    for doc, info in entries:
                        did = _attr(doc, "id")
                        raw_title = _attr(doc, "translated_title") or _attr(doc, "title") or ""
                        title = clean_policy_text(raw_title) or raw_title
                        src = _attr(doc, "source_name") or "출처 미상"
                        url = _doc_url(doc)
                        col_name = info.get("collection_name")
                        tags = (info.get("tags") or "").strip()
                        memo_txt = (info.get("memo") or "").strip()
                        col_badge = f" · 폴더: {col_name}" if col_name else ""
                        tag_badge = f" · 태그: {tags}" if tags else ""
                        id_tag = f" `[#{did}]`" if did else ""
                        link_tag = f" — [원문]({url})" if url else ""
                        parts.append(f"- **[{src}]** {title}{col_badge}{tag_badge}{id_tag}{link_tag}")
                        if memo_txt:
                            parts.append(f"  > 실무 메모: {memo_txt}")
                parts.extend(["", "---"])

            elif sec_id == "briefs":
                brief_limit = 5 if is_compact else 8
                ranked_docs = sorted(
                    documents,
                    key=lambda d: (
                        1 if (_attr(d, "impact_level") or "").upper() == "HIGH" else 0,
                        int(_attr(d, "impact_score") or 50),
                        1 if _doc_content_status(d) == "full" else 0,
                        _iso_date(_attr(d, "published_at")),
                    ),
                    reverse=True,
                )[:brief_limit]

                parts.extend([
                    "",
                    _next_heading(f"주요 정책 심층 브리프 (Top {len(ranked_docs)})"),
                ])
                for idx, doc in enumerate(ranked_docs, 1):
                    did = _attr(doc, "id")
                    raw_title = _attr(doc, "translated_title") or _attr(doc, "title") or ""
                    title = clean_policy_text(raw_title) or raw_title
                    src = _attr(doc, "source_name") or "출처 미상"
                    reg = _attr(doc, "region") or "기타"
                    pub_str = _iso_date(_attr(doc, "published_at"))
                    imp = (_attr(doc, "impact_level") or "MEDIUM").upper()
                    imp_score = _attr(doc, "impact_score") or 50
                    school_lvl = _attr(doc, "school_level") or "전체"
                    audience = _attr(doc, "target_audience") or ""
                    budget = _attr(doc, "budget_text")
                    deadline = _attr(doc, "deadline_date")
                    st_code = _doc_content_status(doc)
                    st_label = CONTENT_STATUS_LABELS.get(st_code, st_code)
                    if _attr(doc, "attachment_parse_status") == "parsed":
                        st_label = "원문·첨부 전문"
                    url = _doc_url(doc)
                    id_tag = f" `[#{did}]`" if did else ""
                    link_tag = f" · [원문 바로가기]({url})" if url else ""

                    meta_items = [
                        f"영향도 **{imp}**({imp_score}점)",
                        f"학교급 {school_lvl}",
                        f"확보상태 {st_label}",
                    ]
                    if audience:
                        meta_items.append(f"대상 {audience}")
                    if budget:
                        meta_items.append(f"예산 **{budget}**")
                    if deadline:
                        meta_items.append(f"기준일 **{deadline}**")

                    parts.append(f"### {idx}. [{src} · {reg}] {title}{id_tag}")
                    parts.append(f"- **메타정보**: {pub_str or '일자 미상'} · {' · '.join(meta_items)}{link_tag}")
                    excerpt = _extract_clean_excerpt(doc, max_chars=210 if is_compact else 280)
                    if excerpt:
                        parts.append(f"> {excerpt}")
                parts.extend(["", "---"])

            elif sec_id == "deadlines_budgets":
                parts.extend([
                    "",
                    _next_heading("시행·마감 일정 및 예산 점검표"),
                ])
                if deadline_docs:
                    sorted_deadlines = sorted(
                        deadline_docs,
                        key=lambda d: str(_attr(d, "deadline_date") or "9999-99-99"),
                    )[:10]
                    dl_rows = []
                    for d in sorted_deadlines:
                        did = _attr(d, "id")
                        raw_title = _attr(d, "translated_title") or _attr(d, "title") or ""
                        title = _esc_md_cell(clean_policy_text(raw_title) or raw_title, 52)
                        id_str = f" `[#{did}]`" if did else ""
                        dl_rows.append(
                            f"| **{_attr(d, 'deadline_date')}** | {_esc_md_cell(_attr(d, 'source_name'), 20)} | {title}{id_str} | {_esc_md_cell(_attr(d, 'category'), 18)} | {_esc_md_cell(_attr(d, 'budget_text') or '-', 20)} |"
                        )
                    parts.extend([
                        "### 시행 · 마감 기준일 캘린더",
                        "| 기준일 | 기관 | 정책명 | 분야 | 예산 |",
                        "| :---: | :--- | :--- | :--- | :--- |",
                        *dl_rows,
                        "",
                    ])
                else:
                    parts.append("- 본 분석 범위에서 명시적 시행·마감 기준일이 추출된 문서는 없습니다.")
                    parts.append("")

                if budget_docs:
                    bg_rows = []
                    for d in budget_docs[:10]:
                        did = _attr(d, "id")
                        raw_title = _attr(d, "translated_title") or _attr(d, "title") or ""
                        title = _esc_md_cell(clean_policy_text(raw_title) or raw_title, 55)
                        id_str = f" `[#{did}]`" if did else ""
                        bg_rows.append(
                            f"| **{_esc_md_cell(_attr(d, 'budget_text'), 24)}** | {_esc_md_cell(_attr(d, 'source_name'), 20)} | {title}{id_str} | {_iso_date(_attr(d, 'published_at')) or '-'} |"
                        )
                    parts.extend([
                        "### 예산 규모 확인 정책",
                        "| 예산 규모 | 기관 | 정책명 | 발표일 |",
                        "| :--- | :--- | :--- | :---: |",
                        *bg_rows,
                    ])
                else:
                    parts.append("- 본 분석 범위에서 구체적 예산 수치가 명시된 문서는 없습니다.")
                parts.extend(["", "---"])

            elif sec_id == "keywords":
                kw_limit = 8 if is_compact else 12
                shown_nodes = top_nodes[:kw_limit]
                kw_rows = "\n".join(
                    f"| {idx} | **{n['label']}** | {n.get('facet_label', '정책')} | {n['count']}건 ({n['share']}%) | {', '.join(r['keyword'] for r in n.get('related', [])[:3]) or '-'} |"
                    for idx, n in enumerate(shown_nodes, 1)
                ) or "| - | 키워드 없음 | - | 0건 | - |"

                top_edges = landscape.get("network", {}).get("edges", [])[: (4 if is_compact else 6)]
                edge_bullets = "\n".join(
                    f"- **{e['source']} — {e['target']}**: 동시출현 **{e['weight']}건**"
                    + (f" (연관 강도 PMI {e['pmi']})" if e.get("pmi") is not None else "")
                    for e in top_edges
                ) or "- 함께 자주 다뤄진 정책 주제 쌍이 아직 충분하지 않습니다."

                parts.extend([
                    "",
                    _next_heading("주요 키워드 분석"),
                    "",
                    f"### 1. 상위 정책 키워드 (Top {len(shown_nodes)})",
                    "| 순위 | 정책 키워드 | 정책 유형 | 문서 수 (비중) | 함께 쓰인 키워드 |",
                    "| :---: | :--- | :--- | :---: | :--- |",
                    kw_rows,
                    "",
                    "### 2. 함께 자주 쓰인 주제 (정책 연계 쌍)",
                    edge_bullets,
                    "",
                    "---",
                ])

            elif sec_id == "distribution":
                prev_cat_counter: Counter[str] = Counter()
                has_prev = bool(prev_documents)
                if prev_documents:
                    for pdoc in prev_documents:
                        prev_cat_counter[_attr(pdoc, "category") or "미분류"] += 1

                if has_prev:
                    cat_table_header = "| 정책 분야 | 당기 건수 | 비중 | 전기 건수 | 증감 |\n| :--- | :---: | :---: | :---: | :---: |"
                    cat_rows_list = []
                    for cat, cnt in cat_counter.most_common():
                        prev_cnt = prev_cat_counter.get(cat, 0)
                        if prev_cnt > 0:
                            delta = round(((cnt - prev_cnt) / prev_cnt) * 100, 1)
                            delta_str = f"+{delta}% ▲" if delta > 0 else (f"{delta}% ▼" if delta < 0 else "0.0% -")
                        else:
                            delta_str = "신규 진입 ▲" if cnt > 0 else "-"
                        cat_rows_list.append(
                            f"| {cat} | {cnt}건 | {round((cnt / total_cnt) * 100, 1)}% | {prev_cnt}건 | {delta_str} |"
                        )
                    cat_rows = "\n".join(cat_rows_list) or "| 자료 없음 | 0건 | 0% | 0건 | - |"
                else:
                    cat_table_header = "| 정책 분야 | 건수 | 비중 |\n| :--- | :---: | :---: |"
                    cat_rows = "\n".join(
                        f"| {cat} | {cnt}건 | {round((cnt / total_cnt) * 100, 1)}% |"
                        for cat, cnt in cat_counter.most_common()
                    ) or "| 자료 없음 | 0건 | 0% |"

                regional_rows = "\n".join(
                    f"| {reg} | {cnt}건 | {round((cnt / total_cnt) * 100, 1)}% |"
                    for reg, cnt in region_counter.most_common(10)
                ) or "| 자료 없음 | 0건 | 0% |"

                parts.extend([
                    "",
                    _next_heading("분야별 · 권역별 현황"),
                    cat_table_header,
                    cat_rows,
                    "",
                    "### 주요 발행 권역 (Top 10)",
                    "| 권역 / 출처 지역 | 건수 | 비중 |",
                    "| :--- | :---: | :---: |",
                    regional_rows,
                    "",
                    "---",
                ])

            elif sec_id == "domestic_list":
                dom_str = (
                    "\n".join(_format_doc_bullet(d) for d in domestic_docs[:18])
                    if domestic_docs
                    else "- 해당 조건의 국내 자료가 없습니다."
                )
                parts.extend([
                    "",
                    _next_heading("국내 자료 목록"),
                    dom_str,
                    "",
                    "---",
                ])

            elif sec_id == "global_list":
                glb_str = (
                    "\n".join(_format_doc_bullet(d) for d in international_docs[:12])
                    if international_docs
                    else "- 해당 조건의 국외 자료가 없습니다."
                )
                parts.extend([
                    "",
                    _next_heading("국외 자료 목록"),
                    glb_str,
                    "",
                    "---",
                ])

        # 선택형(Opt-in) 로컬 AI 시사점 보강
        report_source = SOURCE_RULE
        ai_enhanced = False
        if use_local_ai and ai_config is not None:
            ranked_for_ai = sorted(
                documents,
                key=lambda d: (
                    int(_attr(d, "impact_score") or 50),
                    1 if _doc_content_status(d) == "full" else 0,
                ),
                reverse=True,
            )[:8]
            ai_section = synthesize_report_insights_with_local_ai(
                theme=theme,
                context_docs=ranked_for_ai,
                landscape=landscape,
                cfg=ai_config,
            )
            if ai_section:
                report_source = SOURCE_HYBRID_LLM
                ai_enhanced = True
                parts.extend([
                    "",
                    _next_heading("정책 시사점 및 현장 대응 검토 (로컬 AI 보조)"),
                    "> *본 장은 로컬 AI 모델이 위 근거 문서 발췌만 참조해 생성한 참고 초안이며, 모든 사실은 `[#ID]` 원문 확인이 필요합니다.*",
                    "",
                    ai_section,
                    "",
                    "---",
                ])

        # 마지막 구분선 정리
        while parts and parts[-1] in ("", "---"):
            parts.pop()
        markdown_text = "\n".join(parts) + "\n"

        meta_dict: dict[str, Any] = {
            "template_type": tpl_id,
            "template_label": tpl["label"],
            "theme": theme,
            "keyword_mode": landscape.get("keyword_mode", "policy"),
            "total_docs": total_cnt,
            "korean_count": len(domestic_docs),
            "global_count": len(international_docs),
            "high_impact_count": impact_counter.get("HIGH", 0),
            "fulltext_count": fulltext_count,
            "fulltext_pct": fulltext_pct,
            "attachment_parsed_count": attachment_parsed_count,
            "budget_count": len(budget_docs),
            "deadline_count": len(deadline_docs),
            "top_categories": [
                {"name": cat, "count": cnt, "share": round((cnt / total_cnt) * 100, 1)}
                for cat, cnt in cat_counter.most_common(8)
            ],
            "top_keywords": [
                {
                    "label": n["label"],
                    "count": n["count"],
                    "share": n["share"],
                    "facet": n.get("facet", "issue"),
                    "facet_label": n.get("facet_label", "핵심 정책"),
                }
                for n in top_nodes[:10]
            ],
            "facet_distribution": landscape.get("facet_distribution", []),
            "sections": active_sections,
            "doc_ids": doc_ids[:200],
            "prev_delta": prev_delta,
            "ai_enhanced": ai_enhanced,
        }
        return markdown_text, report_source, meta_dict
