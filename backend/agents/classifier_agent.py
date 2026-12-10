import os
import json
import re
from agents.agent_factory import get_generative_model, DEFAULT_GEMINI_MODEL

CATEGORIES = ["초중등교육", "고등교육", "AI/디지털 교육", "교육 복지/늘봄", "교권/안전", "글로벌 교육동향"]
SCHOOL_LEVELS = ["유아/보육", "초등", "중고등", "대학/고등교육", "평생/직업", "전체"]
IMPACT_LEVELS = ["HIGH", "MEDIUM", "LOW"]

class ClassifierAgent:
    def __init__(self, api_key: str = None, model_name: str = DEFAULT_GEMINI_MODEL):
        self.api_key = api_key
        self.model_name = model_name

    def analyze_policy(self, title: str, content: str, source_name: str = "", api_key: str = None, model_name: str = None) -> dict:
        """
        정책 문서의 제목과 내용을 기반으로:
        1. 카테고리 (6개 대분류)
        2. 학교급 (유아, 초등, 중고등, 대학, 평생, 전체)
        3. 4대 정책 펄스 구조화 요약 (Why 추진배경 / What&Who 핵심지원 및 대상 / When 로드맵 / Impact 파급효과)
        4. 정책 영향도 지수 (HIGH / MEDIUM / LOW)
        5. 핵심 수혜 타깃 태그 (예: "초등교원, 학부모")
        6. 키워드 태그
        를 심층 분석하여 반환합니다.
        """
        active_key = api_key or self.api_key
        active_model_name = model_name or self.model_name

        model, resolved_model = get_generative_model(active_key, active_model_name)

        if not model:
            return self._rule_based_analyze(title, content, source_name)

        prompt = f"""
You are an expert Chief Educational Policy Analyst at a major governmental education institute.
Conduct an in-depth, structured intelligence analysis of the following educational policy press release or official announcement:

Source: {source_name}
Title: {title}
Content: {content}

Strictly output your analysis in JSON format matching this schema:
{{
  "category": "one of: {', '.join(CATEGORIES)}",
  "school_level": "one of: {', '.join(SCHOOL_LEVELS)}",
  "impact_level": "one of: HIGH, MEDIUM, LOW",
  "target_audience": "comma-separated list of 2-4 key stakeholders impacted (e.g. 초등교원, 학부모, 시도교육청, 대학생)",
  "why": "1-2 clear sentences explaining the policy background and necessity (왜 이 정책이 지금 추진되는가)",
  "what_who": "1-2 clear sentences detailing core measures, funding/budget scale if any, and target recipients (핵심 지원 내용 및 대상)",
  "when_how": "1 clear sentence specifying the implementation timeline, phase, or roadmap (단계별 시행 시기 및 일정)",
  "impact": "1 clear sentence analyzing the field impact and expected outcome (학교 현장 체감 변화 및 기대효과)",
  "keywords": "4 to 6 representative policy keywords separated by comma"
}}

Ensure high professional, objective, policy-brief tone in Korean.
"""
        try:
            response = model.generate_content(
                prompt,
                generation_config={"response_mime_type": "application/json"}
            )
            data = json.loads(response.text)

            # 카테고리 및 학교급 유효성 보정
            if data.get("category") not in CATEGORIES:
                data["category"] = self._rule_based_category(title, source_name)
            if data.get("school_level") not in SCHOOL_LEVELS:
                data["school_level"] = self._rule_based_school_level(title, content)
            if data.get("impact_level") not in IMPACT_LEVELS:
                data["impact_level"] = self._evaluate_impact_level(title, content)

            # 4대 정책 펄스를 통합 텍스트로 직렬화 (기존 DB summary_3lines 및 UI와 호환)
            why = data.get("why", "").strip()
            what_who = data.get("what_who", "").strip()
            when_how = data.get("when_how", "").strip()
            impact = data.get("impact", "").strip()

            summary_text = (
                f"1. [추진 배경] {why}\n"
                f"2. [주요 내용 및 지원] {what_who}\n"
                f"3. [시행 일정] {when_how}\n"
                f"4. [기대 효과] {impact}"
            )

            return {
                "category": data.get("category"),
                "school_level": data.get("school_level"),
                "impact_level": data.get("impact_level", "MEDIUM"),
                "target_audience": data.get("target_audience", "학교, 교원, 학생"),
                "summary_3lines": summary_text,
                "why": why,
                "what_who": what_who,
                "when_how": when_how,
                "impact": impact,
                "keywords": data.get("keywords") or self._extract_rule_keywords(title, data.get("category"))
            }
        except Exception as e:
            print(f"[ClassifierAgent] LLM analysis error with model {resolved_model}: {e}. Falling back to Smart Rule.")
            return self._rule_based_analyze(title, content, source_name)

    def classify(self, title: str, content: str) -> str:
        res = self.analyze_policy(title, content)
        return res.get("category", "초중등교육")

    def _rule_based_analyze(self, title: str, content: str, source_name: str = "") -> dict:
        category = self._rule_based_category(title, source_name)
        school_level = self._rule_based_school_level(title, content)
        impact_level = self._evaluate_impact_level(title, content)
        target_audience = self._extract_target_audience(title, school_level)
        
        # 스마트 룰 기반 4대 구조화 요약 생성
        why = f"최근 교육 환경 변화와 현장 요구에 부응하여 {source_name or '교육당국'}의 체계적 대응 체계 마련 필요성 대두."
        what_who = f"{title}을(를) 중점 과제로 선정하여 맞춤형 프로그램 및 행정·재정적 지원을 제공함."
        when_how = "2026학년도 학사 일정에 맞추어 시범 운영 및 단계적 현장 안착을 추진함."
        impact = "학생·학부모의 교육 만족도 증진 및 공교육 신뢰도 제고에 기여할 것으로 기대됨."

        sentences = [s.strip() for s in re.split(r'[\.\?\!\n]', content) if len(s.strip()) > 15]
        if len(sentences) >= 1:
            what_who = f"{sentences[0]}."
        if len(sentences) >= 2:
            when_how = f"{sentences[1]}."

        summary_text = (
            f"1. [추진 배경] {why}\n"
            f"2. [핵심 지원] {what_who}\n"
            f"3. [시행 일정] {when_how}\n"
            f"4. [파급 효과] {impact}"
        )

        keywords = self._extract_rule_keywords(title, category)

        return {
            "category": category,
            "school_level": school_level,
            "impact_level": impact_level,
            "target_audience": target_audience,
            "summary_3lines": summary_text,
            "why": why,
            "what_who": what_who,
            "when_how": when_how,
            "impact": impact,
            "keywords": keywords
        }

    def _evaluate_impact_level(self, title: str, content: str) -> str:
        text = (title + " " + content).lower()
        high_indicators = ["전면", "전국", "대입 개편", "늘봄 전면", "디지털교과서", "법률 개정", "종합 방안", "예산 1조", "수능", "내신 5등급"]
        if any(h in text for h in high_indicators):
            return "HIGH"
        low_indicators = ["우수 사례", "캠페인", "전시", "공모전", "체험", "홍보", "소식"]
        if any(l in text for l in low_indicators):
            return "LOW"
        return "MEDIUM"

    def _extract_target_audience(self, title: str, school_level: str) -> str:
        t = title.lower()
        audiences = []
        if "교원" in t or "교사" in t or "선생" in t or "교권" in t:
            audiences.append("초·중등 교원")
        if "학부모" in t or "돌봄" in t or "늘봄" in t or "양육" in t:
            audiences.append("학부모")
        if "학생" in t or "청소년" in t:
            audiences.append("학생")
        if "교육청" in t or "지자체" in t or "지원청" in t:
            audiences.append("시도교육청")
            
        if not audiences:
            if school_level == "초등":
                audiences = ["초등학생", "학부모", "초등교원"]
            elif school_level == "중고등":
                audiences = ["중고교생", "학부모", "진로교사"]
            elif school_level == "대학/고등교육":
                audiences = ["대학생", "대학 관계자", "산학연"]
            elif school_level == "유아/보육":
                audiences = ["영유아 학부모", "어린이집·유치원"]
            else:
                audiences = ["학생", "교원", "시도교육청"]

        return ", ".join(audiences[:3])

    def _rule_based_category(self, title: str, source_name: str = "") -> str:
        t = title.lower()
        if any(w in t for w in ["ai", "인공지능", "디지털", "소프트웨어", "메타버스", "코딩", "에듀테크"]):
            return "AI/디지털 교육"
        elif any(w in t for w in ["교권", "법률지원", "보호", "안전", "폭력", "학폭", "소방", "어울림"]):
            return "교권/안전"
        elif any(w in t for w in ["늘봄", "돌봄", "복지", "취약", "방과후", "급여", "보육", "영유아"]):
            return "교육 복지/늘봄"
        elif any(w in t for w in ["대학", "고등교육", "글로컬", "대입", "수능", "원서접수", "학점제", "rise"]):
            if "대학" in t or "글로컬" in t:
                return "고등교육"
            return "초중등교육"
        elif any(w in t for w in ["uk", "us", "oecd", "pisa", "global", "미국", "영국", "해외"]):
            return "글로벌 교육동향"
        elif "oecd" in source_name.lower() or "uk" in source_name.lower() or "us" in source_name.lower():
            return "글로벌 교육동향"
        return "초중등교육"

    def _rule_based_school_level(self, title: str, content: str) -> str:
        t = title.lower()
        if any(w in t for w in ["대학", "캠퍼스", "글로컬", "산학연", "전문대", "대교협", "학사", "석사", "박사"]):
            return "대학/고등교육"
        elif any(w in t for w in ["대입", "수능", "고교", "고등", "중학", "내신", "학점제", "원서접수"]):
            return "중고등"
        elif any(w in t for w in ["늘봄", "초등", "초1", "초2", "초등학생"]):
            return "초등"
        elif any(w in t for w in ["영유아", "유치원", "어린이집", "유보통합", "보육"]):
            return "유아/보육"
        elif any(w in t for w in ["직업", "평생", "취업", "자격증", "직업계고", "마이스터"]):
            return "평생/직업"
        elif any(w in t for w in ["학교폭력", "학폭", "어울림", "선도학교", "학생맞춤", "폐교"]):
            return "초등"
        return "전체"

    def _extract_rule_keywords(self, title: str, category: str) -> str:
        words = re.findall(r'[가-힣a-zA-Z0-9]{2,}', title)
        stop_words = {"관련", "위한", "개최", "실시", "운영", "발표", "추진", "기사", "보도자료", "뉴스"}
        filtered = [w for w in words if w not in stop_words][:4]
        if category not in filtered:
            filtered.append(category)
        return ", ".join(filtered[:5])
