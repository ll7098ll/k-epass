import os
import google.generativeai as genai

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
FALLBACK_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash-lite",
    "gemini-2.0-flash-lite",
    "gemini-1.5-flash"
]

def configure_gemini(api_key: str = None) -> bool:
    """Gemini API 키 설정 및 유효성 플래그 반환"""
    key = api_key or os.getenv("GEMINI_API_KEY", "")
    if key and key.strip():
        try:
            genai.configure(api_key=key.strip())
            return True
        except Exception as e:
            print(f"[AgentFactory] genai.configure error: {e}")
            return False
    return False

def get_generative_model(api_key: str = None, model_name: str = None):
    """
    지정된 API 키와 모델명으로 GenerativeModel 인스턴스를 반환합니다.
    API 키가 없으면 None을 반환합니다.
    """
    key = api_key or os.getenv("GEMINI_API_KEY", "")
    if not key or not key.strip():
        return None, None

    if not configure_gemini(key):
        return None, None

    primary_model = model_name or DEFAULT_GEMINI_MODEL
    
    # 모델명 시도 리스트 구성 (우선 요청된 모델 -> fallback 모델들)
    models_to_try = [primary_model] + [m for m in FALLBACK_MODELS if m != primary_model]
    
    for candidate in models_to_try:
        try:
            model = genai.GenerativeModel(candidate)
            return model, candidate
        except Exception as e:
            print(f"[AgentFactory] Model {candidate} init failed: {e}")
            continue

    return None, None

def test_api_key(api_key: str, model_name: str = DEFAULT_GEMINI_MODEL) -> dict:
    """
    사용자가 입력한 API 키의 유효성을 핑(Ping) 테스트하고 지연 시간(latency)을 측정합니다.
    """
    import time
    if not api_key or not api_key.strip():
        return {"valid": False, "message": "API 키가 입력되지 않았습니다.", "model": model_name, "latency_ms": None}

    key = api_key.strip()
    try:
        genai.configure(api_key=key)
        
        target_model = model_name or DEFAULT_GEMINI_MODEL
        candidates = [target_model] + [m for m in FALLBACK_MODELS if m != target_model]
        
        last_err = ""
        for m in candidates:
            try:
                m_start = time.time()
                model = genai.GenerativeModel(m)
                res = model.generate_content("ping")
                if res and res.text:
                    latency = int((time.time() - m_start) * 1000)
                    return {
                        "valid": True,
                        "message": f"엔진 연결 정상 (응답 지연: {latency}ms)",
                        "model": m,
                        "active_model": m,
                        "latency_ms": latency
                    }
            except Exception as candidate_err:
                last_err = str(candidate_err)
                print(f"[test_api_key] Candidate {m} failed: {last_err}")
                continue
                
        return {"valid": False, "message": f"인증 또는 모델 호출 실패: {last_err}", "model": target_model, "latency_ms": None}
    except Exception as e:
        return {"valid": False, "message": f"연결 테스트 실패: {str(e)}", "model": model_name, "latency_ms": None}
