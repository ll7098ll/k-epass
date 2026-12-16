import datetime
from collections import Counter

from agents.keyword_engine import analyze_keyword_landscape, clean_policy_text

SOURCE_RULE = "rule"

DOC_TYPE_LABELS = {
    "press": "보도자료",
    "research": "국책연구",
    "media": "교육언론",
    "legislation": "정책·입법",
    "academic": "해외·학술",
}


class ReportAgent:
    """수집된 교육정책 자료의 키워드·분야·주요 정책을 정리하는 동향 보고서 생성기"""

    def generate_report(self, documents: list, theme: str = "전체 종합") -> str:
        """보고서 마크다운 문자열 반환"""
        report_md, _ = self.generate_report_with_source(documents, theme=theme)
        return report_md

    def generate_report_with_source(
        self,
        documents: list,
        theme: str = "전체 종합",
        prev_documents: list | None = None,
    ) -> tuple[str, str]:
        """수집된 정책 자료를 사실 기반으로 집계해 (markdown, report_source) 반환"""
        if not documents:
            return (
                f"# 교육정책 동향 보고서 — {theme}\n\n수집된 정책 자료가 없습니다.",
                SOURCE_RULE,
            )

        return self._factual_digest_report(documents, theme, prev_documents=prev_documents), SOURCE_RULE

    def _factual_digest_report(
        self,
        documents: list,
        theme: str = "전체 종합",
        prev_documents: list | None = None,
    ) -> str:
        today_str = datetime.date.today().strftime("%Y년 %m월 %d일")
        landscape = analyze_keyword_landscape(documents, top_n=30, min_edge=2)

        cat_counter = Counter()
        impact_counter = Counter()
        type_counter = Counter()
        region_counter = Counter()
        domestic_items = []
        international_items = []
        high_impact_items = []
        budget_items = []

        for doc in documents:
            doc_id = getattr(doc, "id", None)
            raw_title = getattr(doc, "translated_title", None) or getattr(doc, "title", "")
            title = clean_policy_text(raw_title) or raw_title
            source = getattr(doc, "source_name", "출처 미상")
            region = getattr(doc, "region", "") or "기타"
            category = getattr(doc, "category", None) or "미분류"
            impact = getattr(doc, "impact_level", None) or "MEDIUM"
            doc_type = getattr(doc, "doc_type", None) or "press"
            url = getattr(doc, "url", None) or ""
            budget = getattr(doc, "budget_text", None)
            pub = getattr(doc, "published_at", None)
            pub_str = pub.strftime("%Y-%m-%d") if hasattr(pub, "strftime") else ""

            cat_counter[category] += 1
            impact_counter[impact] += 1
            type_counter[doc_type] += 1
            region_counter[region] += 1

            date_prefix = f" ({pub_str})" if pub_str else ""
            cite_suffix = f" — [원문]({url})" if url else ""
            id_tag = f" `[#{doc_id}]`" if doc_id else ""
            budget_tag = f" · 예산 {budget}" if budget else ""
            bullet = f"- **[{source} · {region}]** {title}{date_prefix}{budget_tag}{id_tag}{cite_suffix}"
            if budget:
                budget_items.append(f"- **[{source}]** {title}: **{budget}**{date_prefix}")
            if impact == "HIGH":
                high_impact_items.append(bullet)
            if region.startswith("해외") or region.startswith("국제기구") or getattr(doc, "lang", "ko") != "ko":
                international_items.append(bullet)
            else:
                domestic_items.append(bullet)

        total_cnt = len(documents)

        # 직전 동기간 대비 분야별 증감 비교 계산
        prev_cat_counter = Counter()
        has_prev = bool(prev_documents)
        if prev_documents:
            for pdoc in prev_documents:
                prev_cat_counter[getattr(pdoc, "category", None) or "미분류"] += 1

        if has_prev:
            cat_table_header = "| 정책 분야 | 당기 건수 | 비중 | 전기 건수 | 증감 |\n| :--- | :--- | :--- | :--- | :--- |"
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
            cat_table_header = "| 정책 분야 | 건수 | 비중 |\n| :--- | :--- | :--- |"
            cat_rows = "\n".join(
                f"| {cat} | {cnt}건 | {round((cnt / total_cnt) * 100, 1)}% |"
                for cat, cnt in cat_counter.most_common()
            ) or "| 자료 없음 | 0건 | 0% |"

        type_summary = " · ".join(
            f"{DOC_TYPE_LABELS.get(dt, dt)} {cnt}건"
            for dt, cnt in type_counter.most_common()
        )

        top_nodes = landscape.get("network", {}).get("nodes", [])[:12]
        kw_rows = "\n".join(
            f"| {idx} | **{n['label']}** | {n['count']}건 ({n['share']}%) | {', '.join(r['keyword'] for r in n.get('related', [])[:3]) or '-'} |"
            for idx, n in enumerate(top_nodes, 1)
        ) or "| - | 키워드 없음 | 0건 | - |"

        top_edges = landscape.get("network", {}).get("edges", [])[:6]
        edge_bullets = "\n".join(
            f"- **{e['source']} — {e['target']}**: 함께 나온 문서 **{e['weight']}건**"
            for e in top_edges
        ) or "- 함께 자주 다뤄진 주제 쌍이 아직 충분하지 않습니다."

        burst_items = landscape.get("burst_keywords", [])[:5]
        burst_lines = []
        for b in burst_items:
            wow_val = b.get("wow_pct", 0)
            mom_label = "신규 급부상" if b.get("momentum") == "new" else f"평균 대비 {wow_val:+.0f}%"
            burst_lines.append(
                f"- **{b['keyword']}** ({b['category']}): 최근 7일 **{b['recent_7d']}건** ({mom_label})"
            )
        burst_str = (
            "\n".join(burst_lines)
            if burst_lines
            else "- 단기 급상승 신호가 감지된 키워드가 아직 충분하지 않습니다."
        )

        regional_rows = "\n".join(
            f"| {reg} | {cnt}건 | {round((cnt / total_cnt) * 100, 1)}% |"
            for reg, cnt in region_counter.most_common(10)
        ) or "| 자료 없음 | 0건 | 0% |"

        high_impact_str = (
            "\n".join(high_impact_items[:10])
            if high_impact_items
            else "- 해당 조건에서 주요 정책으로 분류된 자료가 없습니다."
        )

        budget_section = (
            "\n\n### 예산 규모 확인 정책\n" + "\n".join(budget_items[:6])
            if budget_items
            else ""
        )

        domestic_str = "\n".join(domestic_items[:15]) if domestic_items else "- 해당 조건의 국내 자료가 없습니다."
        international_str = "\n".join(international_items[:10]) if international_items else "- 해당 조건의 국외 자료가 없습니다."

        top_cat_name, top_cat_cnt = cat_counter.most_common(1)[0]
        top_kw_label = top_nodes[0]["label"] if top_nodes else "-"
        top_kw_cnt = top_nodes[0]["count"] if top_nodes else 0

        return f"""# 교육정책 동향 보고서 — {theme} ({today_str})

> **요약**: {landscape.get('headline', '')}  
> **대상 문서**: 총 **{total_cnt}건** (국내 {len(domestic_items)}건 · 국외 {len(international_items)}건 / {type_summary})

---

## Ⅰ. 요약
- **가장 활발한 분야**: {top_cat_name} ({top_cat_cnt}건, {round((top_cat_cnt / total_cnt) * 100, 1)}%)
- **가장 많이 다뤄진 키워드**: {top_kw_label} ({top_kw_cnt}건)
- **주요 정책 (HIGH)**: {impact_counter.get('HIGH', 0)}건 (전체 {total_cnt}건 중)

### 급상승 의제 (최근 7일 모멘텀)
{burst_str}

---

## Ⅱ. 주요 키워드

### 1. 상위 키워드 (Top 12)
| 순위 | 키워드 | 문서 수 (비중) | 함께 쓰인 키워드 |
| :--- | :--- | :--- | :--- |
{kw_rows}

### 2. 함께 자주 쓰인 주제
{edge_bullets}

---

## Ⅲ. 분야별 · 지역별 현황
{cat_table_header}
{cat_rows}

### 주요 발행 권역 (Top 10)
| 권역 / 출처 지역 | 건수 | 비중 |
| :--- | :--- | :--- |
{regional_rows}

---

## Ⅳ. 주요 정책
{high_impact_str}{budget_section}

---

## Ⅴ. 국내 자료 목록
{domestic_str}

---

## Ⅵ. 국외 자료 목록
{international_str}
"""
