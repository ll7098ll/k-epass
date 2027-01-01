"""
교육정책 특화 키워드 추출 · 워드클라우드 · 동시출현 연결망 · 인사이트 합성 엔진.

외부 무거운 NLP 라이브러리 없이 순수 Python 표준 라이브러리만으로
보일러플레이트 제거, 교육정책 복합명사 사전 매칭, 한국어 조사 정제,
TF-IDF 가중치, 동시출현(Co-occurrence) 그래프, 가중 레이블 전파 군집 탐지,
사실 기반 정책 인사이트 요약을 빠르게(<150ms / 500건) 수행합니다.
"""

from __future__ import annotations

import datetime
import math
import re
from collections import Counter, defaultdict
from itertools import combinations
from typing import Any, Iterable

# =============================================================================
# 1. 보일러플레이트(반복 배너/안내문/언론사 꼬리표) 정제 패턴
# =============================================================================
BOILERPLATE_PATTERNS = [
    re.compile(r"직장어린이집\s*설치의무\s*미이행\s*사업장\s*명단공표", re.IGNORECASE),
    re.compile(r"위반사실의\s*공표\s*\(영유아보육법\s*제?\d+조의?\d*\)", re.IGNORECASE),
    re.compile(r"\[[^\]]*(?:공식\s*보도자료|보도자료|단독|자막뉴스|속보|종합|포토|영상|카드뉴스|기획|르포)[^\]]*\]"),
    re.compile(r"【[^】]*】"),
    re.compile(r"https?://\S+"),
    re.compile(r"관내\s*학생\s*및\s*학부모,\s*교원을\s*대상으로\s*지원을\s*강화합니다\.?"),
    re.compile(r"관련\s*주요\s*추진\s*세부\s*내용입니다\.?"),
    re.compile(r"[^\n\.]{0,45}공식\s*(?:웹사이트|홈페이지|홍보관|보도자료실)[^\n\.]*(?:열람하실|확인하실|제공합니다|게시물입니다|보도자료입니다|공문서입니다)[^\n\.]*\.?"),
    re.compile(r"\(?본문\s*미수집[^\n\)]*\)?"),
    re.compile(r"원문\s*링크에서\s*확인하십시오\.?"),
    # Google News / RSS 제목 끝의 ' - 언론사명' 꼬리표 제거
    re.compile(r"\s+[-–—]\s+[가-힣A-Za-z0-9\s\.&]{2,24}$"),
    # 게시판 경로 꼬리표 ('> 뉴스', '> 보도자료')
    re.compile(r"\s*>\s*(?:뉴스|보도자료|공지사항|소식)\s*$"),
]

# =============================================================================
# 2. 교육정책 도메인 복합 용어 사전 (정규화 대표명 -> 매칭 패턴 목록)
# =============================================================================
DOMAIN_LEXICON: dict[str, list[str]] = {
    # AI · 디지털 · 에듀테크
    "AI 디지털교과서": ["ai 디지털교과서", "ai디지털교과서", "인공지능 디지털교과서", "디지털교과서"],
    "생성형 AI": ["생성형 ai", "생성형ai", "생성형 인공지능", "generative ai"],
    "AI": ["ai", "인공지능", "artificial intelligence", "ai 교육", "ai교육", "인공지능 교육", "ai 전환", "ai전환", "ai시대", "ai 시대"],
    "디지털 전환": ["디지털 전환", "디지털전환", "디지털 대전환", "digital transformation"],
    "디지털 리터러시": ["디지털 리터러시", "디지털 역량", "digital literacy"],
    "디지털새싹": ["디지털새싹"],
    "에듀테크": ["에듀테크", "edtech", "edu-tech"],
    "하이러닝": ["하이러닝"],
    "소프트웨어·코딩": ["소프트웨어", "sw교육", "코딩", "컴퓨팅"],
    "오픈액세스": ["오픈액세스", "open access"],
    "사이버대": ["사이버대", "사이버대학", "원격대학"],
    "메타버스": ["메타버스", "metaverse"],
    "빅데이터·데이터": ["빅데이터", "학습데이터", "교육데이터"],

    # 대입 · 평가 · 교육과정
    "수능": ["수능", "대학수학능력시험"],
    "부정행위": ["수능 부정행위", "부정행위", "응시 제한", "응시제한"],
    "대입": ["대입", "대학입시", "입시", "원서접수"],
    "수시": ["수시", "수시체제", "수시모집"],
    "정시": ["정시", "정시모집"],
    "내신": ["내신", "내신 5등급", "내신평가"],
    "고교학점제": ["고교학점제"],
    "교육과정": ["교육과정", "2022 개정", "개정 교육과정", "curriculum"],
    "서·논술형 평가": ["서·논술형", "서ㆍ논술형", "서논술형", "논술형 평가"],
    "기초학력": ["기초학력", "학습지원"],
    "진로·진학": ["진로체험", "진로교육", "진로진학", "진로", "진학률", "진학"],
    "사교육": ["사교육", "사교육비"],
    "학력평가": ["학력평가", "학업성취도", "성취도 평가"],

    # 고등교육 · 대학 · 연구
    "BK21": ["bk21", "5단계 bk21"],
    "글로컬대학": ["글로컬대학", "글로컬"],
    "RISE": ["rise", "라이즈"],
    "고등교육법": ["고등교육법"],
    "초중등교육법": ["초중등교육법"],
    "특성화대학": ["특성화대학", "첨단산업 특성화"],
    "첨단산업": ["첨단산업", "반도체", "바이오", "이차전지"],
    "의대정원": ["의대정원", "의대 정원", "의과대학"],
    "무전공": ["무전공", "전공자율선택"],
    "장학금": ["장학금", "국가장학금", "학자금", "scholarship", "scholarships"],
    "대학": ["대학", "고등교육", "국립대", "사립대", "전문대"],
    "산학협력": ["산학연", "산학협력"],

    # 복지 · 돌봄 · 영유아 · 특수 · 다문화
    "늘봄학교": ["늘봄학교", "늘봄"],
    "유보통합": ["유보통합"],
    "영유아·보육": ["영유아", "유치원", "어린이집", "보육"],
    "방과후·돌봄": ["방과후", "돌봄", "돌봄교실"],
    "학생맞춤통합지원": ["학생맞춤통합지원", "맞춤통합지원"],
    "특수교육": ["특수교육", "특수학교", "장애학생", "발달장애", "특수교육대상"],
    "다문화교육": ["다문화", "이주배경", "한국어학급"],
    "한국어교육": ["한국어교육", "한국어교사", "세종학당"],
    "교육격차": ["교육격차", "학습격차", "교육불평등"],
    "교육복지": ["교육복지", "취약계층", "교육급여"],

    # 교권 · 안전 · 학교문화
    "학교폭력": ["학교폭력", "학폭", "어울림"],
    "교권보호": ["교권보호", "교권", "교육활동 보호", "교육활동보호", "교원보호"],
    "학교안전": ["학교안전", "안전한 학교", "안전 점검", "무단침입", "외부인", "재난안전", "소방안전", "school safety"],
    "마음건강": ["마음건강", "정서지원", "심리상담", "생명존중", "위클래스", "mental health"],
    "학교급식": ["급식", "학교급식", "급식 위생"],
    "교원연수": ["교원연수", "교원 연수", "교사 연수", "직무연수", "리더십 연수", "연수"],
    "교원": ["교원", "교사", "교총", "전교조", "선생님"],
    "학부모": ["학부모", "보호자", "자녀교육", "양육"],

    # 학교유형 · 지역 · 예산 · 정책
    "직업계고": ["직업계고", "마이스터고", "특성화고", "취·창업", "취업지원"],
    "자율형 공립고": ["자율형 공립고", "자공고"],
    "교육발전특구": ["교육발전특구"],
    "폐교 활용": ["폐교 활용", "폐교"],
    "교육예산": ["교육예산", "교육재정", "지방교육재정교부금", "예산", "funding"],
    "평생교육": ["평생교육", "평생학습", "성인학습", "adult skills"],
    "독서·인문": ["독서교육", "독서", "인문교육", "인문학", "글쓰기"],
    "생태·기후교육": ["생태전환", "기후변화", "탄소중립", "환경교육"],
    "국제교류": ["국제교류", "해외연수", "글로벌 역량", "국제세미나", "국제협력"],
    "수업혁신": ["수업혁신", "수업 나눔", "질문하는 학교", "토론수업", "프로젝트 수업", "수업"],
    "인성·민주시민": ["인성교육", "민주시민", "시민교육", "청렴"],

    # 글로벌 / 영문 교육정책 핵심어
    "PISA": ["pisa"],
    "OECD": ["oecd"],
    "UNESCO": ["unesco"],
    "Higher Education": ["higher education", "higher ed", "university", "universities", "college"],
    "Early Childhood": ["early childhood", "early years", "preschool", "childcare"],
    "Teacher Policy": ["teachers", "teacher", "teaching", "educators"],
    "Skills & Vocational": ["adult skills", "vocational", "apprenticeship", "workforce", "skillmap", "skills"],
    "Student Assessment": ["assessment", "student performance", "pisa scores", "test scores", "exam"],
    "Education Equity": ["equity", "civil rights", "inclusion", "inclusive", "disadvantaged"],
    "Deep Learning": ["deep learning", "machine learning", "reinforcement learning", "transformer", "multimodal"],
    "STEM": ["stem", "science education", "mathematics"],
    "School Policy": ["independent schools", "public schools", "school reform", "school funding"],
}

# 한·영 교차 언어 개념 매핑 (국내-해외 정책 연결망 브리지 & 글로벌 비교 공용)
CROSS_LINGUAL_EQUIVALENTS: dict[str, str] = {
    "Higher Education": "대학",
    "Early Childhood": "영유아·보육",
    "Teacher Policy": "교원",
    "Skills & Vocational": "직업계고",
    "Student Assessment": "학력평가",
    "Education Equity": "교육격차",
    "Deep Learning": "AI",
    "School Policy": "교육과정",
    "STEM": "수업혁신",
}

# 컴파일된 도메인 사전 및 변형어 -> 대표명 역색인
_COMPILED_LEXICON: list[tuple[str, re.Pattern]] = []
_VARIANT_TO_CANONICAL: dict[str, str] = {}
for _canonical, _variants in DOMAIN_LEXICON.items():
    _VARIANT_TO_CANONICAL[_canonical.lower()] = _canonical
    for _v in sorted(_variants, key=len, reverse=True):
        _VARIANT_TO_CANONICAL[_v.lower()] = _canonical
        if re.fullmatch(r"[a-z0-9\s\-&]+", _v):
            _pat = re.compile(rf"(?<![a-z0-9]){re.escape(_v)}(?![a-z0-9])", re.IGNORECASE)
        else:
            _pat = re.compile(re.escape(_v), re.IGNORECASE)
        _COMPILED_LEXICON.append((_canonical, _pat))

# =============================================================================
# 3. 한국어 조사·접미 정제 & 한·영 불용어 사전
# =============================================================================
KO_PARTICLES = (
    "으로부터", "에서부터", "으로서", "로써", "에서는", "에서도", "에게는",
    "까지", "부터", "에서", "에게", "께서", "으로", "처럼", "보다", "하고", "이며",
    "이나", "에는", "에도", "과의", "와의", "들의", "들은", "들을", "들이",
    "은", "는", "이", "가", "을", "를", "의", "에", "로", "와", "과", "도", "만", "들",
)

PROTECTED_STEMS = {
    "어린이", "교사", "학부모", "보호자", "선생님", "유치원", "어린이집", "장학금",
    "평가원", "교육감", "위원회", "협의회", "설명회", "공청회", "토론회", "간담회",
    "박람회", "경진대회", "학술대회", "도서관", "체험관", "연구회", "지원단",
    "선도학교", "인증기관", "지역사회", "미래교육", "기초학력", "학교폭력",
    "고교학점제", "유보통합", "늘봄학교", "교육과정", "진로체험", "평생교육",
    "특수교육", "다문화", "학력평가", "학교안전", "마음건강", "디지털", "인공지능",
    "소프트웨어", "에듀테크", "오픈액세스", "인지과학", "고등교육", "초중등교육",
    "사이버대", "특성화대", "첨단산업", "직업계고", "자사고", "외고", "일반고",
    "과고", "영재고", "국제고", "사립고", "공립고", "초등", "중등", "고등",
    "수도권", "비수도권", "법안소위", "본회의", "개정안", "기본계획", "종합계획",
    "위생", "급식", "시설", "예산", "재정", "장학", "복지", "안전", "문화",
    "역량", "수업", "평가", "입시", "대입", "수능", "내신", "정시", "수시",
    "장애", "폐교", "거점", "가산점", "가처분", "보안", "공정성", "난이도",
    "외부인", "미디어", "지침", "진학", "선발", "출판", "심포지엄", "리더십",
}

KO_STOPWORDS = {
    # 일반 보도자료·행정 동사/명사
    "관련", "위한", "위해", "함께", "만드는", "통해", "대한", "대해", "따른", "통한",
    "개최", "실시", "운영", "발표", "추진", "선정", "마련", "강화", "확대", "지원",
    "계획", "방안", "사업", "안내", "공고", "모집", "시행", "진행", "개선", "제고",
    "구축", "활성화", "조성", "도입", "확산", "점검", "평가", "결과", "현황", "대상",
    "참여", "협력", "연계", "소통", "공감", "나눔", "우수", "사례", "현장", "중심",
    "기반", "맞춤", "맞춤형", "통합", "종합", "체계", "공유", "사항", "정책", "관내",
    "보도자료", "보도자료실", "공문서", "게시물", "게시물입니다", "홍보관", "소식",
    "기사", "뉴스", "단독", "속보", "자막뉴스", "공식", "홈페이지", "웹사이트", "공문",
    "배포", "자료", "제공", "확인", "열람", "세부", "주요", "내용", "핵심", "관련해",
    "위촉", "위촉식", "시상", "개관", "출범", "체결", "협약", "업무협약", "방문",
    # 지나치게 범용적인 메타 단어
    "교육", "학교", "학생", "지역", "전국", "우리", "아이", "미래", "시대", "변화",
    "올해", "내년", "작년", "금년", "상반기", "하반기", "최근", "현재", "앞으로", "이번",
    "지난", "최대", "최소", "이상", "이하", "약", "총", "각", "및", "등", "수", "것",
    "더", "모두", "모든", "다양한", "새로운", "안전한", "행복한", "건강한", "따뜻한",
    "적극", "본격", "지속", "체계적", "효율적", "실질적", "전면", "단계", "시안",
    "묻고", "답하다", "묻다", "어떻게", "바뀌어야", "하나", "조건", "경고", "제안",
    "논의", "촉구", "통과", "추가", "집계", "증액", "투입", "상승", "하락", "중단",
    "종료", "선임", "수상", "예정", "가능", "불가", "적용", "검증", "신설", "대응",
    "피해", "사태", "우려", "논란", "전망", "변수", "상위권", "최다", "톱5", "제시",
    "개발", "년간", "맞아", "학년", "등급", "개교", "위한", "위촉", "선도", "인증",
    "열다", "있다", "없다", "한다", "된다", "했다", "있는", "하는", "되는", "있습니다",
    "없습니다", "합니다", "입니다", "강화합니다", "제공합니다", "확인하실", "열람하실",
    # 한국어 동사 어간/관형형 및 일반 보도 노이즈 정제
    "잇는", "만든다", "만드", "읽는", "나선다", "함께하", "키우", "쉽고", "찾아가",
    "더하기", "모색", "지적", "최고", "첨부", "사용", "공개", "연속", "확보",
    "이야기", "성과", "도전", "관계부처합동", "표창", "추석", "동행", "대한민국",
    "공동", "부담", "tv", "중부매일", "교육행정·재정·자치",
    # 기관명 · 언론사명 (source_name 메타데이터와 중복)
    "교육부", "교육청", "시도교육청", "지원청", "교육지원청", "교육감", "행안부",
    "국회", "교육위", "교육위원회", "정부", "지자체", "기관", "단체", "본청",
    "서울시교육청", "서울특별시교육청", "경기도교육청", "인천시교육청", "인천광역시교육청",
    "부산시교육청", "부산광역시교육청", "부산교육청", "대구시교육청", "대구교육청",
    "대전시교육청", "대전교육청", "울산시교육청", "울산광역시교육청", "울산교육청",
    "세종시교육청", "세종교육청", "강원도교육청", "강원교육청", "강원특별자치도교육청",
    "충북교육청", "충남교육청", "전북교육청", "전남교육청", "전남광주교육청",
    "광주교육청", "경북교육청", "경상북도교육청", "경남교육청", "경상남도교육청",
    "제주교육청", "제주도교육청", "제주교육소식", "서울교육소식",
    "한국교육신문", "에듀프레스", "한국대학신문", "베리타스알파", "정책브리핑",
    "천지일보", "뉴스프리존", "연합뉴스", "더팩트", "뉴시스", "뉴스1", "매일경제",
    "한국경제", "조선일보", "중앙일보", "동아일보", "한겨레", "경향신문", "서울신문",
    "아시아경제", "브레이크뉴스", "프레시안", "이데일리", "머니투데이", "파이낸셜뉴스",
    "헤럴드경제", "세계일보", "국민일보", "문화일보", "노컷뉴스", "오마이뉴스", "민중의소리",
    "한국교육개발원", "한국교육과정평가원", "한국교육학술정보원", "한국직업능력연구원",
    "kedi", "kice", "keris", "krivet", "moe", "dfe", "mext",
    # 기타 반복 노이즈
    "직장어린이집", "설치의무", "미이행", "사업장", "명단공표", "위반사실", "공표",
    "영유아보육법", "제49조", "내일의", "배움을", "우리의",
}

EN_STOPWORDS = {
    "the", "and", "for", "with", "from", "that", "this", "into", "over", "under",
    "about", "after", "before", "between", "through", "during", "while", "where",
    "when", "what", "which", "their", "there", "these", "those", "have", "has",
    "had", "will", "would", "could", "should", "being", "been", "were", "are",
    "not", "but", "can", "all", "more", "most", "other", "some", "such", "than",
    "also", "only", "new", "make", "making", "how", "why", "who", "its", "our",
    "your", "they", "them", "his", "her", "she", "him", "you", "out", "off",
    "education", "educational", "school", "schools", "student", "students",
    "learning", "department", "ministry", "government", "federal", "national",
    "state", "public", "guidance", "report", "reports", "news", "latest", "update",
    "updates", "week", "year", "years", "list", "check", "data", "using", "based",
    "model", "models", "framework", "method", "approach", "study", "analysis",
    "paper", "system", "systems", "review", "policy", "policies", "program",
    "programs", "plan", "plans", "support", "service", "services", "sector",
    "world", "international", "global", "country", "countries", "uk", "us", "usa",
    "japan", "finland", "canada", "thai", "ontario", "estonia", "australia",
    "singapore", "korea", "million", "billion", "percent", "record", "below",
    "above", "lows", "highs", "rise", "falling", "efforts", "claims", "reaches",
    "agreement", "condemns", "further", "hurts", "prioritizing", "dismantle",
    "dismantling", "agency", "abandon", "return", "errors", "possible", "material",
    "change", "let", "drive", "hits", "hit", "expands", "cabinet", "administration",
    "council", "office", "center", "centre", "institute", "research", "limited",
    "adaptive", "passive", "sample", "layer", "tales", "tribute", "vessels",
    "tesla", "magnetic", "resonance", "angiography", "segmentation", "resolution",
    "supervision", "unsupervised", "weakly", "supervised", "context", "acceleration",
    "architecture", "meta", "dilithium", "sla", "aft", "ldf", "ilr", "arkansas",
    "democrat", "central", "summer", "trash", "passing", "white", "male",
    "discriminated", "debates", "economic", "mext", "moe", "dfe", "unesco-iiep",
}

NUMERIC_NOISE_RE = re.compile(
    r"^(?:\d[\d,\.\-]*|[0-9]+(?:년|월|일|개|명|건|차|단계|호|조|억|만|원|배|위|점|등급|%|p|%p|학년도|학기|권역|곳|종|기))$",
    re.IGNORECASE,
)
REGIONAL_OFFICE_RE = re.compile(
    r"^[가-힣]+(?:시|도|광역시|특별시|특별자치시|특별자치도)?교육(?:청|지원청|원|소식|감)$"
)
KO_VERB_ENDING_RE = re.compile(
    r"(?:합니다|입니다|습니다|됩니다|봅니다|줍니다|드립니다|바랍니다|하다|한다|했다|된다|됐다|있다|없다|않다|이다|하며|하고|하여|하는|되는|적인|으로|에서|까지|부터|하실|는다|선다|든다|함께하|찾아가)$"
)


def clean_policy_text(text: str) -> str:
    """보도자료 반복 배너, Press 태그, 언론사 꼬리표, URL 등 노이즈를 정제합니다."""
    if not text:
        return ""
    cleaned = text
    for pat in BOILERPLATE_PATTERNS:
        cleaned = pat.sub(" ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def _strip_korean_particle(token: str) -> str:
    """한글 명사 끝의 조사를 안전하게 제거합니다."""
    if not token or token in PROTECTED_STEMS:
        return token
    if not re.fullmatch(r"[가-힣]+", token):
        return token
    if len(token) <= 2:
        return token
    for p in KO_PARTICLES:
        if token.endswith(p) and len(token) - len(p) >= 2:
            stem = token[: -len(p)]
            if stem in PROTECTED_STEMS or len(stem) >= 2:
                return stem
    return token


def _is_valid_general_token(token: str, is_english: bool = False) -> bool:
    if not token:
        return False
    low = token.lower()
    if NUMERIC_NOISE_RE.match(token):
        return False
    if is_english:
        if len(low) < 3 or low in EN_STOPWORDS:
            return False
        return True
    if len(token) < 2 or len(token) > 14:
        return False
    if low in KO_STOPWORDS or token in KO_STOPWORDS:
        return False
    if REGIONAL_OFFICE_RE.match(token):
        return False
    if KO_VERB_ENDING_RE.search(token):
        return False
    # 신문/일보/뉴스/미디어 등 언론사 명칭 패턴 제외
    if re.search(r"(?:일보|신문|뉴스|투데이|저널|타임즈|타임스|경제|방송|통신|미디어|매일)$", token) and token not in ("개인미디어",):
        return False
    return True


def _sanitize_stored_keywords(raw_stored_kw: str) -> list[str]:
    """DB에 기존 저장된 키워드 문자열에서도 최신 불용어·동사 어간 노이즈를 실시간 정제합니다."""
    if not raw_stored_kw:
        return []
    if any(bad in raw_stored_kw for bad in ("게시물입니다", "강화합니다", "직장어린이집")):
        return []
    cleaned: list[str] = []
    seen: set[str] = set()
    for part in raw_stored_kw.split(","):
        kw = part.strip().lstrip("#")
        if not kw or kw == "교육정책":
            continue
        if kw in DOMAIN_LEXICON:
            canonical = kw
        else:
            mapped = _VARIANT_TO_CANONICAL.get(kw.lower())
            if mapped:
                canonical = mapped
            else:
                is_en = bool(re.fullmatch(r"[A-Za-z0-9\s\-&]+", kw))
                if not _is_valid_general_token(kw, is_english=is_en):
                    continue
                canonical = kw
        if canonical not in seen:
            seen.add(canonical)
            cleaned.append(canonical)
        if len(cleaned) >= 6:
            break
    return cleaned


def _korean_subject_particle(word: str) -> str:
    """한글 받침 여부에 따라 '이'/'가'를 반환합니다."""
    if not word:
        return "이"
    ch = word[-1]
    code = ord(ch)
    if 0xAC00 <= code <= 0xD7A3:
        return "이" if (code - 0xAC00) % 28 != 0 else "가"
    return "가"


def extract_policy_keywords(
    title: str,
    content: str = "",
    category: str = "",
    lang: str = "ko",
    max_keywords: int = 6,
) -> list[str]:
    """
    단일 교육정책 문서(제목 + 본문)에서 핵심 키워드를 추출합니다.
    1) 보일러플레이트·언론사 꼬리표 정제
    2) 교육정책 복합명사 도메인 사전 우선 매칭 (제목 3.4x, 본문 1.3x)
    3) 일반 한국어/영문 핵심 명사 보조 추출 (조사 제거 + 불용어/서술어 필터 + 동의어 통합)
    """
    clean_title = clean_policy_text(title or "")
    clean_body = clean_policy_text((content or "")[:900])
    if clean_title and clean_body.startswith(clean_title):
        clean_body = clean_body[len(clean_title):].strip()

    scores: dict[str, float] = defaultdict(float)
    matched_canonicals: set[str] = set()

    # 1. 도메인 복합 용어 사전 매칭
    for canonical, pat in _COMPILED_LEXICON:
        in_title = bool(pat.search(clean_title))
        in_body = bool(clean_body and pat.search(clean_body))
        if in_title or in_body:
            weight = (3.4 if in_title else 0.0) + (1.3 if in_body else 0.0)
            if weight > scores[canonical]:
                scores[canonical] = weight
            matched_canonicals.add(canonical)

    # 2. 일반 명사 토큰 보조 추출
    is_en_doc = (lang or "ko").lower() != "ko" and not re.search(r"[가-힣]", clean_title)

    if not is_en_doc:
        for src_text, base_w in ((clean_title, 2.0), (clean_body, 0.55)):
            if not src_text:
                continue
            raw_tokens = re.findall(r"[가-힣]{2,14}|[A-Z]{2,6}[0-9]*", src_text)
            seen_in_field: set[str] = set()
            for raw in raw_tokens:
                if raw.isupper() and raw.isascii():
                    tok = raw
                    if tok.lower() in EN_STOPWORDS or tok.lower() in KO_STOPWORDS:
                        continue
                else:
                    tok = _strip_korean_particle(raw)
                    if not _is_valid_general_token(tok, is_english=False):
                        continue

                # 도메인 사전의 동의어 변형이면 대표어로 정규화
                mapped = _VARIANT_TO_CANONICAL.get(tok.lower())
                if mapped:
                    if mapped in matched_canonicals:
                        continue
                    tok = mapped

                if any(tok != c and tok in c for c in matched_canonicals):
                    continue
                if tok not in seen_in_field:
                    scores[tok] += base_w
                    seen_in_field.add(tok)
                elif base_w < 1.0:
                    scores[tok] += 0.2
    else:
        for src_text, base_w in ((clean_title, 1.8), (clean_body, 0.4)):
            if not src_text:
                continue
            raw_tokens = re.findall(r"[A-Za-z][A-Za-z\-]{2,18}", src_text)
            seen_in_field = set()
            for raw in raw_tokens:
                low = raw.lower().strip("-")
                if not _is_valid_general_token(low, is_english=True):
                    continue
                mapped = _VARIANT_TO_CANONICAL.get(low)
                if mapped:
                    if mapped in matched_canonicals:
                        continue
                    label = mapped
                else:
                    label = raw if raw.isupper() and len(raw) <= 6 else low.capitalize()
                if any(low in c.lower() for c in matched_canonicals):
                    continue
                if label not in seen_in_field:
                    scores[label] += base_w
                    seen_in_field.add(label)

    ranked = sorted(
        scores.items(),
        key=lambda kv: (-round(kv[1], 3), 0 if kv[0] in DOMAIN_LEXICON else 1, kv[0]),
    )
    selected = [kw for kw, _ in ranked[:max_keywords]]

    if not selected and category and category not in ("전체", "미분류"):
        selected = [category]

    return selected


# =============================================================================
# 4. 결정론적 커뮤니티(의제 클러스터) 탐지 — 가중 레이블 전파 + 연결 성분 보정
# =============================================================================
def _detect_communities(
    node_ids: list[str],
    edges: list[dict[str, Any]],
    node_counts: dict[str, int],
    node_categories: dict[str, str],
    max_clusters: int = 6,
) -> dict[str, int]:
    """
    동시출현 가중치 그래프에서 연결 노드들은 가중 레이블 전파로 군집화하고,
    고립 노드는 같은 정책 분야의 대표 군집으로 자연스럽게 배정합니다.
    """
    if not node_ids:
        return {}

    adj: dict[str, list[tuple[str, float]]] = {n: [] for n in node_ids}
    for e in edges:
        u, v = e["source"], e["target"]
        w = float(e.get("weight", 1.0)) * (1.0 + float(e.get("strength", 0.0)))
        if u in adj and v in adj:
            adj[u].append((v, w))
            adj[v].append((u, w))

    connected = [n for n in node_ids if adj[n]]
    isolated = [n for n in node_ids if not adj[n]]

    labels = {n: n for n in connected}
    ordered = sorted(connected, key=lambda n: (-node_counts.get(n, 0), n))
    deg_weight = {n: sum(w for _, w in adj[n]) for n in connected}

    for _ in range(20):
        changed = False
        for n in ordered:
            vote: dict[str, float] = defaultdict(float)
            vote[labels[n]] += 0.55
            for nb, w in adj[n]:
                # 허브 노드의 과도한 단일 군집 흡수를 방지하기 위한 차수 감쇠 가중치
                damp = 1.0 / (1.0 + math.log1p(deg_weight.get(nb, 1.0)) * 0.35)
                vote[labels[nb]] += w * damp
            best_label = min(
                vote.keys(),
                key=lambda lbl: (-round(vote[lbl], 6), -node_counts.get(lbl, 0), lbl),
            )
            if best_label != labels[n]:
                labels[n] = best_label
                changed = True
        if not changed:
            break

    groups: dict[str, list[str]] = defaultdict(list)
    for n, lbl in labels.items():
        groups[lbl].append(n)

    sorted_groups = sorted(
        groups.values(),
        key=lambda members: (-sum(node_counts.get(m, 0) for m in members), -len(members), members[0]),
    )

    cluster_map: dict[str, int] = {}
    cat_to_cluster: dict[str, Counter[int]] = defaultdict(Counter)

    # 연결된 핵심 군집에 최대 (max_clusters - 1) 또는 max_clusters ID 배정
    connected_cap = max(1, max_clusters - (1 if isolated else 0))
    for idx, members in enumerate(sorted_groups[:connected_cap]):
        cid = idx
        for m in members:
            cluster_map[m] = cid
            cat_to_cluster[node_categories.get(m, "초중등교육")][cid] += node_counts.get(m, 1)

    fallback_cid = min(len(sorted_groups), max_clusters - 1) if sorted_groups else 0

    # 소규모 잔여 연결 성분은 가장 관련 높은 정책 분야 군집으로 자연스럽게 병합
    for members in sorted_groups[connected_cap:]:
        dom_cat = Counter(node_categories.get(m, "초중등교육") for m in members).most_common(1)[0][0]
        if dom_cat == "글로벌 교육동향":
            target_cid = fallback_cid
        elif dom_cat in cat_to_cluster and cat_to_cluster[dom_cat]:
            target_cid = cat_to_cluster[dom_cat].most_common(1)[0][0]
        else:
            target_cid = fallback_cid
        for m in members:
            cluster_map[m] = target_cid
            cat_to_cluster[node_categories.get(m, "초중등교육")][target_cid] += node_counts.get(m, 1)

    # 고립 노드: 동일 분야의 기존 군집이 있으면 합류, 글로벌 등 독립 분야면 마지막 군집 배정
    for iso in isolated:
        cat = node_categories.get(iso, "초중등교육")
        if cat == "글로벌 교육동향":
            cluster_map[iso] = fallback_cid
        elif cat in cat_to_cluster and cat_to_cluster[cat]:
            cluster_map[iso] = cat_to_cluster[cat].most_common(1)[0][0]
        else:
            cluster_map[iso] = fallback_cid

    return cluster_map


# =============================================================================
# 5. 전체 코퍼스 키워드 워드클라우드 · 연결망 · 인사이트 종합 분석
# =============================================================================
def _doc_attr(doc: Any, key: str, default: Any = None) -> Any:
    if isinstance(doc, dict):
        return doc.get(key, default)
    return getattr(doc, key, default)


def _to_iso_date(dt: Any) -> str:
    if isinstance(dt, datetime.datetime):
        return dt.strftime("%Y-%m-%d")
    if isinstance(dt, datetime.date):
        return dt.strftime("%Y-%m-%d")
    if isinstance(dt, str) and len(dt) >= 10:
        return dt[:10]
    return ""


def analyze_keyword_landscape(
    documents: Iterable[Any],
    top_n: int = 45,
    min_edge: int = 2,
    max_edges: int | None = None,
    include_docs: bool = False,
) -> dict[str, Any]:
    """
    주어진 정책 문서 집합으로부터:
    1) 정책별 정제 키워드 추출 & TF-IDF 가중치 워드클라우드 데이터
    2) 키워드 동시출현 연결망 (노드, 엣지, 중심성, 브리지 점수, 시간 메타, 자동 탐지 의제 클러스터)
    3) 선택적 정책 문서 하이브리드 노드/엣지 (Obsidian 노트+태그 모드)
    4) 사실 기반 정책 인사이트 요약 (핵심 시그널, 분야/유형/지역/시계열 분포, 중점과제)
    을 생성합니다.
    """
    docs = list(documents)
    total_docs = len(docs)

    if total_docs == 0:
        return {
            "total_docs": 0,
            "korean_count": 0,
            "global_count": 0,
            "high_impact_count": 0,
            "unique_keyword_count": 0,
            "headline": "조건에 맞는 정책 자료가 없습니다.",
            "signals": [],
            "wordcloud": [],
            "network": {
                "nodes": [],
                "edges": [],
                "clusters": [],
                "doc_nodes": [],
                "doc_edges": [],
                "min_edge_applied": min_edge,
                "density": 0.0,
            },
            "category_distribution": [],
            "doc_type_distribution": [],
            "regional_top": [],
            "timeline": [],
            "burst_keywords": [],
            "high_impact_docs": [],
            "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        }

    # 최신 문서 기준일(단, 미래 시행일 오파싱 문서는 제외하고 현재 시각 이하로 클램프) 기준으로 Burst(급상승) 윈도우 계산
    now_naive = datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
    max_valid_dt = now_naive + datetime.timedelta(days=1)
    doc_dts: list[datetime.datetime] = []
    for doc in docs:
        pdt = _doc_attr(doc, "published_at")
        naive_dt = None
        if isinstance(pdt, datetime.datetime):
            naive_dt = pdt.astimezone(datetime.timezone.utc).replace(tzinfo=None) if pdt.tzinfo else pdt
        elif isinstance(pdt, str) and len(pdt) >= 10:
            try:
                parsed_iso = datetime.datetime.fromisoformat(pdt.replace("Z", "+00:00"))
                naive_dt = (
                    parsed_iso.astimezone(datetime.timezone.utc).replace(tzinfo=None)
                    if parsed_iso.tzinfo
                    else parsed_iso
                )
            except ValueError:
                naive_dt = None
        if naive_dt is not None and naive_dt <= max_valid_dt:
            doc_dts.append(naive_dt)
    anchor_dt = min(max(doc_dts), now_naive) if doc_dts else now_naive
    recent_14d_cutoff = anchor_dt - datetime.timedelta(days=14)
    recent_7d_cutoff = anchor_dt - datetime.timedelta(days=7)
    baseline_35d_cutoff = anchor_dt - datetime.timedelta(days=35)

    doc_keywords_map: dict[int, list[str]] = {}
    doc_brief_map: dict[int, dict[str, Any]] = {}

    kw_doc_ids: dict[str, list[int]] = defaultdict(list)
    kw_dates: dict[str, list[str]] = defaultdict(list)
    kw_recent_count: Counter[str] = Counter()
    kw_recent_7d: Counter[str] = Counter()
    kw_baseline_28d: Counter[str] = Counter()
    kw_day_buckets: dict[str, Counter[int]] = defaultdict(Counter)
    kw_category_counts: dict[str, Counter[str]] = defaultdict(Counter)
    pair_doc_ids: dict[tuple[str, str], list[int]] = defaultdict(list)
    pair_dates: dict[tuple[str, str], list[str]] = defaultdict(list)

    cat_counter: Counter[str] = Counter()
    type_counter: Counter[str] = Counter()
    region_counter: Counter[str] = Counter()
    date_counter: Counter[str] = Counter()
    korean_count = 0
    global_count = 0
    high_impact_docs: list[dict[str, Any]] = []

    for idx, doc in enumerate(docs):
        doc_id = _doc_attr(doc, "id", idx + 1)
        title = _doc_attr(doc, "translated_title") or _doc_attr(doc, "title") or ""
        raw_title = _doc_attr(doc, "title") or ""
        content = _doc_attr(doc, "content") or ""
        category = _doc_attr(doc, "category") or "초중등교육"
        doc_type = _doc_attr(doc, "doc_type") or "press"
        region = _doc_attr(doc, "region") or "전국/중앙"
        source_name = _doc_attr(doc, "source_name") or "출처 미상"
        lang = _doc_attr(doc, "lang") or "ko"
        impact = _doc_attr(doc, "impact_level") or "MEDIUM"
        pub_at = _doc_attr(doc, "published_at")
        pub_naive = None
        if isinstance(pub_at, datetime.datetime):
            raw_naive = pub_at.astimezone(datetime.timezone.utc).replace(tzinfo=None) if pub_at.tzinfo else pub_at
            pub_naive = raw_naive if raw_naive <= max_valid_dt else None
        elif isinstance(pub_at, str) and len(pub_at) >= 10:
            try:
                parsed_iso = datetime.datetime.fromisoformat(pub_at.replace("Z", "+00:00"))
                raw_naive = (
                    parsed_iso.astimezone(datetime.timezone.utc).replace(tzinfo=None)
                    if parsed_iso.tzinfo
                    else parsed_iso
                )
                pub_naive = raw_naive if raw_naive <= max_valid_dt else None
            except ValueError:
                pub_naive = None
        pub_date = _to_iso_date(pub_naive) if pub_naive is not None else ""
        url = _doc_attr(doc, "url") or ""

        if lang == "ko":
            korean_count += 1
        else:
            global_count += 1

        cat_counter[category] += 1
        type_counter[doc_type] += 1
        region_counter[region] += 1
        if pub_date:
            date_counter[pub_date] += 1

        brief = {
            "id": doc_id,
            "title": clean_policy_text(title) or title,
            "source_name": source_name,
            "region": region,
            "category": category,
            "doc_type": doc_type,
            "impact_level": impact,
            "published_at": pub_at.isoformat() if hasattr(pub_at, "isoformat") else (str(pub_at) if pub_at else None),
            "published_date": _to_iso_date(pub_at),
            "url": url,
        }
        doc_brief_map[doc_id] = brief

        if impact == "HIGH":
            high_impact_docs.append(brief)

        raw_stored_kw = _doc_attr(doc, "keywords") or ""
        kws = _sanitize_stored_keywords(raw_stored_kw)
        if not kws:
            kws = extract_policy_keywords(raw_title, content, category=category, lang=lang, max_keywords=6)
        doc_keywords_map[doc_id] = kws

        is_recent = pub_naive is not None and pub_naive >= recent_14d_cutoff
        is_recent_7d = pub_naive is not None and pub_naive >= recent_7d_cutoff
        is_baseline_28d = pub_naive is not None and baseline_35d_cutoff <= pub_naive < recent_7d_cutoff
        day_bucket = None
        if pub_naive is not None:
            age_days = max(0, (anchor_dt - pub_naive).days)
            if age_days < 28:
                day_bucket = 6 - min(6, age_days // 4)  # 7-point 4-day bucket sparkline (0=oldest .. 6=newest)

        for kw in kws:
            kw_doc_ids[kw].append(doc_id)
            kw_category_counts[kw][category] += 1
            if pub_date:
                kw_dates[kw].append(pub_date)
            if is_recent:
                kw_recent_count[kw] += 1
            if is_recent_7d:
                kw_recent_7d[kw] += 1
            elif is_baseline_28d:
                kw_baseline_28d[kw] += 1
            if day_bucket is not None:
                kw_day_buckets[kw][day_bucket] += 1

        for u, v in combinations(sorted(set(kws)), 2):
            pair_doc_ids[(u, v)].append(doc_id)
            if pub_date:
                pair_dates[(u, v)].append(pub_date)

    # 상위 top_n 키워드 선정 (문서 빈도 + TF-IDF)
    scored_keywords = []
    for kw, dids in kw_doc_ids.items():
        df = len(dids)
        idf = math.log((total_docs + 1.0) / (df + 1.0)) + 1.0
        domain_boost = 1.2 if kw in DOMAIN_LEXICON else 1.0
        tfidf = round(df * idf * domain_boost, 2)
        scored_keywords.append((kw, df, tfidf))

    scored_keywords.sort(key=lambda x: (-x[1], -x[2], x[0]))
    effective_top_n = max(8, min(top_n, 200))
    effective_max_edges = max_edges if max_edges is not None else min(380, max(120, effective_top_n * 3))
    top_entries = scored_keywords[:effective_top_n]
    top_set = {kw for kw, _, _ in top_entries}
    node_counts = {kw: df for kw, df, _ in top_entries}
    node_dom_cats = {
        kw: (kw_category_counts[kw].most_common(1)[0][0] if kw_category_counts[kw] else "초중등교육")
        for kw, _, _ in top_entries
    }

    # 동시출현 엣지 필터링
    effective_min_edge = min_edge
    if total_docs < 20 and effective_min_edge > 1:
        effective_min_edge = 1

    def _build_edges(threshold: int) -> list[dict[str, Any]]:
        result = []
        for (u, v), dids in pair_doc_ids.items():
            if u not in top_set or v not in top_set:
                continue
            w = len(dids)
            if w < threshold:
                continue
            union_size = node_counts[u] + node_counts[v] - w
            jaccard = round(w / union_size, 3) if union_size > 0 else 0.0
            p_dates = pair_dates.get((u, v), [])
            result.append({
                "id": f"{u}__{v}",
                "source": u,
                "target": v,
                "weight": w,
                "strength": jaccard,
                "first_seen": min(p_dates) if p_dates else "",
                "last_seen": max(p_dates) if p_dates else "",
                "doc_ids": dids[:25],
                "sample_docs": [doc_brief_map[d] for d in dids[:5] if d in doc_brief_map],
            })
        return result

    raw_edges = _build_edges(effective_min_edge)
    if len(raw_edges) < 6 and effective_min_edge > 1:
        effective_min_edge = 1
        raw_edges = _build_edges(1)

    raw_edges.sort(key=lambda e: (-e["weight"], -e["strength"], e["source"], e["target"]))
    edges = raw_edges[:effective_max_edges]

    # 한·영 교차 언어 온톨로지 브리지 엣지 자동 보강 (국내-해외 고립 해소)
    existing_edge_keys = {(e["source"], e["target"]) for e in edges} | {(e["target"], e["source"]) for e in edges}
    for en_term, ko_term in CROSS_LINGUAL_EQUIVALENTS.items():
        if en_term in top_set and ko_term in top_set and (en_term, ko_term) not in existing_edge_keys:
            combined_dids = (kw_doc_ids[en_term][:10] + kw_doc_ids[ko_term][:10])[:20]
            edges.append({
                "id": f"{en_term}__{ko_term}",
                "source": en_term,
                "target": ko_term,
                "weight": max(1, min(node_counts[en_term], node_counts[ko_term])),
                "strength": 0.65,
                "first_seen": min((kw_dates.get(en_term, []) + kw_dates.get(ko_term, [])) or [""]),
                "last_seen": max((kw_dates.get(en_term, []) + kw_dates.get(ko_term, [])) or [""]),
                "doc_ids": combined_dids,
                "sample_docs": [doc_brief_map[d] for d in combined_dids[:5] if d in doc_brief_map],
                "edge_type": "cross_lingual",
            })
            existing_edge_keys.add((en_term, ko_term))

    # 노드별 차수 및 가중 연결 중심성 계산
    degree_counter: Counter[str] = Counter()
    weighted_deg: dict[str, float] = defaultdict(float)
    neighbors_map: dict[str, list[tuple[str, int]]] = defaultdict(list)

    for e in edges:
        u, v, w = e["source"], e["target"], e["weight"]
        degree_counter[u] += 1
        degree_counter[v] += 1
        weighted_deg[u] += w
        weighted_deg[v] += w
        neighbors_map[u].append((v, w))
        neighbors_map[v].append((u, w))

    max_wdeg = max(weighted_deg.values()) if weighted_deg else 1.0
    max_df = max(node_counts.values()) if node_counts else 1

    node_id_list = [kw for kw, _, _ in top_entries]
    cluster_map = _detect_communities(node_id_list, edges, node_counts, node_dom_cats, max_clusters=6)

    nodes: list[dict[str, Any]] = []
    wordcloud: list[dict[str, Any]] = []

    for kw, df, tfidf in top_entries:
        dids = kw_doc_ids[kw]
        dom_cat = node_dom_cats[kw]
        centrality = round((weighted_deg.get(kw, 0.0) / max_wdeg) * 100, 1) if max_wdeg > 0 else 0.0
        rel_weight = round(df / max_df, 3) if max_df > 0 else 0.0
        cid = cluster_map.get(kw, 0)
        related = sorted(neighbors_map.get(kw, []), key=lambda x: (-x[1], x[0]))[:6]
        top_docs = [doc_brief_map[d] for d in dids[:8] if d in doc_brief_map]

        k_dates = kw_dates.get(kw, [])
        r7 = kw_recent_7d.get(kw, 0)
        b28 = kw_baseline_28d.get(kw, 0)
        baseline_weekly = round(b28 / 4.0, 2)
        if b28 == 0 and r7 >= 2:
            wow_pct = 100.0 * r7
            burst_z = round(min(5.0, r7 * 1.1), 2)
            momentum = "new"
        elif baseline_weekly > 0:
            wow_pct = round(((r7 - baseline_weekly) / baseline_weekly) * 100.0, 1)
            burst_z = round((r7 - baseline_weekly) / math.sqrt(baseline_weekly + 0.5), 2)
            if r7 >= 2 and (burst_z >= 0.9 or wow_pct >= 50.0):
                momentum = "emerging"
            elif wow_pct <= -40.0:
                momentum = "cooling"
            else:
                momentum = "steady"
        else:
            wow_pct = 0.0
            burst_z = 0.0
            momentum = "steady"
        sparkline = [kw_day_buckets[kw].get(i, 0) for i in range(7)]

        node_obj = {
            "id": kw,
            "label": kw,
            "count": df,
            "share": round((df / total_docs) * 100, 1),
            "weight": rel_weight,
            "tfidf": tfidf,
            "degree": degree_counter.get(kw, 0),
            "centrality": centrality,
            "cluster": cid,
            "category": dom_cat,
            "recent_count": kw_recent_count.get(kw, 0),
            "recent_7d": r7,
            "baseline_weekly": baseline_weekly,
            "wow_pct": wow_pct,
            "burst_z": burst_z,
            "momentum": momentum,
            "sparkline": sparkline,
            "cross_lingual_pair": CROSS_LINGUAL_EQUIVALENTS.get(kw),
            "first_seen": min(k_dates) if k_dates else "",
            "last_seen": max(k_dates) if k_dates else "",
            "bridge_score": 0.0,
            "is_bridge": False,
            "related": [{"keyword": r_kw, "weight": r_w} for r_kw, r_w in related],
            "doc_ids": dids[:40],
            "top_docs": top_docs,
        }
        nodes.append(node_obj)
        wordcloud.append({
            "text": kw,
            "count": df,
            "share": node_obj["share"],
            "weight": rel_weight,
            "tfidf": tfidf,
            "centrality": centrality,
            "cluster": cid,
            "category": dom_cat,
            "recent_count": node_obj["recent_count"],
            "momentum": momentum,
            "burst_z": burst_z,
            "related": node_obj["related"][:4],
            "doc_ids": dids[:40],
            "top_docs": top_docs,
        })

    # 클러스터 요약 (규모 순으로 ID 재정렬: 0, 1, 2, ...)
    cluster_buckets: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for n in nodes:
        cluster_buckets[n["cluster"]].append(n)

    raw_clusters: list[dict[str, Any]] = []
    for old_cid, members in cluster_buckets.items():
        members_sorted = sorted(members, key=lambda x: (-x["centrality"], -x["count"], x["label"]))
        union_dids: set[int] = set()
        for m in members_sorted:
            union_dids.update(m["doc_ids"])
        top_labels = [m["label"] for m in members_sorted[:3]]
        sample_docs = [doc_brief_map[d] for d in sorted(union_dids, reverse=True)[:5] if d in doc_brief_map]
        raw_clusters.append({
            "old_id": old_cid,
            "name": " · ".join(top_labels),
            "keywords": [m["label"] for m in members_sorted],
            "keyword_count": len(members_sorted),
            "doc_count": len(union_dids),
            "top_docs": sample_docs,
        })

    raw_clusters.sort(key=lambda c: (-c["doc_count"], -c["keyword_count"], c["name"]))
    remap = {c["old_id"]: new_id for new_id, c in enumerate(raw_clusters)}
    clusters: list[dict[str, Any]] = []
    for new_id, c in enumerate(raw_clusters):
        clusters.append({
            "id": new_id,
            "name": c["name"],
            "color_index": new_id,
            "keywords": c["keywords"],
            "keyword_count": c["keyword_count"],
            "doc_count": c["doc_count"],
            "top_docs": c["top_docs"],
        })
    for n in nodes:
        n["cluster"] = remap.get(n["cluster"], 0)
    for w in wordcloud:
        w["cluster"] = remap.get(w["cluster"], 0)

    # 타 클러스터 간 의제를 잇는 교량(Bridge) 점수 산정
    node_cluster_by_id = {n["id"]: n["cluster"] for n in nodes}
    cross_w: dict[str, float] = defaultdict(float)
    total_w: dict[str, float] = defaultdict(float)
    for e in edges:
        u, v, ew = e["source"], e["target"], float(e["weight"])
        total_w[u] += ew
        total_w[v] += ew
        if node_cluster_by_id.get(u) != node_cluster_by_id.get(v):
            cross_w[u] += ew
            cross_w[v] += ew
    for n in nodes:
        nid = n["id"]
        tw = total_w.get(nid, 0.0)
        ratio = (cross_w.get(nid, 0.0) / tw) if tw > 0 else 0.0
        n["bridge_score"] = round(ratio * 100, 1)
        n["is_bridge"] = n["degree"] >= 2 and ratio >= 0.35

    # 선택적 정책 문서 하이브리드 노드/엣지 (Obsidian 노트+태그 모드)
    doc_nodes: list[dict[str, Any]] = []
    doc_edges: list[dict[str, Any]] = []
    if include_docs and top_set:
        doc_candidates: list[tuple[int, int, int, int, list[str]]] = []
        for did, kws in doc_keywords_map.items():
            matched = [k for k in dict.fromkeys(kws) if k in top_set]
            if not matched:
                continue
            brief = doc_brief_map.get(did)
            if not brief:
                continue
            distinct_clusters = len({node_cluster_by_id.get(k, 0) for k in matched})
            impact_bonus = 2 if brief.get("impact_level") == "HIGH" else 0
            score = len(matched) * 2 + distinct_clusters * 3 + impact_bonus
            doc_candidates.append((score, len(matched), distinct_clusters, did, matched))

        doc_candidates.sort(key=lambda x: (-x[0], -x[1], -x[2], -x[3]))
        for _, _, _, did, matched in doc_candidates[:75]:
            brief = doc_brief_map[did]
            title_txt = brief["title"]
            short_lbl = title_txt[:22] + ("…" if len(title_txt) > 22 else "")
            dom_cluster = Counter(node_cluster_by_id.get(k, 0) for k in matched).most_common(1)[0][0]
            dn_id = f"doc:{did}"
            doc_nodes.append({
                "id": dn_id,
                "doc_id": did,
                "label": short_lbl,
                "full_title": title_txt,
                "source_name": brief["source_name"],
                "region": brief["region"],
                "category": brief["category"],
                "impact_level": brief["impact_level"],
                "published_date": brief["published_date"],
                "first_seen": brief["published_date"],
                "cluster": dom_cluster,
                "degree": len(matched),
                "node_type": "document",
            })
            for kw in matched:
                doc_edges.append({
                    "id": f"{dn_id}__{kw}",
                    "source": dn_id,
                    "target": kw,
                    "weight": 1,
                    "strength": 0.45,
                    "first_seen": brief["published_date"],
                    "edge_type": "mentions",
                })

    n_cnt = len(nodes)
    max_possible_edges = (n_cnt * (n_cnt - 1)) / 2 if n_cnt > 1 else 1
    density = round(len(edges) / max_possible_edges, 3)

    category_distribution = [
        {"name": name, "count": cnt, "share": round((cnt / total_docs) * 100, 1)}
        for name, cnt in cat_counter.most_common()
    ]
    doc_type_distribution = [
        {"type": dtype, "count": cnt, "share": round((cnt / total_docs) * 100, 1)}
        for dtype, cnt in type_counter.most_common()
    ]
    regional_top = [
        {"region": reg, "count": cnt, "share": round((cnt / total_docs) * 100, 1)}
        for reg, cnt in region_counter.most_common(12)
    ]

    sorted_dates = sorted(date_counter.items())[-14:]
    timeline = [{"date": d, "count": c} for d, c in sorted_dates]

    # =========================================================================
    # 6. 사실 기반 정책 인사이트 브리핑 자동 합성
    # =========================================================================
    top_kw = nodes[0] if nodes else None
    top_hubs = sorted(nodes, key=lambda x: (-x["centrality"], -x["degree"], -x["count"]))[:5]
    top_hub = top_hubs[0] if top_hubs else None
    top_cat = category_distribution[0] if category_distribution else None
    top_edge = edges[0] if edges else None
    top_cluster = clusters[0] if clusters else None

    if top_kw and top_cat:
        if top_hub and top_hub["label"] != top_kw["label"] and top_hub["degree"] > 0:
            headline = (
                f"총 {total_docs}건 중 '{top_cat['name']}'({top_cat['share']}%) 분야가 가장 많고, "
                f"'{top_kw['label']}'({top_kw['count']}건)과 '{top_hub['label']}' 관련 자료가 두드러집니다."
            )
        else:
            p = _korean_subject_particle(top_kw["label"])
            headline = (
                f"총 {total_docs}건 중 '{top_cat['name']}'({top_cat['share']}%) 분야가 가장 많고, "
                f"'{top_kw['label']}'({top_kw['count']}건){p} 가장 자주 다뤄졌습니다."
            )
    else:
        headline = f"총 {total_docs}건의 교육정책 자료를 정리했습니다."

    signals: list[dict[str, Any]] = []

    if top_kw:
        rel_str = ", ".join(r["keyword"] for r in top_kw["related"][:3])
        p = _korean_subject_particle(top_kw["label"])
        signals.append({
            "id": "sig_top_keyword",
            "type": "trend",
            "badge": "최다 핵심어",
            "title": f"'{top_kw['label']}' 의제 집중 ({top_kw['count']}건 · {top_kw['share']}%)",
            "summary": (
                f"수집 정책 중 '{top_kw['label']}'{p} 가장 빈번히 포착되었으며, "
                + (f"[{rel_str}] 키워드와 밀접하게 연계되어 논의됩니다." if rel_str else f"'{top_kw['category']}' 분야에서 집중적으로 등장합니다.")
            ),
            "metric": f"{top_kw['count']}건",
            "related_keywords": [top_kw["label"]] + [r["keyword"] for r in top_kw["related"][:3]],
            "doc_ids": top_kw["doc_ids"][:10],
        })

    if top_edge:
        signals.append({
            "id": "sig_strongest_pair",
            "type": "hub",
            "badge": "최강 연결축",
            "title": f"'{top_edge['source']} ↔ {top_edge['target']}' 동시출현",
            "summary": (
                f"두 키워드가 {top_edge['weight']}건의 정책에서 함께 등장(결합도 {int(top_edge['strength'] * 100)}%)하며 "
                f"연결망 내 가장 강한 의제 결합을 형성했습니다."
            ),
            "metric": f"동시 {top_edge['weight']}건",
            "related_keywords": [top_edge["source"], top_edge["target"]],
            "doc_ids": top_edge["doc_ids"][:10],
        })

    if top_cluster:
        signals.append({
            "id": "sig_main_cluster",
            "type": "cluster",
            "badge": "주도 의제 군집",
            "title": f"군집 1: {top_cluster['name']}",
            "summary": (
                f"동시출현 연결망에서 {top_cluster['keyword_count']}개 키워드가 하나의 정책 의제군으로 군집화되었으며 "
                f"총 {top_cluster['doc_count']}건의 관련 정책이 연결됩니다."
            ),
            "metric": f"{top_cluster['doc_count']}건",
            "related_keywords": top_cluster["keywords"][:4],
            "doc_ids": [d["id"] for d in top_cluster["top_docs"]],
        })

    if high_impact_docs:
        hi_sample = high_impact_docs[0]
        short_title = hi_sample["title"][:44] + ("…" if len(hi_sample["title"]) > 44 else "")
        signals.append({
            "id": "sig_high_impact",
            "type": "impact",
            "badge": "중점과제 포착",
            "title": f"파급력 '상(HIGH)' 중점 정책 {len(high_impact_docs)}건",
            "summary": f"[{hi_sample['source_name']}] '{short_title}' 등 제도 개편·전면 추진 성격의 핵심 과제가 감지되었습니다.",
            "metric": f"{len(high_impact_docs)}건",
            "related_keywords": doc_keywords_map.get(hi_sample["id"], [])[:3],
            "doc_ids": [d["id"] for d in high_impact_docs[:8]],
        })
    elif global_count > 0:
        global_share = round((global_count / total_docs) * 100, 1)
        signals.append({
            "id": "sig_global_mix",
            "type": "regional",
            "badge": "국내·글로벌 구성",
            "title": f"국내 {korean_count}건 · 해외·학술 {global_count}건",
            "summary": f"전체 수집 문서 중 해외 및 글로벌 학술 비중이 {global_share}%를 차지하여 국내외 비교 분석이 가능합니다.",
            "metric": f"해외 {global_share}%",
            "related_keywords": [],
            "doc_ids": [],
        })

    burst_candidates = [
        {
            "keyword": n["label"],
            "category": n["category"],
            "count": n["count"],
            "recent_7d": n["recent_7d"],
            "baseline_weekly": n["baseline_weekly"],
            "wow_pct": n["wow_pct"],
            "burst_z": n["burst_z"],
            "momentum": n["momentum"],
            "sparkline": n["sparkline"],
            "doc_ids": n["doc_ids"][:8],
        }
        for n in nodes
        if n["recent_7d"] >= 2 or n["momentum"] in ("emerging", "new")
    ]
    burst_candidates.sort(key=lambda x: (-x["burst_z"], -x["recent_7d"], -x["count"]))
    burst_keywords = burst_candidates[:8]

    return {
        "total_docs": total_docs,
        "korean_count": korean_count,
        "global_count": global_count,
        "high_impact_count": len(high_impact_docs),
        "unique_keyword_count": len(kw_doc_ids),
        "headline": headline,
        "signals": signals,
        "burst_keywords": burst_keywords,
        "wordcloud": wordcloud,
        "network": {
            "nodes": nodes,
            "edges": edges,
            "clusters": clusters,
            "doc_nodes": doc_nodes,
            "doc_edges": doc_edges,
            "min_edge_applied": effective_min_edge,
            "density": density,
        },
        "category_distribution": category_distribution,
        "doc_type_distribution": doc_type_distribution,
        "regional_top": regional_top,
        "timeline": timeline,
        "high_impact_docs": high_impact_docs[:8],
        "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    }
