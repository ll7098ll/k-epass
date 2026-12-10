import os
import google.generativeai as genai

class FilterAgent:
    def __init__(self):
        api_key = os.getenv("GEMINI_API_KEY", "")
        if api_key:
            genai.configure(api_key=api_key)
            self.model = genai.GenerativeModel('gemini-1.5-flash')
            self.has_api_key = True
        else:
            self.has_api_key = False
            print("[FilterAgent] WARNING: GEMINI_API_KEY not found in environment. Running in Rule-based fallback mode.")

    def is_policy_relevant(self, title: str, content: str) -> bool:
        """
        주어진 글이 실질적인 교육정책, 제도, 예산, 교육과정 연구 및 동향 분석 가치가 있는 정보인지 판별합니다.
        가벼운 미담, 단순 경시대회 수상 소식, 상업 교육 광고 등은 배제합니다.
        """
        if not self.has_api_key:
            return self._rule_based_filter(title, content)

        prompt = f"""
You are an expert Educational Policy Filtering Agent.
Analyze the following article/press release and determine if it contains substantive educational policy, institutional reform, budget planning, curricular guidelines, educational research, or macro educational trends.

Criteria for 'YES' (True):
- Legislative proposals or changes related to education
- Implementation or result analysis of government/office policies (e.g., Neulbom school, AI digital textbooks)
- Major system adjustments (e.g., college entrance revisions, grading reform)
- Official budget support or infrastructure announcements
- Substantive global policy updates

Criteria for 'NO' (False):
- Purely commercial advertisements or private institute promotions
- Minor school events (e.g., "School A held a sports day")
- Award ceremonies or contest result reports without policy context
- Simple human interest stories or routine daily announcements

Title: {title}
Content: {content}

Return only 'YES' or 'NO'. Do not explain your reasoning.
"""
        try:
            response = self.model.generate_content(prompt)
            result = response.text.strip().upper()
            return "YES" in result
        except Exception as e:
            print(f"[FilterAgent] API call failed: {str(e)}. Falling back to rule-based filtering.")
            return self._rule_based_filter(title, content)

    def _rule_based_filter(self, title: str, content: str) -> bool:
        # 룰 기반 필터링 (데모용)
        # 광고, 단순 이벤트성 키워드 차단 및 정책 핵심 키워드 매칭
        title_lower = title.lower()
        content_lower = content.lower()
        
        # 차단 키워드 리스트
        block_words = ["할인", "이벤트", "경시대회 수상", "스포츠데이", "일일 찻집", "바자회"]
        for word in block_words:
            if word in title_lower or word in content_lower:
                return False
                
        # 통과 키워드 리스트
        allow_words = ["정책", "제도", "지원", "가이드라인", "발표", "분석", "개편", "늘봄", "ai", "디지털", "교육부", "교육청", "oecd", "pisa", "cybersecurity", "privacy", "literacy"]
        for word in allow_words:
            if word in title_lower or word in content_lower:
                return True
                
        return True # 기본값은 일단 허용
ClassFilterAgent = FilterAgent
