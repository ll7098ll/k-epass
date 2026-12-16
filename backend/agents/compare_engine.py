"""
K-EPASS 정책 비교·확산·생애주기·유사문서 분석 엔진 (v2.5).

1) 16개 시도교육청(+중앙) × 12대 정책 영역 확산 히트맵 및 최대 4개 지역 나란히 비교
2) 국내 vs 해외 동일 주제 대조 보드 (실질 도메인 직교 매핑 + 한영 교차 개념 정렬)
3) 정책 생애주기 5레인 타임라인 (학술 → 국책연구 → 입법 → 교육부·시도 → 교육언론)
4) TF-IDF 코사인 유사도 기반 "유사·연관 정책 Top K" 추천 (Zero-Dependency)
"""

from __future__ import annotations

import datetime
import math
from collections import Counter, defaultdict
from typing import Any, Iterable, Optional

from agents.classifier_agent import CATEGORIES, ClassifierAgent
from agents.keyword_engine import (
    CROSS_LINGUAL_EQUIVALENTS,
    clean_policy_text,
    extract_policy_keywords,
)

DOMESTIC_REGIONS_ORDER = [
    "전국/중앙",
    "서울",
    "경기",
    "인천",
    "부산",
    "대구",
    "울산",
    "대전",
    "세종",
    "강원",
    "충북",
    "충남",
    "전북",
    "광주·전남",
    "경북",
    "경남",
    "제주",
]

SUBSTANTIVE_DOMAINS = [c for c in CATEGORIES if c != "글로벌 교육동향"]

LIFECYCLE_LANES = [
    {"id": "academic", "label": "해외·학술 선행연구", "step": 1},
    {"id": "research", "label": "국책연구기관 정책연구", "step": 2},
    {"id": "legislation", "label": "정책·입법·법령예고", "step": 3},
    {"id": "press", "label": "교육부·시도교육청 발표", "step": 4},
    {"id": "media", "label": "교육 전문언론·현장 반응", "step": 5},
]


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


def _doc_keywords(doc: Any) -> list[str]:
    raw = _attr(doc, "keywords") or ""
    parts = [p.strip().lstrip("#") for p in str(raw).split(",") if p.strip()]
    if parts:
        return parts[:6]
    return extract_policy_keywords(
        _attr(doc, "title") or "",
        content=_attr(doc, "content") or "",
        category=_attr(doc, "category") or "",
        lang=_attr(doc, "lang") or "ko",
        max_keywords=6,
    )


def _doc_substantive_domains(doc: Any) -> list[str]:
    """문서의 주 카테고리 + 보조 카테고리를 합쳐 실질 도메인 목록을 반환합니다."""
    domains: list[str] = []
    primary = _attr(doc, "category") or ""
    if primary and primary != "글로벌 교육동향":
        domains.append(primary)
    sec_raw = _attr(doc, "secondary_categories") or ""
    for part in str(sec_raw).split(","):
        d = part.strip()
        if d and d != "글로벌 교육동향" and d not in domains:
            domains.append(d)
    if not domains:
        inferred = ClassifierAgent.classify_substantive_domains(
            _attr(doc, "title") or "",
            _attr(doc, "content") or "",
        )
        domains.extend(inferred)
    return domains or ["초중등교육"]


def _doc_brief(doc: Any) -> dict[str, Any]:
    raw_title = _attr(doc, "translated_title") or _attr(doc, "title") or ""
    return {
        "id": _attr(doc, "id"),
        "title": clean_policy_text(raw_title) or raw_title,
        "source_name": _attr(doc, "source_name") or "출처 미상",
        "region": _attr(doc, "region") or "전국/중앙",
        "category": _attr(doc, "category") or "초중등교육",
        "secondary_categories": _attr(doc, "secondary_categories"),
        "doc_type": _attr(doc, "doc_type") or "press",
        "impact_level": _attr(doc, "impact_level") or "MEDIUM",
        "impact_score": _attr(doc, "impact_score") or 50,
        "budget_text": _attr(doc, "budget_text"),
        "deadline_date": _attr(doc, "deadline_date"),
        "published_date": _iso_date(_attr(doc, "published_at")),
        "url": _attr(doc, "url") or "",
    }


def _is_global_doc(doc: Any) -> bool:
    scope = _attr(doc, "scope")
    if scope == "global":
        return True
    reg = _attr(doc, "region") or ""
    lang = _attr(doc, "lang") or "ko"
    return reg.startswith("해외") or reg.startswith("국제기구") or lang != "ko"


def build_regional_comparison(
    documents: Iterable[Any],
    selected_regions: Optional[list[str]] = None,
    category: Optional[str] = None,
    keyword: Optional[str] = None,
) -> dict[str, Any]:
    """
    전국 16개 시도교육청 + 중앙(교육부) × 11대 실질 정책 영역 확산 히트맵과
    최대 4개 지역 나란히 비교(Side-by-Side) 데이터를 생성합니다.
    """
    docs = list(documents)
    kw_low = (keyword or "").strip().lower()

    domestic_docs = []
    for d in docs:
        if _is_global_doc(d):
            continue
        if category and category != "전체":
            doms = _doc_substantive_domains(d)
            if _attr(d, "category") != category and category not in doms:
                continue
        if kw_low:
            hay = " ".join(
                str(_attr(d, k) or "")
                for k in ("title", "translated_title", "content", "keywords", "attachment_text")
            ).lower()
            if kw_low not in hay:
                continue
        domestic_docs.append(d)

    # 히트맵 집계
    cell_counts: dict[str, dict[str, int]] = {
        reg: {dom: 0 for dom in SUBSTANTIVE_DOMAINS} for reg in DOMESTIC_REGIONS_ORDER
    }
    region_docs: dict[str, list[Any]] = defaultdict(list)

    for d in domestic_docs:
        reg = _attr(d, "region") or "전국/중앙"
        matched_reg = next((r for r in DOMESTIC_REGIONS_ORDER if r == reg or (r != "전국/중앙" and r in reg)), "전국/중앙")
        region_docs[matched_reg].append(d)
        dom = _attr(d, "category") or "초중등교육"
        if dom not in cell_counts[matched_reg]:
            dom = _doc_substantive_domains(d)[0]
        if dom in cell_counts[matched_reg]:
            cell_counts[matched_reg][dom] += 1

    max_cell = max(
        (cnt for row in cell_counts.values() for cnt in row.values()),
        default=1,
    ) or 1

    heatmap_rows = [
        {
            "region": reg,
            "total": len(region_docs[reg]),
            "cells": [
                {"domain": dom, "count": cell_counts[reg][dom]}
                for dom in SUBSTANTIVE_DOMAINS
            ],
        }
        for reg in DOMESTIC_REGIONS_ORDER
    ]

    # 비교 대상 지역 (최대 4곳)
    if selected_regions:
        compare_targets = [r for r in selected_regions if r in DOMESTIC_REGIONS_ORDER][:4]
    else:
        compare_targets = [
            reg
            for reg, rdocs in sorted(
                ((r, region_docs[r]) for r in DOMESTIC_REGIONS_ORDER if r != "전국/중앙"),
                key=lambda x: (-len(x[1]), x[0]),
            )[:4]
            if rdocs
        ]
        if not compare_targets:
            compare_targets = ["서울", "경기", "부산", "경북"]

    side_by_side = []
    for reg in compare_targets:
        rdocs = region_docs.get(reg, [])
        cat_c = Counter(_attr(d, "category") or "초중등교육" for d in rdocs)
        kw_c = Counter(kw for d in rdocs for kw in _doc_keywords(d))
        high_cnt = sum(1 for d in rdocs if _attr(d, "impact_level") == "HIGH")
        budgets = [b for b in (_attr(d, "budget_text") for d in rdocs) if b][:4]
        side_by_side.append({
            "region": reg,
            "total_count": len(rdocs),
            "high_impact_count": high_cnt,
            "top_categories": [{"name": k, "count": v} for k, v in cat_c.most_common(4)],
            "top_keywords": [{"keyword": k, "count": v} for k, v in kw_c.most_common(6)],
            "budgets": budgets,
            "latest_docs": [_doc_brief(d) for d in rdocs[:6]],
        })

    return {
        "total_domestic_docs": len(domestic_docs),
        "domains": SUBSTANTIVE_DOMAINS,
        "regions": DOMESTIC_REGIONS_ORDER,
        "max_cell": max_cell,
        "heatmap": heatmap_rows,
        "selected_regions": compare_targets,
        "side_by_side": side_by_side,
    }


def build_global_comparison(
    documents: Iterable[Any],
    domain: Optional[str] = None,
    keyword: Optional[str] = None,
) -> dict[str, Any]:
    """
    동일 실질 정책 영역에서 국내(교육부·시도·국책연구) vs 해외(11개국·OECD·UNESCO·arXiv)를
    좌우 대조 비교합니다.
    """
    docs = list(documents)
    kw_low = (keyword or "").strip().lower()

    domain_domestic: Counter[str] = Counter()
    domain_global: Counter[str] = Counter()

    for d in docs:
        is_glob = _is_global_doc(d)
        for dom in _doc_substantive_domains(d):
            if dom not in SUBSTANTIVE_DOMAINS:
                continue
            if is_glob:
                domain_global[dom] += 1
            else:
                domain_domestic[dom] += 1

    domain_overview = [
        {
            "domain": dom,
            "domestic_count": domain_domestic[dom],
            "global_count": domain_global[dom],
            "total": domain_domestic[dom] + domain_global[dom],
        }
        for dom in SUBSTANTIVE_DOMAINS
    ]
    domain_overview.sort(key=lambda x: (-(min(x["domestic_count"], x["global_count"]) > 0), -x["total"]))

    active_domain = domain if (domain and domain != "전체") else (
        domain_overview[0]["domain"] if domain_overview else "AI/디지털 교육"
    )

    dom_list = []
    glob_list = []
    for d in docs:
        if active_domain != "전체":
            if _attr(d, "category") != active_domain and active_domain not in _doc_substantive_domains(d):
                continue
        if kw_low:
            hay = " ".join(
                str(_attr(d, k) or "")
                for k in ("title", "translated_title", "content", "keywords")
            ).lower()
            if kw_low not in hay:
                continue
        if _is_global_doc(d):
            glob_list.append(d)
        else:
            dom_list.append(d)

    dom_kw = Counter(kw for d in dom_list for kw in _doc_keywords(d))
    glob_kw = Counter(kw for d in glob_list for kw in _doc_keywords(d))
    glob_countries = Counter(_attr(d, "region") or "해외" for d in glob_list)
    dom_sources = Counter(_attr(d, "source_name") or "국내" for d in dom_list)

    # 한·영 공통 개념 교집합 추출
    dom_kw_set = set(dom_kw.keys())
    shared_concepts = []
    for g_kw, g_cnt in glob_kw.most_common(20):
        mapped_ko = CROSS_LINGUAL_EQUIVALENTS.get(g_kw, g_kw)
        if mapped_ko in dom_kw_set:
            shared_concepts.append({
                "global_term": g_kw,
                "domestic_term": mapped_ko,
                "domestic_count": dom_kw[mapped_ko],
                "global_count": g_cnt,
            })

    return {
        "active_domain": active_domain,
        "domain_overview": domain_overview,
        "shared_concepts": shared_concepts[:8],
        "domestic": {
            "count": len(dom_list),
            "top_keywords": [{"keyword": k, "count": v} for k, v in dom_kw.most_common(8)],
            "top_sources": [{"source": k, "count": v} for k, v in dom_sources.most_common(6)],
            "highlights": [_doc_brief(d) for d in dom_list[:8]],
        },
        "global": {
            "count": len(glob_list),
            "top_keywords": [{"keyword": k, "count": v} for k, v in glob_kw.most_common(8)],
            "countries": [{"region": k, "count": v} for k, v in glob_countries.most_common(8)],
            "highlights": [_doc_brief(d) for d in glob_list[:8]],
        },
    }


def build_policy_lifecycle(
    documents: Iterable[Any],
    keyword: Optional[str] = None,
    category: Optional[str] = None,
) -> dict[str, Any]:
    """
    특정 정책 의제의 5단계 생애주기(해외·학술 → 국책연구 → 입법 → 교육부·시도 발표 → 교육언론)
    흐름을 타임라인 레인으로 구성합니다.
    """
    docs = list(documents)
    kw_low = (keyword or "").strip().lower()
    matched = []
    for d in docs:
        if category and category != "전체":
            if _attr(d, "category") != category and category not in _doc_substantive_domains(d):
                continue
        if kw_low:
            hay = " ".join(
                str(_attr(d, k) or "")
                for k in ("title", "translated_title", "content", "keywords", "attachment_text")
            ).lower()
            if kw_low not in hay:
                continue
        matched.append(d)

    buckets: dict[str, list[Any]] = defaultdict(list)
    for d in matched:
        dt = _attr(d, "doc_type") or "press"
        buckets[dt].append(d)

    lanes = []
    for lane in LIFECYCLE_LANES:
        ldocs = buckets.get(lane["id"], [])
        dates = sorted([_iso_date(_attr(d, "published_at")) for d in ldocs if _iso_date(_attr(d, "published_at"))])
        lanes.append({
            "id": lane["id"],
            "label": lane["label"],
            "step": lane["step"],
            "count": len(ldocs),
            "first_date": dates[0] if dates else "",
            "last_date": dates[-1] if dates else "",
            "docs": [_doc_brief(d) for d in ldocs[:6]],
        })

    return {
        "keyword": keyword or "",
        "category": category or "전체",
        "total_matched": len(matched),
        "lanes": lanes,
    }


def find_related_policies(
    target_doc: Any,
    corpus: Iterable[Any],
    top_k: int = 5,
) -> list[dict[str, Any]]:
    """
    순수 Python TF-IDF 코사인 유사도 + 한영 교차 개념 부스트로
    특정 문서와 가장 연관성이 높은 타 기관·시도·해외·연구 정책 Top K를 추천합니다.
    """
    target_id = _attr(target_doc, "id")
    docs = list(corpus)
    if not docs:
        return []

    def _tokens(doc: Any) -> Counter[str]:
        kws = _doc_keywords(doc)
        c: Counter[str] = Counter()
        for kw in kws:
            c[kw] += 2
            mapped = CROSS_LINGUAL_EQUIVALENTS.get(kw)
            if mapped:
                c[mapped] += 1
        for dom in _doc_substantive_domains(doc):
            c[f"__dom:{dom}"] += 1
        return c

    target_vec = _tokens(target_doc)
    if not target_vec:
        return []

    df: Counter[str] = Counter()
    doc_vecs: list[tuple[Any, Counter[str]]] = []
    for d in docs:
        if _attr(d, "id") == target_id:
            continue
        v = _tokens(d)
        if not v:
            continue
        doc_vecs.append((d, v))
        for tok in v:
            df[tok] += 1

    n_docs = max(1, len(doc_vecs))

    def _weighted_norm(vec: Counter[str]) -> tuple[dict[str, float], float]:
        w: dict[str, float] = {}
        sq = 0.0
        for tok, tf in vec.items():
            idf = math.log((n_docs + 1.0) / (df.get(tok, 0) + 1.0)) + 1.0
            val = tf * idf
            w[tok] = val
            sq += val * val
        return w, math.sqrt(sq) if sq > 0 else 1.0

    t_w, t_norm = _weighted_norm(target_vec)
    scored: list[tuple[float, Any, list[str]]] = []
    for d, v in doc_vecs:
        d_w, d_norm = _weighted_norm(v)
        dot = sum(t_w[tok] * d_w[tok] for tok in t_w if tok in d_w)
        if dot <= 0:
            continue
        cos = dot / (t_norm * d_norm)
        # 다른 출처/권역 문서를 약간 우대해 교차 비교 인사이트 강화
        diversity_bonus = 0.06 if _attr(d, "source_name") != _attr(target_doc, "source_name") else 0.0
        shared_terms = [
            tok for tok in t_w if tok in d_w and not tok.startswith("__dom:")
        ][:4]
        scored.append((cos + diversity_bonus, d, shared_terms))

    scored.sort(key=lambda x: (-x[0], -(_attr(x[1], "impact_score") or 50)))
    results = []
    for score, d, shared in scored[:top_k]:
        brief = _doc_brief(d)
        brief["similarity"] = round(min(1.0, score) * 100, 1)
        brief["shared_keywords"] = shared
        results.append(brief)
    return results
