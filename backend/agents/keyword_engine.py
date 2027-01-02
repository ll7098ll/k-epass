"""
교육정책 특화 키워드 추출 · 패싯 온톨로지 · 워드클라우드 · 동시출현 연결망 · 인사이트 합성 엔진 (v3.5).

핵심 개선 (v3.5):
1. 5대 정책 패싯(제도·사업 / 법령·규제 / 재정·자원 / 현안·대상 / 국제·비교) × 175+ 정선 정책 용어 온톨로지
2. 정책 복합명사 패턴 마이너(법령·기본계획·교부금·특구·전형·지원사업 등 신규 정책명 자동 포착)
3. Policy-First 기본 모드(keyword_mode='policy'): 행사·홍보·인물·단독지명·용언 어간 잡음을 원천 차단하고,
   필요 시 'broad' 확장 탐색 모드로 전환 가능
4. 본문 + 첨부 공문서(attachment_text) 통합 분석 & 정책 중요도 가중 스코어링(HIGH/입법/연구 우대)
5. 동시출현 연결망 Jaccard + PMI(점별 상호정보량) 결합 강도 & 백엔드-정적 단일 사전(export_taxonomy_payload)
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
    re.compile(r"\(?언론\s*기사\s*핵심\s*발췌[^\n\)]*\)?"),
    re.compile(r"원문\s*링크에서\s*확인하십시오\.?"),
    re.compile(r"\s+[-–—]\s+[가-힣A-Za-z0-9\s\.&]{2,24}$"),
    re.compile(r"\s*>\s*(?:뉴스|보도자료|공지사항|소식)\s*$"),
]

# =============================================================================
# 2. 5대 교육정책 패싯(Facet) 정의 및 정책 용어 온톨로지
# =============================================================================
POLICY_FACETS: list[dict[str, str]] = [
    {"id": "program", "label": "제도·사업", "desc": "핵심 교육제도·국정과제·정책사업"},
    {"id": "law", "label": "법령·규제", "desc": "교육관계법·개정안·시행령·입법예고"},
    {"id": "finance", "label": "재정·자원", "desc": "교부금·예산·장학금·시설·정원"},
    {"id": "issue", "label": "현안·대상", "desc": "현장 쟁점·안전·복지·취약계층"},
    {"id": "global", "label": "국제·비교", "desc": "OECD·UNESCO·PISA·해외 교육정책"},
]
FACET_LABEL_MAP: dict[str, str] = {f["id"]: f["label"] for f in POLICY_FACETS}
FACET_LABEL_MAP["general"] = "일반 현안"

# 대표명 -> (패싯 ID, [매칭 변형어 목록])
POLICY_ONTOLOGY: dict[str, tuple[str, list[str]]] = {
    # -------------------------------------------------------------------------
    # A. 제도 · 사업 (program)
    # -------------------------------------------------------------------------
    "AI 디지털교과서": ("program", ["ai 디지털교과서", "ai디지털교과서", "인공지능 디지털교과서", "디지털교과서", "aidt"]),
    "생성형 AI": ("program", ["생성형 ai", "생성형ai", "생성형 인공지능", "generative ai", "chatgpt", "llm"]),
    "AI": ("program", ["ai", "인공지능", "artificial intelligence", "ai 교육", "ai교육", "인공지능 교육", "ai 전환", "ai전환", "ai시대", "ai 시대", "ai 중점학교", "ai 선도학교"]),
    "디지털 전환": ("program", ["디지털 전환", "디지털전환", "디지털 대전환", "digital transformation", "디지털 기반 교육혁신", "디지털 교육혁신"]),
    "디지털 리터러시": ("program", ["디지털 리터러시", "디지털 역량", "디지털 문해력", "ai 리터러시", "digital literacy"]),
    "디지털 선도학교": ("program", ["디지털 선도학교", "디지털 기반 교육혁신 선도학교", "선도학교"]),
    "디지털새싹": ("program", ["디지털새싹"]),
    "에듀테크": ("program", ["에듀테크", "edtech", "edu-tech", "에듀테크 소프트랩", "코스웨어"]),
    "하이러닝": ("program", ["하이러닝"]),
    "다채움": ("program", ["다채움"]),
    "서울런": ("program", ["서울런"]),
    "소프트웨어·코딩": ("program", ["소프트웨어", "sw교육", "코딩교육", "코딩", "컴퓨팅 사고력", "정보교육"]),
    "오픈액세스": ("program", ["오픈액세스", "open access"]),
    "사이버대": ("program", ["사이버대", "사이버대학", "원격대학", "k-mooc", "케이무크"]),
    "메타버스": ("program", ["메타버스", "metaverse"]),
    "빅데이터·데이터": ("program", ["빅데이터", "학습데이터", "교육데이터", "교육행정정보시스템", "나이스", "neis"]),

    "수능": ("program", ["수능", "대학수학능력시험", "모의평가", "6월 모평", "9월 모평"]),
    "대입": ("program", ["대입", "대학입시", "입시", "대입제도", "대입전형", "2028 대입", "대입개편", "원서접수"]),
    "수시": ("program", ["수시", "수시체제", "수시모집", "학생부종합전형", "학종", "학생부교과"]),
    "정시": ("program", ["정시", "정시모집"]),
    "내신": ("program", ["내신", "내신 5등급", "내신 5등급제", "내신평가", "절대평가", "상대평가"]),
    "학교생활기록부": ("program", ["학교생활기록부", "학생부", "생기부"]),
    "고교학점제": ("program", ["고교학점제", "고교 학점제", "최소 성취수준 보장"]),
    "교육과정": ("program", ["교육과정", "2022 개정", "2022 개정 교육과정", "개정 교육과정", "국가교육과정", "curriculum"]),
    "서·논술형 평가": ("program", ["서·논술형", "서ㆍ논술형", "서논술형", "논술형 평가", "서술형 평가"]),
    "IB 교육": ("program", ["ib 교육", "ib교육", "ib 학교", "ib학교", "국제바칼로레아"]),
    "학력평가": ("program", ["학력평가", "학업성취도", "성취도 평가", "맞춤형 학업성취도", "국가수준 학업성취도"]),
    "수업혁신": ("program", ["수업혁신", "수업 나눔", "질문하는 학교", "토론수업", "프로젝트 수업", "수업·평가 혁신", "수업"]),
    "진로·진학": ("program", ["진로체험", "진로교육", "진로진학", "진로", "진학률", "진학", "자유학기제", "자유학년제"]),
    "독서·인문": ("program", ["독서교육", "독서", "인문교육", "인문학", "글쓰기 교육", "독서인문"]),
    "생태·기후교육": ("program", ["생태전환", "생태전환교육", "기후변화", "탄소중립", "환경교육", "탄소중립 중점학교"]),
    "현장체험학습": ("program", ["현장체험학습", "수학여행", "체험학습 안전"]),
    "학교체육·예술": ("program", ["학교체육", "학교스포츠클럽", "학교예술교육", "문화예술교육"]),

    "BK21": ("program", ["bk21", "4단계 bk21", "5단계 bk21"]),
    "글로컬대학": ("program", ["글로컬대학", "글로컬대학30", "글로컬"]),
    "RISE": ("program", ["rise", "라이즈", "지역혁신중심 대학지원체계"]),
    "특성화대학": ("program", ["특성화대학", "첨단산업 특성화", "첨단분야 혁신융합대학"]),
    "첨단산업": ("program", ["첨단산업", "반도체", "바이오", "이차전지", "첨단인재", "계약학과"]),
    "의대정원": ("program", ["의대정원", "의대 정원", "의과대학", "지역의사제", "의학교육"]),
    "무전공": ("program", ["무전공", "전공자율선택", "전공자율선택제", "자유전공학부"]),
    "지역인재전형": ("program", ["지역인재전형", "지역인재"]),
    "산학협력": ("program", ["산학연", "산학협력", "링크 3.0", "linc", "캠퍼스 혁신파크"]),
    "대학": ("program", ["대학", "고등교육", "국립대", "사립대", "전문대", "전문대학", "대학혁신지원사업", "대학평가", "대학구조개혁"]),

    "늘봄학교": ("program", ["늘봄학교", "늘봄", "늘봄전담사", "초등전일제", "온동네 초등돌봄"]),
    "유보통합": ("program", ["유보통합", "영유아학교", "유보통합 시범"]),
    "방과후·돌봄": ("program", ["방과후", "방과후학교", "돌봄", "돌봄교실", "거점형 돌봄"]),
    "학생맞춤통합지원": ("program", ["학생맞춤통합지원", "맞춤통합지원", "학맞통"]),
    "직업계고": ("program", ["직업계고", "마이스터고", "특성화고", "협약형 특성화고", "취·창업", "취업지원", "현장실습", "도제학교"]),
    "자율형 공립고": ("program", ["자율형 공립고", "자공고", "자공고 2.0", "자율형 공립고 2.0"]),
    "특목·자사고": ("program", ["자사고", "외고", "국제고", "과학고", "영재학교", "영재고", "고교체제 개편", "고교체제"]),
    "교육발전특구": ("program", ["교육발전특구", "교육자유특구", "교육특구"]),
    "학교복합시설": ("program", ["학교복합시설", "복합시설"]),
    "그린스마트미래학교": ("program", ["그린스마트미래학교", "그린스마트", "공간재구조화", "공간혁신"]),
    "평생교육": ("program", ["평생교육", "평생학습", "성인학습", "문해교육", "학점은행제", "평생교육바우처", "adult skills"]),
    "교원연수": ("program", ["교원연수", "교원 연수", "교사 연수", "직무연수", "리더십 연수", "수석교사", "연수"]),
    "교원인사·임용": ("program", ["교원임용", "교사 임용", "임용시험", "교장공모제", "교원승진", "교원능력개발평가", "교원평가"]),
    "국제교류": ("program", ["국제교류", "해외연수", "글로벌 역량", "유학생 유치", "스터디 코리아", "외국인 유학생", "국제협력"]),
    "국가교육위원회": ("program", ["국가교육위원회", "국교위", "중장기 국가교육발전계획"]),

    # -------------------------------------------------------------------------
    # B. 법령 · 규제 (law)
    # -------------------------------------------------------------------------
    "고등교육법": ("law", ["고등교육법"]),
    "초중등교육법": ("law", ["초중등교육법", "초·중등교육법"]),
    "교육기본법": ("law", ["교육기본법"]),
    "교원지위법": ("law", ["교원지위법", "교원의 지위 향상 및 교육활동 보호를 위한 특별법"]),
    "학교폭력예방법": ("law", ["학교폭력예방법", "학교폭력예방 및 대책에 관한 법률"]),
    "유아교육법": ("law", ["유아교육법"]),
    "사립학교법": ("law", ["사립학교법", "사학법"]),
    "지방교육재정교부금법": ("law", ["지방교육재정교부금법", "교부금법"]),
    "특수교육법": ("law", ["특수교육법", "장애인 등에 대한 특수교육법"]),
    "평생교육법": ("law", ["평생교육법"]),
    "학교안전법": ("law", ["학교안전법", "학교안전사고 예방 및 보상에 관한 법률"]),
    "기초학력보장법": ("law", ["기초학력보장법", "기초학력 보장법"]),
    "학원법": ("law", ["학원법", "학원의 설립·운영 및 과외교습에 관한 법률"]),
    "교육공무원법": ("law", ["교육공무원법"]),
    "입법예고": ("law", ["입법예고", "행정예고"]),
    "시행령 개정": ("law", ["시행령", "시행규칙", "일부개정령안"]),
    "법률 개정안": ("law", ["일부개정법률안", "개정안", "특별법", "본회의 통과", "법안소위", "교육조례"]),

    # -------------------------------------------------------------------------
    # C. 재정 · 자원 (finance)
    # -------------------------------------------------------------------------
    "교육예산": ("finance", ["교육예산", "교육재정", "예산안", "추가경정예산", "추경", "예산", "funding"]),
    "지방교육재정교부금": ("finance", ["지방교육재정교부금", "교육교부금", "교부금", "보통교부금", "특별교부금"]),
    "고등평생교육특별회계": ("finance", ["고등·평생교육지원특별회계", "고등평생교육지원특별회계", "고특회계"]),
    "유아교육지원특별회계": ("finance", ["유아교육지원특별회계", "유특회계"]),
    "장학금": ("finance", ["장학금", "국가장학금", "근로장학금", "학자금", "학자금 대출", "scholarship", "scholarships"]),
    "대학 등록금": ("finance", ["등록금", "등록금 인상", "등록금 동결", "등록금 상한"]),
    "사교육": ("finance", ["사교육", "사교육비", "사교육 경감", "사교육 카르텔"]),
    "교육급여": ("finance", ["교육급여", "교육바우처", "자유수강권", "교육비 지원"]),
    "학교급식": ("finance", ["급식", "학교급식", "무상급식", "급식 위생", "급식실"]),
    "폐교 활용": ("finance", ["폐교 활용", "폐교", "폐교재산"]),
    "교원정원·수급": ("finance", ["교원정원", "교원 정원", "교원 수급", "교사 정원", "학급당 학생수", "과밀학급"]),

    # -------------------------------------------------------------------------
    # D. 현안 · 대상 (issue)
    # -------------------------------------------------------------------------
    "기초학력": ("issue", ["기초학력", "기초학력 보장", "학습지원", "두드림학교", "느린학습자", "경계선지능", "난독증"]),
    "부정행위": ("issue", ["수능 부정행위", "부정행위", "응시 제한", "응시제한", "대리시험"]),
    "학교폭력": ("issue", ["학교폭력", "학폭", "학폭 전담조사관", "학교폭력 전담조사관", "학교폭력 실태조사", "사이버폭력", "딥페이크"]),
    "교권보호": ("issue", ["교권보호", "교권", "교육활동 보호", "교육활동보호", "교원보호", "교권보호위원회", "악성민원", "무고성 아동학대"]),
    "학교안전": ("issue", ["학교안전", "안전한 학교", "안전 점검", "무단침입", "외부인 출입", "재난안전", "소방안전", "통학로 안전", "어린이보호구역", "school safety"]),
    "마음건강": ("issue", ["마음건강", "정서지원", "심리상담", "생명존중", "위클래스", "wee클래스", "정서위기", "학생 마음건강", "mental health"]),
    "특수교육": ("issue", ["특수교육", "특수학교", "특수학급", "장애학생", "발달장애", "특수교육대상", "통합교육"]),
    "다문화교육": ("issue", ["다문화", "다문화교육", "이주배경", "이주배경학생", "한국어학급"]),
    "한국어교육": ("issue", ["한국어교육", "한국어교사", "세종학당", "한국어반"]),
    "교육격차": ("issue", ["교육격차", "학습격차", "교육불평등", "디지털 격차"]),
    "교육복지": ("issue", ["교육복지", "취약계층", "교육복지우선지원"]),
    "영유아·보육": ("issue", ["영유아", "유치원", "어린이집", "보육", "무상보육", "누리과정"]),
    "학령인구 감소": ("issue", ["학령인구", "학령인구 감소", "저출생", "소규모학교", "학교 통폐합", "적정규모학교", "농어촌학교"]),
    "교원업무경감": ("issue", ["교원업무경감", "교사 업무경감", "행정업무 경감", "학교행정업무"]),
    "스마트폰·미디어 규제": ("issue", ["스마트폰 제한", "교내 스마트폰", "스마트폰 사용 제한", "phones in schools", "미디어 과의존", "스마트폰"]),
    "교원": ("issue", ["교원", "교사", "교총", "전교조", "교사노조", "선생님"]),
    "학부모": ("issue", ["학부모", "보호자", "자녀교육", "양육"]),
    "인성·민주시민": ("issue", ["인성교육", "민주시민", "시민교육", "청렴", "학교자치", "학생자치"]),
    "위기학생·대안교육": ("issue", ["위기학생", "대안교육", "대안학교", "학교 밖 청소년", "학업중단"]),

    # -------------------------------------------------------------------------
    # E. 국제 · 비교 (global)
    # -------------------------------------------------------------------------
    "PISA": ("global", ["pisa", "국제학업성취도평가"]),
    "OECD": ("global", ["oecd"]),
    "UNESCO": ("global", ["unesco", "유네스코"]),
    "World Bank": ("global", ["world bank", "세계은행"]),
    "Higher Education": ("global", ["higher education", "higher ed", "university", "universities", "college", "tertiary education"]),
    "Early Childhood": ("global", ["early childhood", "early years", "preschool", "childcare", "kindergarten"]),
    "Teacher Policy": ("global", ["teachers", "teacher", "teaching", "educators", "teacher workforce", "teacher shortage"]),
    "Skills & Vocational": ("global", ["adult skills", "vocational", "apprenticeship", "workforce", "skillmap", "tvet", "skills"]),
    "Student Assessment": ("global", ["assessment", "student performance", "pisa scores", "test scores", "exam", "gcse", "qualifications"]),
    "Education Equity": ("global", ["equity", "civil rights", "inclusion", "inclusive", "disadvantaged", "send"]),
    "Deep Learning": ("global", ["deep learning", "machine learning", "reinforcement learning", "transformer", "multimodal"]),
    "STEM": ("global", ["stem", "science education", "mathematics"]),
    "School Policy": ("global", ["independent schools", "public schools", "school reform", "school governance", "education reform"]),
    "School Funding": ("global", ["school funding", "education funding", "education budget", "student loans", "tuition"]),
    "AI in Education": ("global", ["ai in education", "educational ai", "intelligent tutoring", "learning analytics"]),
}

# 하위 호환: 기존 DOMAIN_LEXICON 및 패싯 맵 자동 생성
DOMAIN_LEXICON: dict[str, list[str]] = {k: v[1] for k, v in POLICY_ONTOLOGY.items()}
KEYWORD_FACET_MAP: dict[str, str] = {k: v[0] for k, v in POLICY_ONTOLOGY.items()}

# 한·영 교차 언어 개념 매핑 (국내-해외 정책 연결망 브리지 & 글로벌 비교 공용)
CROSS_LINGUAL_EQUIVALENTS: dict[str, str] = {
    "Higher Education": "대학",
    "Early Childhood": "영유아·보육",
    "Teacher Policy": "교원",
    "Skills & Vocational": "직업계고",
    "Student Assessment": "학력평가",
    "Education Equity": "교육격차",
    "Deep Learning": "AI",
    "AI in Education": "AI",
    "School Policy": "교육과정",
    "School Funding": "교육예산",
    "STEM": "수업혁신",
}

# 단일 패스 고속 매칭용 마스터 정규식 및 변형어 -> 대표명 역색인
_VARIANT_TO_CANONICAL: dict[str, str] = {}
_KO_VARIANTS: list[str] = []
_EN_VARIANTS: list[str] = []
for _canonical, _variants in DOMAIN_LEXICON.items():
    _VARIANT_TO_CANONICAL[_canonical.lower()] = _canonical
    for _v in _variants:
        _v_low = _v.lower()
        if _v_low not in _VARIANT_TO_CANONICAL:
            _VARIANT_TO_CANONICAL[_v_low] = _canonical
        if re.fullmatch(r"[a-z0-9\s\-&]+", _v_low):
            _EN_VARIANTS.append(_v_low)
        else:
            _KO_VARIANTS.append(_v_low)

# 최장 변형어 우선 매칭 (예: 'ai 디지털교과서'가 'ai'보다 먼저 매칭)
_KO_VARIANTS_SORTED = sorted(set(_KO_VARIANTS), key=len, reverse=True)
_EN_VARIANTS_SORTED = sorted(set(_EN_VARIANTS), key=len, reverse=True)
_KO_MASTER_RE = re.compile("|".join(re.escape(v) for v in _KO_VARIANTS_SORTED), re.IGNORECASE) if _KO_VARIANTS_SORTED else None
_EN_MASTER_RE = (
    re.compile(
        r"(?<![a-z0-9])(?:" + "|".join(re.escape(v) for v in _EN_VARIANTS_SORTED) + r")(?![a-z0-9])",
        re.IGNORECASE,
    )
    if _EN_VARIANTS_SORTED
    else None
)

# 12대 카테고리 메타 라벨 (워드클라우드/연결망에서 키워드 노드로 혼입 방지)
_CATEGORY_FALLBACK_LABELS = {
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
    "전체",
    "미분류",
}

# =============================================================================
# 3. 2계층 정책 복합명사 패턴 마이너 (사전 미등재 신규 정책명 자동 포착)
# =============================================================================
_LAW_SUFFIX_RE = re.compile(
    r"^[가-힣·]{2,14}(?:법|시행령|시행규칙|개정안|특별법|조례|법률안)$"
)
_FINANCE_SUFFIX_RE = re.compile(
    r"^[가-힣·]{2,12}(?:교부금|특별회계|바우처|장학금|지원금|장려금|보조금|기금|수당)$"
)
_PROGRAM_SUFFIX_RE = re.compile(
    r"^[가-힣A-Za-z0-9·]{2,14}(?:특구|학점제|등급제|전형|인증제|평가제|기본계획|종합계획|종합방안|지원사업|시범사업|선도학교|연구학교|중점학교|전담사|전담관|교육과정|플랫폼)$"
)

_COMPOUND_NOISE_PREFIXES = (
    "교육부", "교육청", "시도교육청", "지원청", "서울", "경기", "부산", "인천",
    "대구", "대전", "울산", "세종", "강원", "충북", "충남", "전북", "전남",
    "광주", "경북", "경남", "제주", "우리", "이번", "올해", "내년", "모든",
    "관련", "해당", "주요", "세부", "추진", "현장", "관내",
)


def classify_policy_compound_facet(token: str) -> str | None:
    """
    사전에 미등재된 한국어 복합명사가 명확한 정책·법령·재정·제도 패턴인지 판별하고
    해당 패싯('law' | 'finance' | 'program')을 반환합니다. 아니면 None.
    """
    if not token or len(token) < 3 or len(token) > 16:
        return None
    if token in KO_STOPWORDS or token.lower() in KO_STOPWORDS:
        return None
    if any(token.startswith(p) and len(token) <= len(p) + 2 for p in _COMPOUND_NOISE_PREFIXES):
        return None
    # 단독 일반명사("기본계획", "법안", "개정안", "특별법", "전형", "플랫폼")는 제외 — 구체 정책 결합어만 허용
    if token in {
        "기본계획", "종합계획", "종합방안", "개정안", "특별법", "시행령", "시행규칙",
        "법률안", "지원사업", "시범사업", "선도학교", "연구학교", "중점학교",
        "지원금", "보조금", "장려금", "플랫폼", "교육과정", "조례", "전형", "수당", "기금",
    }:
        return None
    if _LAW_SUFFIX_RE.match(token):
        return "law"
    if _FINANCE_SUFFIX_RE.match(token):
        return "finance"
    if _PROGRAM_SUFFIX_RE.match(token):
        return "program"
    return None


def get_keyword_facet(keyword: str) -> str:
    """키워드의 정책 패싯 ID('program'|'law'|'finance'|'issue'|'global'|'general')를 반환합니다."""
    if keyword in KEYWORD_FACET_MAP:
        return KEYWORD_FACET_MAP[keyword]
    inferred = classify_policy_compound_facet(keyword)
    if inferred:
        return inferred
    return "general"


# =============================================================================
# 4. 한국어 조사·접미 정제 & 비정책 불용어(행사·지명·인명·추상어·동사어간) 사전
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
    "위촉", "위촉식", "시상", "시상식", "개관", "출범", "체결", "협약", "업무협약", "방문",
    # 지나치게 범용적인 추상·메타 단어 (v3.5 대폭 확장)
    "교육", "학교", "학생", "지역", "전국", "우리", "아이", "미래", "시대", "변화",
    "역량", "성장", "예방", "문화", "혁신", "성과", "거점", "선발", "지침", "공청회",
    "청소년", "어린이", "아동", "가족", "민간", "바로", "이제", "본다", "생각", "실현",
    "쓰는", "이끄", "길을", "마쳐", "덜고", "배로", "넘어", "건강하게", "나누다",
    "공모", "공모전", "포럼", "캠프", "박람회", "축제", "대축제", "한마당", "전시회",
    "작품전시회", "아카데미", "놀이터", "발표회", "제작발표회", "학술회의", "학술회",
    "간담회", "설명회", "토론회", "심포지엄", "세미나", "경진대회", "우수사례",
    "소통의", "수강생", "도내", "첫해", "지원율", "교직원", "교실", "유아", "초등",
    "중등", "고등", "영어", "외국어", "글로벌", "독도", "안전", "과정", "규모", "생활",
    "성인", "밀착형", "양성", "발간", "채점", "소관", "로봇", "사이트", "일자리",
    "올해", "내년", "작년", "금년", "상반기", "하반기", "최근", "현재", "앞으로", "이번",
    "지난", "최대", "최소", "이상", "이하", "약", "총", "각", "및", "등", "수", "것",
    "더", "모두", "모든", "다양한", "새로운", "안전한", "행복한", "건강한", "따뜻한",
    "적극", "본격", "지속", "체계적", "효율적", "실질적", "전면", "단계", "시안",
    "묻고", "답하다", "묻다", "어떻게", "바뀌어야", "하나", "조건", "경고", "제안",
    "논의", "촉구", "통과", "추가", "집계", "증액", "투입", "상승", "하락", "중단",
    "종료", "선임", "수상", "예정", "가능", "불가", "적용", "검증", "신설", "대응",
    "피해", "사태", "우려", "논란", "전망", "변수", "상위권", "최다", "톱5", "제시",
    "개발", "년간", "맞아", "학년", "등급", "개교", "선도", "인증", "인증기관",
    "열다", "있다", "없다", "한다", "된다", "했다", "있는", "하는", "되는", "있습니다",
    "없습니다", "합니다", "입니다", "강화합니다", "제공합니다", "확인하실", "열람하실",
    # 한국어 동사 어간/관형형 및 일반 보도 노이즈 정제
    "잇는", "만든다", "만드", "읽는", "나선다", "함께하", "키우", "쉽고", "찾아가",
    "더하기", "모색", "모색하", "지적", "최고", "첨부", "사용", "공개", "연속", "확보",
    "이야기", "도전", "관계부처합동", "표창", "추석", "동행", "대한민국",
    "공동", "부담", "tv", "중부매일", "교육행정·재정·자치", "곳으", "간다", "만들어",
    "유초등교육", "지역사회", "미래학교", "교육박람회", "학생대표", "부산중앙도서관",
    "경기도교육청미디어교육센터", "인천교육정책연구", "라스", "비장애", "회계컨설팅",
    # 단독 지명(메타 지역 필터와 중복) & 주요 인물명 잡음
    "서울", "경기", "인천", "부산", "대구", "대전", "울산", "세종", "강원",
    "충북", "충남", "전북", "전남", "광주", "경북", "경남", "제주", "한국", "국내", "해외",
    "수도권", "비수도권", "안민석", "도성훈", "정근식", "임태희", "조희연", "이주호",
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
    "american", "british", "japanese", "korean", "european", "asian",
    "japan", "finland", "canada", "thai", "ontario", "estonia", "australia",
    "singapore", "korea", "million", "billion", "percent", "record", "below",
    "above", "lows", "highs", "rise", "falling", "efforts", "claims", "reaches",
    "agreement", "condemns", "further", "hurts", "prioritizing", "dismantle",
    "dismantling", "agency", "abandon", "return", "errors", "possible", "material",
    "change", "let", "drive", "hits", "hit", "expands", "cabinet", "administration",
    "council", "office", "center", "centre", "institute", "research", "limited",
    "fund", "scores", "performance", "action", "future", "today", "first", "next",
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
    r"^[가-힣]+(?:시|도|광역시|특별시|특별자치시|특별자치도)?교육(?:청|지원청|원|소식|감|연수원|연구원)$"
)
KO_VERB_ENDING_RE = re.compile(
    r"(?:합니다|입니다|습니다|됩니다|봅니다|줍니다|드립니다|바랍니다|하다|한다|했다|된다|됐다|있다|없다|않다|이다|하며|하고|하여|하는|되는|적인|으로|에서|까지|부터|하실|는다|선다|든다|본다|쓰는|이끄|마쳐|덜고|넘어|함께하|찾아가|모색하|하게)$"
)
EVENT_SUFFIX_RE = re.compile(
    r"(?:포럼|캠프|박람회|축제|한마당|전시회|시상식|위촉식|공모전|경진대회|발표회|놀이터|아카데미|콘서트|페스티벌|간담회|설명회|토론회|학술대회|학술회의|도서관|미디어교육센터)$"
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
    if EVENT_SUFFIX_RE.search(token):
        return False
    if re.search(r"(?:일보|신문|뉴스|투데이|저널|타임즈|타임스|경제|방송|통신|미디어|매일)$", token) and token not in ("개인미디어",):
        return False
    return True


def _sanitize_stored_keywords(raw_stored_kw: str, keyword_mode: str = "policy") -> list[str]:
    """
    DB에 저장된 키워드 문자열에서 최신 정책 온톨로지·불용어 기준으로 실시간 정제합니다.
    - keyword_mode='policy'(기본): 온톨로지 등재 정책 용어 또는 정책 복합명사 패턴만 통과
    - keyword_mode='broad': 정제된 일반 현안 명사까지 허용
    """
    if not raw_stored_kw:
        return []
    if any(bad in raw_stored_kw for bad in ("게시물입니다", "강화합니다", "직장어린이집")):
        return []
    cleaned: list[str] = []
    seen: set[str] = set()
    strict_policy = (keyword_mode or "policy").lower() != "broad"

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
                if strict_policy:
                    if classify_policy_compound_facet(kw) is None:
                        continue
                    canonical = kw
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
    attachment_text: str = "",
    keyword_mode: str = "policy",
    allow_category_fallback: bool = True,
) -> list[str]:
    """
    단일 교육정책 문서(제목 + 웹 본문 + 첨부 공문서 본문)에서 정책 중심 핵심 키워드를 추출합니다.
    1) 보일러플레이트·언론사 꼬리표 정제
    2) 5대 패싯 정책 온톨로지 단일 패스 고속 매칭 (제목 3.5x, 본문 1.4x, 첨부 공문서 1.2x)
    3) 2계층 정책 복합명사 패턴 마이너 (법령·교부금·특구·전형·기본계획 등 사전 미등재 정책명 포착)
    4) keyword_mode='broad'인 경우에만 엄격 필터링된 일반 명사 보조 추출
    """
    clean_title = clean_policy_text(title or "")
    clean_body = clean_policy_text((content or "")[:3000])
    clean_att = clean_policy_text((attachment_text or "")[:3000])
    if clean_title and clean_body.startswith(clean_title):
        clean_body = clean_body[len(clean_title):].strip()

    scores: dict[str, float] = defaultdict(float)
    matched_canonicals: set[str] = set()

    # 1계층: 단일 패스 교육정책 패싯 온톨로지 매칭
    def _scan_ontology(text_val: str) -> set[str]:
        found: set[str] = set()
        if not text_val:
            return found
        if _KO_MASTER_RE is not None:
            for m in _KO_MASTER_RE.finditer(text_val):
                c = _VARIANT_TO_CANONICAL.get(m.group(0).lower())
                if c:
                    found.add(c)
        if _EN_MASTER_RE is not None:
            for m in _EN_MASTER_RE.finditer(text_val):
                c = _VARIANT_TO_CANONICAL.get(m.group(0).lower())
                if c:
                    found.add(c)
        return found

    title_hits = _scan_ontology(clean_title)
    body_hits = _scan_ontology(clean_body)
    att_hits = _scan_ontology(clean_att)
    for canonical in title_hits | body_hits | att_hits:
        weight = (
            (3.5 if canonical in title_hits else 0.0)
            + (1.4 if canonical in body_hits else 0.0)
            + (1.2 if canonical in att_hits else 0.0)
        )
        scores[canonical] = max(scores[canonical], weight)
        matched_canonicals.add(canonical)

    # 구체 정책 용어 우선 (예: 'AI 디지털교과서' 매칭 시 가점)
    if "AI 디지털교과서" in matched_canonicals:
        scores["AI 디지털교과서"] += 0.4

    strict_policy = (keyword_mode or "policy").lower() != "broad"
    is_en_doc = (lang or "ko").lower() != "ko" and not re.search(r"[가-힣]", clean_title)

    # 2계층: 정책 복합명사 패턴 마이너 (policy/broad 공통) + 일반 명사 보조 추출 (broad 전용)
    if not is_en_doc:
        field_specs = ((clean_title, 2.2), (clean_body, 0.7), (clean_att, 0.6))
        for src_text, base_w in field_specs:
            if not src_text:
                continue
            raw_tokens = re.findall(r"[가-힣·]{2,16}|[A-Z]{2,6}[0-9]*", src_text)
            seen_in_field: set[str] = set()
            for raw in raw_tokens:
                tok_raw = raw.strip("·")
                if not tok_raw:
                    continue
                if tok_raw.isupper() and tok_raw.isascii():
                    mapped = _VARIANT_TO_CANONICAL.get(tok_raw.lower())
                    if mapped:
                        if mapped not in matched_canonicals:
                            scores[mapped] += base_w
                            matched_canonicals.add(mapped)
                        continue
                    if strict_policy or tok_raw.lower() in EN_STOPWORDS or tok_raw.lower() in KO_STOPWORDS:
                        continue
                    tok = tok_raw
                else:
                    tok = _strip_korean_particle(tok_raw)
                    mapped = _VARIANT_TO_CANONICAL.get(tok.lower())
                    if mapped:
                        if mapped not in matched_canonicals:
                            scores[mapped] += base_w
                            matched_canonicals.add(mapped)
                        continue

                    compound_facet = classify_policy_compound_facet(tok)
                    if compound_facet is not None:
                        if any(tok != c and tok in c for c in matched_canonicals):
                            continue
                        if tok not in seen_in_field:
                            scores[tok] += base_w * 1.15
                            seen_in_field.add(tok)
                        continue

                    if strict_policy:
                        continue
                    if not _is_valid_general_token(tok, is_english=False):
                        continue

                if any(tok != c and tok in c for c in matched_canonicals):
                    continue
                if tok not in seen_in_field:
                    scores[tok] += base_w
                    seen_in_field.add(tok)
                elif base_w < 1.0:
                    scores[tok] += 0.2
    elif not strict_policy:
        for src_text, base_w in ((clean_title, 1.8), (clean_body, 0.45), (clean_att, 0.35)):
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
        key=lambda kv: (
            -round(kv[1], 3),
            0 if kv[0] in DOMAIN_LEXICON else (1 if classify_policy_compound_facet(kv[0]) else 2),
            kv[0],
        ),
    )
    selected = [kw for kw, _ in ranked[:max_keywords]]

    if not selected and allow_category_fallback and category and category not in ("전체", "미분류"):
        selected = [category]

    return selected


def export_taxonomy_payload() -> dict[str, Any]:
    """정적 배포(GitHub Pages)의 staticApi.js가 백엔드와 동일한 정책 사전을 공유하도록 JSON 구조를 반환합니다."""
    return {
        "facets": POLICY_FACETS,
        "facet_labels": FACET_LABEL_MAP,
        "keyword_facets": KEYWORD_FACET_MAP,
        "variant_to_canonical": _VARIANT_TO_CANONICAL,
        "cross_lingual_equivalents": CROSS_LINGUAL_EQUIVALENTS,
        "ko_stopwords": sorted(KO_STOPWORDS),
        "en_stopwords": sorted(EN_STOPWORDS),
    }


# =============================================================================
# 5. 결정론적 커뮤니티(의제 클러스터) 탐지 — 가중 레이블 전파 + 연결 성분 보정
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

    connected_cap = max(1, max_clusters - (1 if isolated else 0))
    for idx, members in enumerate(sorted_groups[:connected_cap]):
        cid = idx
        for m in members:
            cluster_map[m] = cid
            cat_to_cluster[node_categories.get(m, "초중등교육")][cid] += node_counts.get(m, 1)

    fallback_cid = min(len(sorted_groups), max_clusters - 1) if sorted_groups else 0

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
# 6. 전체 코퍼스 정책 키워드 워드클라우드 · 연결망 · 인사이트 종합 분석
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


def _doc_policy_importance_weight(doc_type: str, impact_level: str) -> float:
    """행사·홍보성 보도자료(LOW)보다 입법·국책연구·주요 정책(HIGH) 키워드의 가중치를 높입니다."""
    w = 1.0
    if impact_level == "HIGH":
        w *= 1.35
    elif impact_level == "LOW":
        w *= 0.55
    if doc_type in ("legislation", "research"):
        w *= 1.25
    elif doc_type == "academic":
        w *= 1.1
    return w


def analyze_keyword_landscape(
    documents: Iterable[Any],
    top_n: int = 45,
    min_edge: int = 2,
    max_edges: int | None = None,
    include_docs: bool = False,
    keyword_mode: str = "policy",
    facet: str | None = None,
) -> dict[str, Any]:
    """
    주어진 정책 문서 집합으로부터:
    1) 정책 중심 키워드 추출(제목+웹본문+첨부공문서) & 5대 패싯 분류 & 정책 가중 TF-IDF 워드클라우드
    2) 키워드 동시출현 연결망 (노드, 엣지 + PMI, 중심성, 브리지 점수, 시간 메타, 의제 클러스터)
    3) 선택적 정책 문서 하이브리드 노드/엣지 (Obsidian 노트+태그 모드)
    4) 사실 기반 정책 인사이트 요약 (핵심 시그널, 패싯/분야/유형/지역/시계열 분포, 급상승 의제)
    을 생성합니다.
    """
    mode = "broad" if (keyword_mode or "policy").lower() == "broad" else "policy"
    active_facet = facet if (facet and facet in FACET_LABEL_MAP) else "all"

    docs = list(documents)
    total_docs = len(docs)

    if total_docs == 0:
        return {
            "total_docs": 0,
            "korean_count": 0,
            "global_count": 0,
            "high_impact_count": 0,
            "unique_keyword_count": 0,
            "keyword_mode": mode,
            "active_facet": active_facet,
            "facets": POLICY_FACETS,
            "facet_distribution": [],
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
    kw_policy_weight_sum: dict[str, float] = defaultdict(float)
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
        attachment_text = _doc_attr(doc, "attachment_text") or ""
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
        url = _doc_attr(doc, "canonical_url") or _doc_attr(doc, "url") or ""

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
        stored_clean = _sanitize_stored_keywords(raw_stored_kw, keyword_mode=mode)
        # 본문/첨부 기반 최신 정책 추출로 보강 (구버전 잡음 키워드 대체 및 첨부 공문서 반영)
        extracted_live = extract_policy_keywords(
            raw_title,
            content=content,
            category=category,
            lang=lang,
            max_keywords=6,
            attachment_text=attachment_text,
            keyword_mode=mode,
            allow_category_fallback=False,
        )
        # 명시적 저장 정책 키워드 + 라이브 추출 정책 키워드 통합 (카테고리 메타 라벨 제외)
        merged_kws: list[str] = []
        for k in stored_clean + extracted_live:
            if k not in merged_kws and k not in _CATEGORY_FALLBACK_LABELS:
                merged_kws.append(k)
            if len(merged_kws) >= 6:
                break
        kws = merged_kws
        doc_keywords_map[doc_id] = kws

        doc_imp_w = _doc_policy_importance_weight(doc_type, impact)
        is_recent = pub_naive is not None and pub_naive >= recent_14d_cutoff
        is_recent_7d = pub_naive is not None and pub_naive >= recent_7d_cutoff
        is_baseline_28d = pub_naive is not None and baseline_35d_cutoff <= pub_naive < recent_7d_cutoff
        day_bucket = None
        if pub_naive is not None:
            age_days = max(0, (anchor_dt - pub_naive).days)
            if age_days < 28:
                day_bucket = 6 - min(6, age_days // 4)

        for kw in kws:
            kw_doc_ids[kw].append(doc_id)
            kw_policy_weight_sum[kw] += doc_imp_w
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

    # 패싯별 분포 사전 집계 (필터 적용 전 전체 키워드 기준)
    facet_kw_counts: Counter[str] = Counter()
    facet_doc_sets: dict[str, set[int]] = defaultdict(set)
    for kw, dids in kw_doc_ids.items():
        f_id = get_keyword_facet(kw)
        facet_kw_counts[f_id] += 1
        facet_doc_sets[f_id].update(dids)

    facet_distribution = [
        {
            "id": f["id"],
            "label": f["label"],
            "desc": f["desc"],
            "keyword_count": facet_kw_counts.get(f["id"], 0),
            "doc_count": len(facet_doc_sets.get(f["id"], set())),
            "count": len(facet_doc_sets.get(f["id"], set())),
        }
        for f in POLICY_FACETS
    ]

    # 상위 top_n 키워드 선정 (정책 중요도 가중 문서 빈도 + TF-IDF + 온톨로지 부스트)
    scored_keywords = []
    for kw, dids in kw_doc_ids.items():
        f_id = get_keyword_facet(kw)
        if active_facet != "all" and f_id != active_facet:
            continue
        df = len(dids)
        # broad 모드에서 단 1회만 등장한 일반어는 노이즈 방지를 위해 총 문서 30건 이상일 때 하향/필터
        is_policy = kw in DOMAIN_LEXICON or classify_policy_compound_facet(kw) is not None
        if mode == "broad" and not is_policy and total_docs >= 30 and df < 2:
            continue
        idf = math.log((total_docs + 1.0) / (df + 1.0)) + 1.0
        domain_boost = 1.3 if kw in DOMAIN_LEXICON else (1.15 if is_policy else 0.78)
        policy_w = round(kw_policy_weight_sum.get(kw, float(df)), 2)
        tfidf = round(policy_w * idf * domain_boost, 2)
        scored_keywords.append((kw, df, tfidf, policy_w, f_id, is_policy))

    scored_keywords.sort(key=lambda x: (-x[1], -x[2], 0 if x[5] else 1, x[0]))
    effective_top_n = max(8, min(top_n, 200))
    effective_max_edges = max_edges if max_edges is not None else min(380, max(120, effective_top_n * 3))
    top_entries = scored_keywords[:effective_top_n]
    top_set = {kw for kw, _, _, _, _, _ in top_entries}
    node_counts = {kw: df for kw, df, _, _, _, _ in top_entries}
    node_dom_cats = {
        kw: (kw_category_counts[kw].most_common(1)[0][0] if kw_category_counts[kw] else "초중등교육")
        for kw, _, _, _, _, _ in top_entries
    }

    # 동시출현 엣지 필터링 + PMI(점별 상호정보량) 결합 강도 계산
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
            cu = node_counts[u]
            cv = node_counts[v]
            union_size = cu + cv - w
            jaccard = round(w / union_size, 3) if union_size > 0 else 0.0
            # PMI: log2(P(u,v) / (P(u)P(v))) — 범용 허브 편향을 보정하는 정책 결합 특이도
            expected = (cu * cv) / max(1.0, float(total_docs))
            pmi = round(max(0.0, math.log2((w + 0.25) / (expected + 0.25))), 2)
            p_dates = pair_dates.get((u, v), [])
            result.append({
                "id": f"{u}__{v}",
                "source": u,
                "target": v,
                "weight": w,
                "strength": jaccard,
                "pmi": pmi,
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

    raw_edges.sort(key=lambda e: (-e["weight"], -e["strength"], -e["pmi"], e["source"], e["target"]))
    edges = raw_edges[:effective_max_edges]

    # 한·영 교차 언어 온톨로지 브리지 엣지 자동 보강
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
                "pmi": 2.5,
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

    node_id_list = [kw for kw, _, _, _, _, _ in top_entries]
    cluster_map = _detect_communities(node_id_list, edges, node_counts, node_dom_cats, max_clusters=6)

    nodes: list[dict[str, Any]] = []
    wordcloud: list[dict[str, Any]] = []

    for kw, df, tfidf, policy_w, f_id, is_policy in top_entries:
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
            "policy_weight": policy_w,
            "facet": f_id,
            "facet_label": FACET_LABEL_MAP.get(f_id, "일반 현안"),
            "is_policy_term": is_policy,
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
            "policy_weight": policy_w,
            "facet": f_id,
            "facet_label": node_obj["facet_label"],
            "is_policy_term": is_policy,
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

    # 클러스터 요약 (규모 순 ID 재정렬)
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

    # 타 클러스터 간 교량(Bridge) 점수 산정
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

    # 선택적 정책 문서 하이브리드 노드/엣지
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
    # 7. 사실 기반 정책 인사이트 브리핑 자동 합성
    # =========================================================================
    top_kw = nodes[0] if nodes else None
    top_hubs = sorted(nodes, key=lambda x: (-x["centrality"], -x["degree"], -x["count"]))[:5]
    top_hub = top_hubs[0] if top_hubs else None
    top_cat = category_distribution[0] if category_distribution else None
    non_bridge_edges = [e for e in edges if e.get("edge_type") != "cross_lingual"]
    top_edge = (
        max(non_bridge_edges, key=lambda e: (e["weight"] * (1.0 + e.get("pmi", 0.0) * 0.2), e["strength"]))
        if non_bridge_edges
        else (edges[0] if edges else None)
    )
    top_cluster = clusters[0] if clusters else None

    if top_kw and top_cat:
        if top_hub and top_hub["label"] != top_kw["label"] and top_hub["degree"] > 0:
            headline = (
                f"총 {total_docs}건 중 '{top_cat['name']}'({top_cat['share']}%) 분야가 가장 많고, "
                f"정책 핵심어 '{top_kw['label']}'({top_kw['count']}건)과 '{top_hub['label']}' 의제가 두드러집니다."
            )
        else:
            p = _korean_subject_particle(top_kw["label"])
            headline = (
                f"총 {total_docs}건 중 '{top_cat['name']}'({top_cat['share']}%) 분야가 가장 많고, "
                f"정책 핵심어 '{top_kw['label']}'({top_kw['count']}건){p} 가장 활발히 다뤄졌습니다."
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
            "badge": f"최다 {top_kw['facet_label']}",
            "title": f"'{top_kw['label']}' 의제 집중 ({top_kw['count']}건 · {top_kw['share']}%)",
            "summary": (
                f"수집 정책 중 '{top_kw['label']}'{p} 가장 빈번히 포착되었으며, "
                + (f"[{rel_str}] 정책어와 밀접하게 연계되어 논의됩니다." if rel_str else f"'{top_kw['category']}' 분야에서 집중적으로 등장합니다.")
            ),
            "metric": f"{top_kw['count']}건",
            "related_keywords": [top_kw["label"]] + [r["keyword"] for r in top_kw["related"][:3]],
            "doc_ids": top_kw["doc_ids"][:10],
        })

    if top_edge:
        signals.append({
            "id": "sig_strongest_pair",
            "type": "hub",
            "badge": "최강 정책 연결축",
            "title": f"'{top_edge['source']} ↔ {top_edge['target']}' 동시출현",
            "summary": (
                f"두 정책 의제가 {top_edge['weight']}건의 문서에서 함께 등장(결합도 {int(top_edge['strength'] * 100)}%, PMI {top_edge.get('pmi', 0):.1f})하며 "
                f"연결망 내 핵심 정책 연계축을 형성했습니다."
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
                f"동시출현 연결망에서 {top_cluster['keyword_count']}개 정책 키워드가 하나의 의제군으로 군집화되었으며 "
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
            "facet": n["facet"],
            "facet_label": n["facet_label"],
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
        "keyword_mode": mode,
        "active_facet": active_facet,
        "facets": POLICY_FACETS,
        "facet_distribution": facet_distribution,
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
