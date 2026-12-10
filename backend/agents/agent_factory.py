import os
import time
from typing import Optional
from google import genai
from google.genai import types

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
FALLBACK_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash-lite",
    "gemini-2.0-flash-lite",
    "gemini-2.5-flash",
    "gemini-1.5-flash",
]


def resolve_api_key(api_key: Optional[str] = None) -> str:
    """요청 헤더 키 또는 서버 환경변수 키를 반환 (앞뒤 공백 제거)"""
    key = api_key if (api_key and api_key.strip()) else os.getenv("GEMINI_API_KEY", "")
    return key.strip() if key else ""


def create_client(api_key: Optional[str] = None) -> Optional[genai.Client]:
    """
    요청 단위로 독립된 Gemini Client를 생성합니다.
    전역 상태(genai.configure)를 사용하지 않으므로 동시 요청 간 API 키가 섞이지 않습니다.
    """
    key = resolve_api_key(api_key)
    if not key:
        return None
    try:
        return genai.Client(api_key=key)
    except Exception as e:
        print(f"[AgentFactory] Client init error: {e}")
        return None


def get_candidate_models(model_name: Optional[str] = None) -> list[str]:
    primary = (model_name or DEFAULT_GEMINI_MODEL).strip() or DEFAULT_GEMINI_MODEL
    return [primary] + [m for m in FALLBACK_MODELS if m != primary]


def generate_content_with_fallback(
    prompt: str,
    api_key: Optional[str] = None,
    model_name: Optional[str] = None,
    response_mime_type: Optional[str] = None,
) -> tuple[Optional[str], Optional[str]]:
    """
    요청별 독립 Client로 지정 모델부터 순차적으로 생성을 시도하고,
    실패 시 다음 폴백 모델로 자동 전환합니다.
    성공 시 (응답 텍스트, 실제 사용 모델명), 실패/키 없음 시 (None, None) 반환.
    """
    client = create_client(api_key)
    if client is None:
        return None, None

    config = (
        types.GenerateContentConfig(response_mime_type=response_mime_type)
        if response_mime_type
        else None
    )

    for candidate in get_candidate_models(model_name):
        try:
            kwargs = {"model": candidate, "contents": prompt}
            if config is not None:
                kwargs["config"] = config
            res = client.models.generate_content(**kwargs)
            if res and res.text:
                return res.text, candidate
        except Exception as e:
            print(f"[AgentFactory] Model {candidate} generate_content failed: {e}")
            continue

    return None, None


def test_api_key(api_key: str, model_name: str = DEFAULT_GEMINI_MODEL) -> dict:
    """
    사용자가 입력한 API 키의 유효성을 핑(Ping) 테스트하고 지연 시간(latency)을 측정합니다.
    """
    if not api_key or not api_key.strip():
        return {"valid": False, "message": "API 키가 입력되지 않았습니다.", "model": model_name, "latency_ms": None}

    key = api_key.strip()
    target_model = model_name or DEFAULT_GEMINI_MODEL
    try:
        client = genai.Client(api_key=key)
        last_err = ""
        for m in get_candidate_models(target_model):
            try:
                m_start = time.time()
                res = client.models.generate_content(model=m, contents="ping")
                if res and res.text:
                    latency = int((time.time() - m_start) * 1000)
                    return {
                        "valid": True,
                        "message": f"엔진 연결 정상 (응답 지연: {latency}ms)",
                        "model": m,
                        "active_model": m,
                        "latency_ms": latency,
                    }
            except Exception as candidate_err:
                last_err = str(candidate_err)
                print(f"[test_api_key] Candidate {m} failed: {last_err}")
                continue

        return {
            "valid": False,
            "message": f"인증 또는 모델 호출 실패: {last_err}",
            "model": target_model,
            "latency_ms": None,
        }
    except Exception as e:
        return {
            "valid": False,
            "message": f"연결 테스트 실패: {str(e)}",
            "model": target_model,
            "latency_ms": None,
        }
