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


SUBSTANTIVE_DOMAIN_RULES: list[tuple[str, list[str]]] = [
    ("AI/디지털 교육", [
        "ai", "인공지능", "디지털", "소프트웨어", "sw교육", "메타버스", "코딩", "에듀테크",
        "edtech", "하이러닝", "다채움", "오픈액세스", "딥러닝", "deep learning", "machine learning",
        "multimodal", "transformer", "생성형", "빅데이터", "온라인 학습", "digital", "technology",
        "phones in schools", "smartphone", "screen time",
    ]),
    ("대입·수능·평가", [
        "수능", "대입", "입시", "수시", "정시", "내신", "원서접수", "평가원", "학력평가",
        "학업성취도", "사교육", "고입", "pisa", "assessment", "exam", "test scores", "qualifications",
        "performance data", "school performance", "accountability", "accrediting", "accreditation", "gcse",
    ]),
    ("교육과정·수업", [
        "교육과정", "학점제", "수업", "기초학력", "독서", "인문", "글쓰기", "논술형", "토론",
        "체험학습", "생태", "기후", "환경교육", "예술교육", "체육", "인성", "민주시민",
        "curriculum", "pedagogy", "stem", "literacy", "mathematics", "science education",
        "textbook", "classroom", "한국어반", "교실", "learning", "education2030",
    ]),
    ("고등교육·대학", [
        "대학", "고등교육", "글로컬", "bk21", "rise", "라이즈", "캠퍼스", "산학연", "산학협력",
        "장학금", "학자금", "의대", "무전공", "대학원", "전문대", "대교협", "총장", "교수",
        "higher education", "university", "universities", "college", "scholarship", "tertiary",
        "law schools", "legal education", "researchers", "research ministry",
    ]),
    ("진로·직업·평생", [
        "직업계고", "마이스터고", "특성화고", "진로", "취업", "창업", "평생교육", "평생학습",
        "직업교육", "자격증", "일자리", "현장실습", "vocational", "apprenticeship", "adult skills", "workforce", "skills",
        "entrepreneurship", "career", "ilr",
    ]),
    ("유아·돌봄·복지", [
        "늘봄", "돌봄", "유보통합", "영유아", "유치원", "어린이집", "보육", "복지", "방과후",
        "급식", "교육격차", "학생맞춤통합지원", "양육", "학부모",
        "early childhood", "early years", "preschool", "childcare", "kindergarten", "welfare",
        "parents", "children in need",
    ]),
    ("특수·다문화·포용", [
        "특수교육", "특수학교", "장애학생", "장애인", "발달장애", "다문화", "이주배경",
        "한국어교육", "위기학생", "탈북", "인권", "포용",
        "equity", "inclusion", "inclusive", "special education", "disability", "disadvantaged", "civil rights",
        "send", "title ix", "gender", "girls", "foreign residents", "lgbtq", "barriers",
    ]),
    ("교원·연수·인사", [
        "연수", "교원", "교사", "교직원", "학교관리자", "리더십", "임용", "승진", "교총", "전교조",
        "teacher", "teachers", "teaching", "educators", "school leader", "headteacher",
        "principals", "principal", "training",
    ]),
    ("교권/안전", [
        "교권", "교육활동 보호", "교육활동보호", "안전", "폭력", "학폭", "소방", "재난",
        "마음건강", "정서", "생명존중", "위생", "감염병", "교통안전",
        "safety", "safeguarding", "mental health", "bullying", "cybersecurity", "privacy",
        "absenteeism", "skipping class", "passing the trash", "distraction",
    ]),
    ("교육행정·재정·자치", [
        "예산", "추경", "재정", "교부금", "폐교", "교육발전특구", "청렴", "감사관", "법안",
        "개정안", "특별법", "조례", "본회의", "교육감", "교육지원청", "지자체", "입법예고", "시행령",
        "funding", "budget", "legislation", "governance", "reform", "grant", "grants",
        "independent schools", "administration", "federal education", "policy insights", "sdg4",
    ]),
]


class ClassifierAgent:
    """키워드 규칙 기반 직교 정책 분류 · 복합 영향도 점수화 · 원문/첨부 발췌 · 엔티티 추출기"""

    def analyze_policy(
        self,
        title: str,
        content: str,
        source_name: str = "",
        region: str = "",
        lang: str = "ko",
        attachment_text: str = "",
        doc_type: str = "press",
    ) -> dict:
        """
        정책 문서의 제목·본문·첨부 공문서 텍스트를 기반으로 다차원 직교 분류,
        복합 영향도(0~100), 원문 발췌, 예산/시행일정 엔티티 추출을 수행합니다.
        """
        return self._rule_based_analyze(
            title,
            content,
            source_name,
            region=region,
            lang=lang,
            attachment_text=attachment_text,
            doc_type=doc_type,
        )

    def classify(self, title: str, content: str, source_name: str = "", region: str = "", lang: str = "ko") -> str:
        res = self.analyze_policy(title, content, source_name=source_name, region=region, lang=lang)
        return res.get("category", "초중등교육")

    @staticmethod
    def classify_scope(source_name: str = "", region: str = "", lang: str = "ko") -> str:
        """출처 권역 축을 'central' | 'regional' | 'global'로 분리 분류합니다."""
        r = (region or "").strip()
        s = (source_name or "").lower()
        if r.startswith("해외") or r.startswith("국제기구") or (lang or "ko").lower() != "ko":
            return "global"
        if r and r != "전국/중앙" and r != "기타":
            return "regional"
        if "교육청" in s and "시도교육청" not in s:
            return "regional"
        return "central"

    @staticmethod
    def classify_substantive_domains(
        title: str,
        content: str = "",
        primary_category: str = "",
    ) -> list[str]:
        """제목(3x)과 본문(1x)을 점수화해 실질 정책 영역 최대 2개를 다중 라벨로 추출합니다."""
        t_low = (title or "").lower()
        b_low = (content or "")[:1400].lower()
        scores: list[tuple[float, str]] = []
        for domain, kws in SUBSTANTIVE_DOMAIN_RULES:
            score = 0.0
            for w in kws:
                if _contains_any(t_low, [w]):
                    score += 3.0
                elif b_low and _contains_any(b_low, [w]):
                    score += 1.0
            if score > 0:
                scores.append((score, domain))
        scores.sort(key=lambda x: (-x[0], x[1]))
        result = [dom for _, dom in scores if dom != primary_category][:2]
        return result

    def compute_impact_profile(
        self,
        title: str,
        content: str,
        doc_type: str = "press",
        source_name: str = "",
        budget_text: str | None = None,
    ) -> tuple[int, str, list[str]]:
        """객관적 복합 정책 영향도(0~100), 등급(HIGH/MEDIUM/LOW), 산출 근거 태그를 계산합니다."""
        text = (title + " " + (content or "")[:1500]).lower()
        score = 45
        reasons: list[str] = []

        if _contains_any(text, [
            "법률 개정", "법안 통과", "본회의 통과", "입법예고", "시행령", "개정안",
            "기본계획", "종합계획", "종합 방안", "종합방안", "대입 개편", "내신 5등급",
            "legislation", "education act", "statutory", "curriculum reform", "national strategy",
        ]):
            score += 28
            reasons.append("법령·종합계획")
        if _contains_any(text, ["전면", "전국", "디지털교과서", "늘봄 전면", "수능", "school reform"]):
            score += 20
            reasons.append("전국·핵심개편")
        if budget_text or _contains_any(text, ["예산 1조", "조 원", "조원", "billion", "funding"]):
            score += 18
            reasons.append(f"예산({budget_text})" if budget_text else "대규모 재정")
        if doc_type == "legislation":
            score += 12
            reasons.append("입법·법령")
        elif "교육부" in (source_name or "") or "OECD" in (source_name or "") or "UNESCO" in (source_name or ""):
            score += 8
            reasons.append("중앙·국제기구")

        low_indicators = ["우수 사례", "캠페인", "전시", "공모전", "체험", "홍보", "소식", "표창", "시상식"]
        if any(l in text for l in low_indicators) and score < 65:
            score -= 22
            reasons.append("행사·홍보성")

        score = max(10, min(100, score))
        level = self._evaluate_impact_level(title, content)
        if score >= 72:
            level = "HIGH"
        elif score <= 30 and level != "HIGH":
            level = "LOW"
        if not reasons:
            reasons.append("일반 정책 동향")
        return score, level, reasons[:3]

    def _rule_based_analyze(
        self,
        title: str,
        content: str,
        source_name: str = "",
        region: str = "",
        lang: str = "ko",
        attachment_text: str = "",
        doc_type: str = "press",
    ) -> dict:
        rich_body = "\n\n".join(part for part in (content or "", attachment_text or "") if part and part.strip())
        category = self._rule_based_category(title, source_name, region=region, lang=lang)
        scope = self.classify_scope(source_name, region=region, lang=lang)
        secondary = self.classify_substantive_domains(title, rich_body, primary_category=category)
        school_level = self._rule_based_school_level(title, rich_body)
        budget_text = self.extract_budget_text(f"{title} {rich_body}")
        deadline_date = self.extract_deadline_date(f"{title} {rich_body}")
        impact_score, impact_level, impact_reasons = self.compute_impact_profile(
            title, rich_body, doc_type=doc_type, source_name=source_name, budget_text=budget_text
        )
        target_audience = self._extract_target_audience(title, school_level)

        excerpts = self._extract_excerpts(title, rich_body, limit=3)
        summary_text = "\n".join(f"{i + 1}. [원문 발췌] {s}" for i, s in enumerate(excerpts))

        keywords = self._extract_rule_keywords(
            title, category, content=content or "", lang=lang, attachment_text=attachment_text or ""
        )

        return {
            "category": category,
            "scope": scope,
            "secondary_categories": ", ".join(secondary) if secondary else None,
            "school_level": school_level,
            "impact_level": impact_level,
            "impact_score": impact_score,
            "impact_reasons": ", ".join(impact_reasons),
            "target_audience": target_audience,
            "summary_3lines": summary_text,
            "keywords": keywords,
            "budget_text": budget_text,
            "deadline_date": deadline_date,
            "analysis_source": SOURCE_RULE,
        }

    @staticmethod
    def extract_budget_text(text: str) -> str | None:
        """본문/첨부에서 핵심 예산 규모(예: '1조 2,300억 원', '450억 원', '$50 million')를 추출합니다."""
        if not text:
            return None
        ko_match = re.search(
            r"(\d[\d,\.]*\s*조(?:\s*\d[\d,\.]*\s*억)?\s*원|\d[\d,\.]*\s*억\s*원)",
            text,
        )
        if ko_match:
            return re.sub(r"\s+", " ", ko_match.group(1)).strip()
        en_match = re.search(
            r"((?:\$|£|€)\s*\d[\d,\.]*\s*(?:billion|million|bn|m)\b|\d[\d,\.]*\s*(?:billion|million)\s*(?:dollars|pounds|euros))",
            text,
            re.IGNORECASE,
        )
        if en_match:
            return re.sub(r"\s+", " ", en_match.group(1)).strip()
        return None

    @staticmethod
    def extract_deadline_date(text: str) -> str | None:
        """입법예고 마감·신청 마감·시행 예정 등 주요 기준일(YYYY-MM-DD)을 추출합니다."""
        if not text:
            return None
        ctx_match = re.search(
            r"(?:까지|마감|시행|예고\s*기간|접수\s*기간|적용)[^\n\.]{0,28}?(20\d{2})[.\-/년]\s*(\d{1,2})[.\-/월]\s*(\d{1,2})",
            text,
        )
        if not ctx_match:
            ctx_match = re.search(
                r"(20\d{2})[.\-/년]\s*(\d{1,2})[.\-/월]\s*(\d{1,2})[^\n\.]{0,18}?(?:까지|마감|시행|적용)",
                text,
            )
        if ctx_match:
            y, m, d = int(ctx_match.group(1)), int(ctx_match.group(2)), int(ctx_match.group(3))
            if 2024 <= y <= 2035 and 1 <= m <= 12 and 1 <= d <= 31:
                return f"{y:04d}-{m:02d}-{d:02d}"
        return None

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
        text = (title + " " + content[:1500]).lower()
        high_indicators = [
            "전면", "전국", "대입 개편", "늘봄 전면", "디지털교과서", "법률 개정",
            "종합 방안", "종합방안", "기본계획", "종합계획", "입법예고", "시행령",
            "본회의 통과", "법안 통과", "개정안", "예산 1조", "수능", "내신 5등급",
            "조 원", "조원",
            "legislation", "national strategy", "curriculum reform", "statutory",
            "billion", "school reform", "education act",
        ]
        if _contains_any(text, high_indicators):
            return "HIGH"
        low_indicators = ["우수 사례", "캠페인", "전시", "공모전", "체험", "홍보", "소식", "표창", "시상식"]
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
        # 제목 우선 판정 후, 미정이면 본문/첨부 앞부분(800자)까지 보조 탐색
        for scope in ((title or "").lower(), (content or "")[:800].lower()):
            if not scope:
                continue
            if _contains_any(scope, ["대학", "캠퍼스", "글로컬", "산학연", "전문대", "대교협", "학사", "석사", "박사", "고등교육", "higher education", "university", "universities"]):
                return "대학/고등교육"
            if _contains_any(scope, ["대입", "수능", "고교", "고등학교", "중학교", "중학생", "고등학생", "내신", "학점제", "원서접수", "secondary school", "high school"]):
                return "중고등"
            if _contains_any(scope, ["늘봄", "초등", "초1", "초2", "초등학생", "초등학교", "primary school", "elementary"]):
                return "초등"
            if _contains_any(scope, ["영유아", "유치원", "어린이집", "유보통합", "보육", "early childhood", "early years", "preschool", "childcare"]):
                return "유아/보육"
            if _contains_any(scope, ["직업교육", "평생교육", "평생학습", "취업지원", "자격증", "직업계고", "마이스터고", "특성화고", "vocational", "adult skills"]):
                return "평생/직업"
        return "전체"

    def _extract_rule_keywords(
        self,
        title: str,
        category: str,
        content: str = "",
        lang: str = "ko",
        attachment_text: str = "",
    ) -> str:
        extracted = extract_policy_keywords(
            title,
            content=content,
            category=category,
            lang=lang,
            max_keywords=6,
            attachment_text=attachment_text,
            keyword_mode="policy",
        )
        return ", ".join(extracted)
