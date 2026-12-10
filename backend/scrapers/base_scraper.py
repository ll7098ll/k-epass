import datetime
import random

class BaseScraper:
    """
    모든 수집기의 공통 기반 클래스.

    데이터 진위 원칙:
    - 실제 수집에 실패하면 반드시 빈 리스트([])를 반환한다.
    - Mock 데이터는 mock_mode=True(명시적 시연/테스트)일 때만 반환한다.
      실패를 Mock 데이터로 메우면 허구 보도자료가 운영 DB에 저장되기 때문이다.
    """
    def __init__(self, source_name: str, base_url: str, mock_key: str = None):
        self.source_name = source_name
        self.base_url = base_url
        # Mock 라이브러리 조회 키 (표시명과 다를 수 있음. 예: "미국 교육부 (ED)" -> "US ED")
        self.mock_key = mock_key or source_name

    def fail(self, reason: str) -> list[dict]:
        """수집 실패를 기록하고 빈 결과를 반환한다. (Mock 대체 금지)"""
        print(f"[{type(self).__name__}] {self.source_name} 수집 실패: {reason} -> 0건 반환")
        return []

    def fetch_latest(self) -> list[dict]:
        """
        최신 보도자료/뉴스 목록을 수집하여 공통 포맷으로 반환하는 추상 메소드
        반환 포맷 예시:
        [
            {
                "title": "...",
                "content": "...",
                "url": "...",
                "published_at": datetime.datetime.now(),
                "lang": "ko"
            }
        ]
        """
        raise NotImplementedError

    def get_mock_data(self) -> list[dict]:
        """
        테스트 및 시연용 Mock 데이터 제공
        """
        now = datetime.datetime.now()
        
        # 소스별 모의 데이터 정의
        mock_library = {
            "교육부": [
                {
                    "title": "2028학년도 대입 개편에 따른 고교 교실 수업 혁신 방안 발표",
                    "content": "교육부(부총리 겸 교육부장관 이주호)는 2028학년도 대학입시제도 개편에 발맞추어, 고등학교 교실 수업을 학생 참여형 및 탐구형으로 혁신하는 종합 방안을 발표하였다. 이번 방안에 따르면 고교 내신 5등급제 도입과 융합선택과목의 성취평가제 적용에 따라 주입식 암기 교육에서 벗어나 토론, 논술 및 프로젝트형 수업이 확대된다. 인공지능(AI) 디지털교과서를 활용한 맞춤형 개별 학습도 본격 지원할 예정이다.",
                    "url": "https://www.moe.go.kr/board/view.do?boardSeq=12345",
                    "published_at": now - datetime.timedelta(days=1),
                    "lang": "ko"
                },
                {
                    "title": "초등 늘봄학교 전국 확대 시행 1학기 성과 분석 결과 발표",
                    "content": "교육부는 전국 초등학교에서 시행 중인 늘봄학교의 1학기 운영 성과를 분석한 결과, 참여 학생의 만족도가 92%에 달했으며 학부모의 양육 부담이 크게 감소했다고 밝혔다. 특히 초1 학생을 대상으로 제공된 맞춤형 예체능, AI 코딩 프로그램이 긍정적인 반응을 얻었다. 교육부는 2학기부터 2학년으로 대상을 전면 확대하고 시도교육청과 협력하여 전담 인력 배치를 완료할 예정이다.",
                    "url": "https://www.moe.go.kr/board/view.do?boardSeq=12346",
                    "published_at": now - datetime.timedelta(days=2),
                    "lang": "ko"
                }
            ],
            "서울시교육청": [
                {
                    "title": "서울시교육청, 인공지능(AI) 리터러시 함양 위한 학생 맞춤형 캠프 운영",
                    "content": "서울특별시교육청(교육감 조희연)은 여름방학을 맞아 관내 초·중학생을 대상으로 '2026 AI 리터러시 융합 캠프'를 개최한다고 밝혔다. 이번 캠프는 생성형 AI를 올바르게 활용하는 방법과 AI 윤리 교육, 그리고 실제로 간단한 생성형 AI 앱을 구현해보는 실습 위주로 구성되어 학생들의 디지털 기초 역량을 기를 예정이다.",
                    "url": "https://sen.go.kr/sen/board/view.do?boardSeq=54321",
                    "published_at": now - datetime.timedelta(hours=5),
                    "lang": "ko"
                }
            ],
            "경기도교육청": [
                {
                    "title": "경기도교육청, 교권 보호를 위한 '법률지원 시스템' 강화 운영",
                    "content": "경기도교육청은 교육활동 침해 예방 및 교원의 안정적인 교육활동 전념을 위해 전담 변호사 지원을 확대하는 '교권 수호 법률 핫라인' 서비스를 본격 가동한다. 무분별한 아동학대 신고로부터 교원을 신속히 보호하기 위해 조사 단계부터 변호사가 밀착 지원하며 전담 대응팀을 교육지원청별로 설치한다.",
                    "url": "https://goe.go.kr/board/view.do?boardSeq=98765",
                    "published_at": now - datetime.timedelta(hours=12),
                    "lang": "ko"
                }
            ],
            "US ED": [
                {
                    "title": "U.S. Department of Education Announces New Initiatives to Protect Student Data Privacy in AI Tools",
                    "content": "Today, the U.S. Department of Education announced a new set of guidelines and grants aimed at helping school districts secure student data when integrating artificial intelligence (AI) educational technologies. The agency emphasized that while AI tools can customize learning paths, they must comply with FERPA regulations to protect minors from commercial data harvesting and algorithmic bias.",
                    "url": "https://www.ed.gov/news/press-releases/ai-privacy-2026",
                    "published_at": now - datetime.timedelta(days=1),
                    "lang": "en"
                }
            ],
            "UK DfE": [
                {
                    "title": "Department for Education Unveils Plan to Enhance Digital Literacy and Cybersecurity in Schools",
                    "content": "The UK Department for Education (DfE) has launched a UK-wide strategy to boost digital literacy skills and fortify cybersecurity defenses across primary and secondary schools. With a budget of 50 million pounds, schools will receive upgraded infrastructure, curriculum guidelines for safe social media use, and specialized training for educators to identify online manipulation.",
                    "url": "https://www.gov.uk/government/news/digital-literacy-cybersecurity-schools",
                    "published_at": now - datetime.timedelta(days=2),
                    "lang": "en"
                }
            ],
            "OECD Education": [
                {
                    "title": "OECD PISA 2026 Focus Area: Collaborative Problem Solving in Digital Environments",
                    "content": "The Organisation for Economic Co-operation and Development (OECD) has released a preliminary framework for the upcoming PISA 2026 assessment. The assessment will heavily focus on how students collaborate to solve complex, simulated real-world problems using digital tools. This aims to measure global preparedness for the future hybrid workforce and cross-border digital teamwork.",
                    "url": "https://www.oecd.org/education/pisa-2026-framework",
                    "published_at": now - datetime.timedelta(days=3),
                    "lang": "en"
                }
            ]
        }
        
        items = mock_library.get(self.mock_key, [])
        # 시연용 데이터임을 명시 (파이프라인에서 is_sample 플래그로 저장)
        return [{**item, "is_sample": True} for item in items]
