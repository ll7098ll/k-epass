"""
K-EPASS v3.0 선택형(Opt-in) 로컬 AI 어댑터 (Ollama / LM Studio OpenAI-compat / Zero-AI 순수 사실 폴백).

핵심 원칙:
- 기본값 provider="none", enabled=False -> 외부/로컬 LLM 호출 0건 (Zero API Key 완벽 유지).
- 활성화 시에도 모든 AI 생성 결과는 analysis_source="local_llm"으로 명시 구분하며,
  zero_ai_strict_mode=True 토글 시 즉시 100% 원문 발췌·통계 모드로 동작.
- RAG 답변은 반드시 컨텍스트 문서 ID([#123]) 인용을 강제하고 근거가 없으면 "확인 불가"를 반환.
"""

from __future__ import annotations

import json
import re
from typing import Any, Optional

import requests


def _normalize_base_url(url: str) -> str:
    return (url or "").strip().rstrip("/")


def test_ai_connection(provider: str, base_url: str, api_key: Optional[str] = None) -> dict[str, Any]:
    """로컬 Ollama 또는 OpenAI 호환 서버(LM Studio 등) 연결 및 설치 모델 목록을 점검합니다."""
    prov = (provider or "none").lower().strip()
    if prov == "none":
        return {"connected": False, "provider": "none", "models": [], "message": "Zero API Key 순수 사실 모드가 활성화되어 있습니다."}

    base = _normalize_base_url(base_url)
    if not base.startswith(("http://", "https://")):
        return {"connected": False, "provider": prov, "models": [], "message": "올바른 HTTP(S) 서버 주소를 입력해 주세요."}

    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key.strip()}"

    try:
        if prov == "ollama":
            r = requests.get(f"{base}/api/tags", timeout=5)
            if r.status_code != 200:
                return {"connected": False, "provider": prov, "models": [], "message": f"Ollama 응답 오류 (HTTP {r.status_code})"}
            data = r.json()
            models = [m.get("name") for m in data.get("models", []) if m.get("name")]
            return {
                "connected": True,
                "provider": prov,
                "models": models,
                "message": f"Ollama 연결 정상 ({len(models)}개 로컬 모델 감지)",
            }
        # openai_compat (LM Studio, vLLM, LocalAI 등)
        endpoint = f"{base}/models" if base.endswith("/v1") else f"{base}/v1/models"
        r = requests.get(endpoint, headers=headers, timeout=5)
        if r.status_code != 200:
            return {"connected": False, "provider": prov, "models": [], "message": f"서버 응답 오류 (HTTP {r.status_code})"}
        data = r.json()
        models = [m.get("id") for m in data.get("data", []) if m.get("id")]
        return {
            "connected": True,
            "provider": prov,
            "models": models,
            "message": f"OpenAI 호환 서버 연결 정상 ({len(models)}개 모델)",
        }
    except Exception as exc:
        return {"connected": False, "provider": prov, "models": [], "message": f"연결 실패: {exc}"}


def _chat_complete(
    provider: str,
    base_url: str,
    model_name: str,
    system_prompt: str,
    user_prompt: str,
    api_key: Optional[str] = None,
    timeout: int = 35,
) -> str:
    prov = (provider or "none").lower().strip()
    base = _normalize_base_url(base_url)
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key.strip()}"

    if prov == "ollama":
        r = requests.post(
            f"{base}/api/chat",
            json={
                "model": model_name,
                "stream": False,
                "options": {"temperature": 0.15},
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            },
            timeout=timeout,
        )
        r.raise_for_status()
        data = r.json()
        return (data.get("message", {}).get("content") or "").strip()

    if prov == "openai_compat":
        endpoint = f"{base}/chat/completions" if base.endswith("/v1") else f"{base}/v1/chat/completions"
        r = requests.post(
            endpoint,
            headers=headers,
            json={
                "model": model_name,
                "temperature": 0.15,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
            },
            timeout=timeout,
        )
        r.raise_for_status()
        data = r.json()
        choices = data.get("choices") or []
        if choices:
            return (choices[0].get("message", {}).get("content") or "").strip()
        return ""

    raise RuntimeError("AI 프로바이더가 비활성화되어 있습니다.")


def translate_policy_with_local_ai(doc: Any, cfg: Any) -> dict[str, Any]:
    """해외 정책 문서를 로컬 AI로 사실 충실하게 한국어 번역합니다."""
    if not cfg or not getattr(cfg, "enabled", False) or getattr(cfg, "zero_ai_strict_mode", False) or getattr(cfg, "provider", "none") == "none":
        raise ValueError("로컬 AI가 비활성화 상태이거나 순수 사실 모드가 켜져 있습니다.")

    title = getattr(doc, "title", "") or ""
    body = (getattr(doc, "content", "") or "")[:2000]
    sys_prompt = (
        "당신은 대한민국 교육정책 전문 번역가입니다. 원문에 없는 사실·수치·일정을 절대 추가하지 말고 "
        "정확한 JSON 형식으로만 응답하세요: {\"translated_title\": \"...\", \"translated_content\": \"...\"}"
    )
    user_prompt = f"원문 제목:\n{title}\n\n원문 본문:\n{body}"
    raw = _chat_complete(
        cfg.provider, cfg.base_url, cfg.model_name, sys_prompt, user_prompt, api_key=getattr(cfg, "api_key", None)
    )
    m = re.search(r"\{[\s\S]*\}", raw)
    if m:
        parsed = json.loads(m.group(0))
        t_title = str(parsed.get("translated_title") or "").strip()
        t_body = str(parsed.get("translated_content") or "").strip()
        if t_title:
            return {"translated_title": t_title, "translated_content": t_body or raw, "source": "local_llm"}
    lines = [ln.strip() for ln in raw.splitlines() if ln.strip()]
    return {
        "translated_title": lines[0][:300] if lines else title,
        "translated_content": "\n".join(lines[1:]) if len(lines) > 1 else raw,
        "source": "local_llm",
    }


def summarize_4pulse_with_local_ai(doc: Any, cfg: Any) -> dict[str, Any]:
    """원문과 첨부 본문만 근거로 4요소 정책 펄스 요약(배경/지원/일정·예산/시사점)을 생성합니다."""
    if not cfg or not getattr(cfg, "enabled", False) or getattr(cfg, "zero_ai_strict_mode", False) or getattr(cfg, "provider", "none") == "none":
        raise ValueError("로컬 AI가 비활성화 상태이거나 순수 사실 모드가 켜져 있습니다.")

    title = getattr(doc, "translated_title", None) or getattr(doc, "title", "") or ""
    body = "\n\n".join(
        p for p in ((getattr(doc, "content", "") or "")[:1800], (getattr(doc, "attachment_text", "") or "")[:1800]) if p
    )
    sys_prompt = (
        "당신은 교육부·시도교육청 정책분석관입니다. 아래 원문에 명시된 사실만 근거로 4줄 개조식 요약을 작성하세요. "
        "원문에 없는 수치·일정은 절대 지어내지 말고 '원문 미기재'라고 표기하세요.\n"
        "형식:\n1. [추진 배경] ...\n2. [주요 지원] ...\n3. [일정·예산] ...\n4. [현장 시사점] ..."
    )
    user_prompt = f"제목: {title}\n출처: {getattr(doc, 'source_name', '')}\n\n본문:\n{body}"
    raw = _chat_complete(
        cfg.provider, cfg.base_url, cfg.model_name, sys_prompt, user_prompt, api_key=getattr(cfg, "api_key", None)
    )
    return {"summary_4pulse": raw, "source": "local_llm"}


def answer_policy_rag(question: str, context_docs: list[Any], cfg: Any) -> dict[str, Any]:
    """
    검색된 근거 문서(context_docs)만 바탕으로 문서 ID([#ID]) 인용 포함 답변을 생성합니다.
    로컬 AI가 꺼져 있거나 순수 사실 모드일 경우, 100% 원문 발췌 기반의 결정론적 근거 브리핑을 반환합니다.
    """
    citations = [
        {
            "id": getattr(d, "id", 0),
            "title": getattr(d, "translated_title", None) or getattr(d, "title", ""),
            "source_name": getattr(d, "source_name", ""),
            "region": getattr(d, "region", ""),
            "published_date": getattr(d, "published_at").strftime("%Y-%m-%d") if hasattr(getattr(d, "published_at", None), "strftime") else "",
            "url": getattr(d, "url", ""),
        }
        for d in context_docs
    ]

    if not context_docs:
        return {
            "question": question,
            "answer": "현재 로컬 데이터베이스에서 질문과 직접 일치하는 정책 문서를 찾지 못했습니다. 검색 키워드를 넓히거나 최신 자료를 수집한 뒤 다시 질문해 주세요.",
            "citations": [],
            "mode": "factual_extract",
            "provider": "none",
        }

    ai_active = (
        cfg is not None
        and getattr(cfg, "enabled", False)
        and not getattr(cfg, "zero_ai_strict_mode", False)
        and getattr(cfg, "provider", "none") != "none"
    )

    if ai_active:
        ctx_blocks = []
        for d in context_docs[:6]:
            did = getattr(d, "id", 0)
            t = getattr(d, "translated_title", None) or getattr(d, "title", "")
            src = getattr(d, "source_name", "")
            reg = getattr(d, "region", "")
            body = ((getattr(d, "content", "") or "") + "\n" + (getattr(d, "attachment_text", "") or ""))[:900].strip()
            ctx_blocks.append(f"[#{did}] ({src} · {reg}) {t}\n{body}")

        sys_prompt = (
            "당신은 K-EPASS 교육정책 분석 어시스턴트입니다. 반드시 아래 제공된 근거 문서만 사용하여 한국어로 답변하세요. "
            "모든 핵심 문장 끝에 근거 문서 ID를 `[#123]` 형식으로 인용하고, 제공 문서에 없는 내용은 절대 추측하지 말고 '제공된 자료에서 확인 불가'라고 명시하세요."
        )
        user_prompt = f"질문: {question}\n\n근거 문서:\n" + "\n\n---\n\n".join(ctx_blocks)
        try:
            llm_answer = _chat_complete(
                cfg.provider, cfg.base_url, cfg.model_name, sys_prompt, user_prompt, api_key=getattr(cfg, "api_key", None)
            )
            if llm_answer:
                return {
                    "question": question,
                    "answer": llm_answer,
                    "citations": citations,
                    "mode": "local_llm",
                    "provider": f"{cfg.provider}:{cfg.model_name}",
                }
        except Exception as exc:
            # 로컬 AI 장애 시 순수 사실 추출 브리핑으로 무중단 폴백
            fallback_note = f"*(로컬 AI 응답 오류로 순수 사실 원문 브리핑으로 자동 전환됨: {exc})*\n\n"
    else:
        fallback_note = ""

    # Zero-AI 100% 사실 기반 추출 브리핑
    lines = [
        f"{fallback_note}**'{question}' 관련 로컬 DB 근거 문서 {len(context_docs)}건 요약 (순수 사실 추출 모드)**\n"
    ]
    for d in context_docs[:6]:
        did = getattr(d, "id", 0)
        t = getattr(d, "translated_title", None) or getattr(d, "title", "")
        src = getattr(d, "source_name", "")
        reg = getattr(d, "region", "")
        summary = (getattr(d, "summary_3lines", None) or "").splitlines()
        excerpt = summary[0] if summary else (getattr(d, "content", "") or "")[:140].replace("\n", " ")
        budget = getattr(d, "budget_text", None)
        extra = f" · 예산 {budget}" if budget else ""
        lines.append(f"- **[#{did}] [{src} · {reg}] {t}**{extra}\n  {excerpt}")

    return {
        "question": question,
        "answer": "\n".join(lines),
        "citations": citations,
        "mode": "factual_extract",
        "provider": "none",
    }


def synthesize_report_insights_with_local_ai(
    theme: str,
    context_docs: list[Any],
    landscape: dict[str, Any],
    cfg: Any,
) -> str:
    """
    선택형(Opt-in) 로컬 AI로 보고서 말미의 정책 시사점·현장 대응 검토 초안을 생성합니다.
    - cfg가 비활성화 상태이거나 zero_ai_strict_mode=True이면 호출하지 않고 빈 문자열을 반환합니다.
    - 근거 문서 ID([#123]) 인용을 강제하며, 장애 시 보고서 생성이 중단되지 않도록 빈 문자열로 안전 폴백합니다.
    """
    ai_active = (
        cfg is not None
        and getattr(cfg, "enabled", False)
        and not getattr(cfg, "zero_ai_strict_mode", False)
        and getattr(cfg, "provider", "none") != "none"
    )
    if not ai_active or not context_docs:
        return ""

    ctx_blocks: list[str] = []
    for d in context_docs[:8]:
        did = getattr(d, "id", None) if not isinstance(d, dict) else d.get("id")
        title = (
            (getattr(d, "translated_title", None) or getattr(d, "title", ""))
            if not isinstance(d, dict)
            else (d.get("translated_title") or d.get("title") or "")
        )
        src = getattr(d, "source_name", "") if not isinstance(d, dict) else d.get("source_name", "")
        reg = getattr(d, "region", "") if not isinstance(d, dict) else d.get("region", "")
        budget = getattr(d, "budget_text", None) if not isinstance(d, dict) else d.get("budget_text")
        deadline = getattr(d, "deadline_date", None) if not isinstance(d, dict) else d.get("deadline_date")
        summary = getattr(d, "summary_3lines", None) if not isinstance(d, dict) else d.get("summary_3lines")
        body = getattr(d, "content", "") if not isinstance(d, dict) else d.get("content", "")
        att = getattr(d, "attachment_text", "") if not isinstance(d, dict) else d.get("attachment_text", "")
        excerpt = (summary or body or att or "")[:550].strip()
        meta_bits = []
        if budget:
            meta_bits.append(f"예산:{budget}")
        if deadline:
            meta_bits.append(f"기한:{deadline}")
        meta_str = f" ({', '.join(meta_bits)})" if meta_bits else ""
        tag = f"[#{did}] " if did else ""
        ctx_blocks.append(f"{tag}[{src} · {reg}] {title}{meta_str}\n{excerpt}")

    top_kws = [
        f"{n.get('label')}({n.get('count')}건)"
        for n in (landscape.get("network", {}).get("nodes", [])[:10])
    ]
    burst_kws = [
        f"{b.get('keyword')}(최근7일 {b.get('recent_7d')}건)"
        for b in (landscape.get("burst_keywords", [])[:5])
    ]

    sys_prompt = (
        "당신은 대한민국 교육부·시도교육청 교육정책 분석관입니다. "
        "아래 제공된 근거 문서와 정책 키워드 집계만 바탕으로 한국어 보고서 보강 초안을 작성하세요.\n"
        "규칙:\n"
        "1. 원문에 없는 수치·예산·시행일을 절대 추측하거나 지어내지 마세요.\n"
        "2. 모든 핵심 사실 문장 끝에 반드시 `[#문서ID]` 형식으로 출처를 인용하세요.\n"
        "3. 다음 3개 소제목 형식으로 간결한 개조식(- )을 작성하세요:\n"
        "### 1. 핵심 정책 시사점\n"
        "### 2. 시도교육청·학교 현장 검토 과제\n"
        "### 3. 향후 주시할 일정 및 리스크"
    )
    user_prompt = (
        f"보고서 주제: {theme}\n"
        f"상위 정책 키워드: {', '.join(top_kws) or '없음'}\n"
        f"급상승 의제: {', '.join(burst_kws) or '없음'}\n\n"
        f"주요 근거 문서:\n" + "\n\n---\n\n".join(ctx_blocks)
    )
    try:
        return _chat_complete(
            cfg.provider,
            cfg.base_url,
            cfg.model_name,
            sys_prompt,
            user_prompt,
            api_key=getattr(cfg, "api_key", None),
            timeout=45,
        )
    except Exception:
        return ""

