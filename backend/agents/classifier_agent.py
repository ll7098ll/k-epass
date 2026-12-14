import re
from agents.keyword_engine import clean_policy_text, extract_policy_keywords

CATEGORIES = [
    "AI/디지털 교육",
    "대입·수능·평가",
    "교육과정·수업",
    "고등교육·대학",
    "진로·직업·평생",
    "유아·돌봄·복지",
    "특수·다문화·포용",
    "교원·연수·인사",
    "교권/안전",
    "교육행정·재정·자치",
    "글로벌 교육동향",
    "초중등교육",
]
SCHOOL_LEVELS = ["유아/보육", "초등", "중고등", "대학/고등교육", "평생/직업", "전체"]
IMPACT_LEVELS = ["HIGH", "MEDIUM", "LOW"]

SOURCE_RULE = "rule"

# 스크레이퍼가 본문 대신 넣는 안내 문구 (요약 발췌 대상에서 제외)
PLACEHOLDER_MARKERS = [
    "본문 미수집", "확인하실 수 있습니다", "열람하실 수 있습니다", "게시물입니다",
    "보도자료입니다", "상세 소식을 제공합니다", "배포 공문서입니다", "관련 주요 추진 세부 내용입니다",
]


def _contains_any(text: str, words: list[str]) -> bool:
    """한글 키워드는 부분 일치, 영문 키워드는 단어 경계 일치 (예: 'ai'가 'said'에 오탐되지 않도록)"""
    for w in words:
        if re.fullmatch(r"[a-z0-9 ]+", w):
            if re.search(rf"\b{re.escape(w)}\b", text):
                return True
        elif w in text:
            return True
    return False


class ClassifierAgent:
    """키워드 규칙 기반 정책 분류 및 원문 발췌기"""

    def analyze_policy(self, title: str, content: str, source_name: str = "", region: str = "", lang: str = "ko") -> dict:
        """
        정책 문서의 제목과 내용을 기반으로 규칙 기반 다차원 분류 및 원문 발췌를 수행합니다.
        """
        return self._rule_based_analyze(title, content, source_name, region=region, lang=lang)

    def classify(self, title: str, content: str, source_name: str = "", region: str = "", lang: str = "ko") -> str:
        res = self.analyze_policy(title, content, source_name=source_name, region=region, lang=lang)
        return res.get("category", "초중등교육")

    def _rule_based_analyze(self, title: str, content: str, source_name: str = "", region: str = "", lang: str = "ko") -> dict:
        category = self._rule_based_category(title, source_name, region=region, lang=lang)
        school_level = self._rule_based_school_level(title, content)
        impact_level = self._evaluate_impact_level(title, content)
        target_audience = self._extract_target_audience(title, school_level)

        excerpts = self._extract_excerpts(title, content, limit=3)
        summary_text = "\n".join(f"{i + 1}. [원문 발췌] {s}" for i, s in enumerate(excerpts))

        keywords = self._extract_rule_keywords(title, category, content=content)

        return {
            "category": category,
            "school_level": school_level,
            "impact_level": impact_level,
            "target_audience": target_audience,
            "summary_3lines": summary_text,
            "keywords": keywords,
            "analysis_source": SOURCE_RULE,
        }

    def _extract_excerpts(self, title: str, content: str, limit: int = 3) -> list[str]:
        """본문에서 의미 있는 문장만 발췌 (안내 문구, 반복 배너, 제목 반복, 너무 짧은 문장 제외)"""
        if not content:
            return []
        cleaned_content = clean_policy_text(content)
        title_norm = re.sub(r"\s+", "", clean_policy_text(title or ""))
        results = []
        for raw in re.split(r"(?<=[\.\?\!])\s+|\n+", cleaned_content):
            s = raw.strip()
            if len(s) <= 15:
                continue
            if any(m in s for m in PLACEHOLDER_MARKERS):
                continue
            s_norm = re.sub(r"\s+", "", s)
            # 제목만 다시 적힌 줄(예: "[경기도교육청 공식 보도자료] 제목")은 제외
            if title_norm and title_norm in s_norm and len(s_norm) - len(title_norm) < 25:
                continue
            if s not in results:
                results.append(s if len(s) <= 200 else s[:200] + "…")
            if len(results) >= limit:
                break
        return results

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

    def _rule_based_category(self, title: str, source_name: str = "", region: str = "", lang: str = "ko") -> str:
        t = (title or "").lower()
        s = (source_name or "").lower()
        r = (region or "").lower()

        # 1. 글로벌·해외 공식 기관 / 영문 정책 자료 (단, 국내 기관의 AI 명시 제목은 AI/디지털 우선)
        is_global_source = (
            r.startswith("해외")
            or r.startswith("국제기구")
            or _contains_any(
                s,
                [
                    "oecd", "unesco", "유네스코", "world bank", "brookings",
                    "uk", "dfe", "us ed", "미국 교육부", "영국 교육부", "호주",
                    "싱가포르", "일본", "문부과학성", "mext", "캐나다", "핀란드",
                    "독일", "에스토니아", "프랑스", "네덜란드", "해외", "arxiv",
                ],
            )
            or ((lang or "ko").lower() != "ko" and not re.search(r"[가-힣]", t) and "교육부" not in s and "교육청" not in s)
        )

        # 2. AI/디지털 교육 (국내외 공통 최우선 핵심 의제)
        if _contains_any(
            t,
            [
                "ai", "인공지능", "디지털", "소프트웨어", "sw교육", "메타버스",
                "코딩", "에듀테크", "edtech", "하이러닝", "다채움", "오픈액세스",
                "딥러닝", "deep learning", "machine learning", "multimodal",
                "transformer", "생성형", "빅데이터", "사이버대", "온라인 학습",
            ],
        ):
            return "AI/디지털 교육"

        # 3. 글로벌 교육동향 (해외 기관 또는 국제 비교·교류 의제)
        if is_global_source or _contains_any(
            t,
            [
                "uk", "us", "u.s.", "oecd", "pisa", "unesco", "global",
                "미국", "영국", "해외", "국제교류", "국제세미나", "외국인 유학생",
                "유네스코", "핀란드", "일본", "싱가포르", "우즈베키스탄",
            ],
        ):
            return "글로벌 교육동향"

        # 4. 대입·수능·평가
        if _contains_any(
            t,
            [
                "수능", "대입", "입시", "수시", "정시", "내신", "원서접수",
                "부정행위", "평가원", "평가관리", "학력평가", "학업성취도",
                "사교육", "고입", "외고", "자사고", "과고", "영재고", "약대", "가산점",
            ],
        ):
            return "대입·수능·평가"

        # 5. 교권/안전 (폭력, 안전, 건강, 교권 보호)
        if _contains_any(
            t,
            [
                "교권", "교육활동 보호", "교육활동보호", "교원 권리", "교육권",
                "법률지원", "안전", "폭력", "학폭", "소방", "재난", "어울림",
                "무단침입", "외부인", "흉기", "약물", "마약", "마음건강", "정서",
                "생명존중", "위생", "감염병", "교통안전", "보호",
            ],
        ):
            return "교권/안전"

        # 6. 특수·다문화·포용
        if _contains_any(
            t,
            [
                "특수교육", "특수학교", "장애학생", "장애인", "발달장애",
                "다문화", "이주배경", "한국어교육", "한국어교사", "위기학생",
                "탈북", "배려", "인권", "포용",
            ],
        ):
            return "특수·다문화·포용"

        # 7. 유아·돌봄·복지
        if _contains_any(
            t,
            [
                "늘봄", "돌봄", "유보통합", "영유아", "유치원", "어린이집",
                "보육", "복지", "취약", "방과후", "급여", "급식", "교육격차",
                "학생맞춤통합지원", "맞춤통합지원", "양육", "학부모",
            ],
        ):
            return "유아·돌봄·복지"

        # 8. 고등교육·대학
        if _contains_any(
            t,
            [
                "대학", "고등교육", "글로컬", "bk21", "rise", "라이즈",
                "캠퍼스", "산학연", "산학협력", "특성화대", "첨단산업",
                "장학금", "학자금", "의대", "무전공", "대학원", "국립대", "사립대",
                "전문대", "대교협", "총장", "교수",
            ],
        ):
            return "고등교육·대학"

        # 9. 진로·직업·평생
        if _contains_any(
            t,
            [
                "직업계고", "마이스터고", "특성화고", "진로", "취업", "창업",
                "취·창업", "평생교육", "평생학습", "직업교육", "자격증", "일자리",
                "기능경기", "현장실습",
            ],
        ):
            return "진로·직업·평생"

        # 10. 교육과정·수업
        if _contains_any(
            t,
            [
                "교육과정", "학점제", "수업", "기초학력", "독서", "읽는 힘",
                "인문", "글쓰기", "서·논술형", "서ㆍ논술형", "논술형", "토론",
                "현장체험학습", "체험학습", "생태", "기후", "환경교육", "탄소중립",
                "예술교육", "체육", "학교문화", "연구두레", "인성", "민주시민",
            ],
        ):
            return "교육과정·수업"

        # 11. 교원·연수·인사
        if _contains_any(
            t,
            [
                "연수", "교원", "교사", "교직원", "학교관리자", "리더십",
                "임용", "승진", "포상", "표창", "교총", "전교조", "개인 미디어",
            ],
        ):
            return "교원·연수·인사"

        # 12. 교육행정·재정·자치
        if _contains_any(
            t,
            [
                "예산", "추경", "재정", "교부금", "폐교", "교육발전특구",
                "교육혁신지구", "공간 혁신", "공간혁신", "청렴", "감사관",
                "적극행정", "법안", "개정안", "특별법", "조례", "본회의",
                "교육감", "교육지원청", "지자체", "협약", "누리집", "행정",
                "후보", "선거", "의혹", "공보", "출입기자", "보도자료",
            ],
        ):
            return "교육행정·재정·자치"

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

    def _extract_rule_keywords(self, title: str, category: str, content: str = "") -> str:
        extracted = extract_policy_keywords(title, content=content, category=category, max_keywords=6)
        return ", ".join(extracted)
