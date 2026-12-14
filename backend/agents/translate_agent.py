SOURCE_NONE = "none"


class TranslationAgent:
    """해외 문서의 국가/기관 키워드 태깅 전용 유틸리티 (생성형 AI 번역 미사용)"""

    def translate_and_extract(self, title: str, content: str = "") -> dict:
        """
        해외 기사 원문을 그대로 유지하면서 국가/기관 키워드 태그만 규칙 기반으로 추출합니다.
        """
        t = (title or "").lower()
        country_tag = None
        for keys, tag in [
            (("uk", "dfe", "britain"), "영국"),
            (("u.s.", "america", "united states"), "미국"),
            (("australia", "australian"), "호주"),
            (("singapore",), "싱가포르"),
            (("japan", "mext"), "일본"),
            (("canada", "canadian"), "캐나다"),
            (("finland", "finnish"), "핀란드"),
            (("unesco",), "유네스코"),
            (("oecd", "pisa"), "OECD"),
            (("germany", "german"), "독일"),
            (("estonia",), "에스토니아"),
        ]:
            if any(k in t for k in keys):
                country_tag = tag
                break

        keywords = [k for k in [country_tag, "글로벌 교육동향"] if k]
        return {
            "translated_title": None,
            "translated_content": None,
            "keywords": keywords,
            "translation_source": SOURCE_NONE,
        }
