import os
import datetime
from agents.agent_factory import get_generative_model, DEFAULT_GEMINI_MODEL

class ReportAgent:
    def __init__(self, api_key: str = None, model_name: str = DEFAULT_GEMINI_MODEL):
        self.api_key = api_key
        self.model_name = model_name

    def generate_report(
        self,
        documents: list,
        theme: str = "전체 종합",
        api_key: str = None,
        model_name: str = None
    ) -> str:
        """
        수집된 최신 교육정책 문서를 종합하여,
        국가 교육 씽크탱크 수준의 심층 '전략 교육정책 인텔리전스 리포트'를 생성합니다.
        """
        if not documents:
            return f"# [{theme} 교육정책 인텔리전스 리포트]\n\n수집된 최신 정책 데이터가 존재하지 않습니다."

        active_key = api_key or self.api_key
        active_model_name = model_name or self.model_name

        model, resolved_model = get_generative_model(active_key, active_model_name)

        if not model:
            return self._mock_report(documents, theme)

        # 문서 세부 내용 요약 구성
        doc_details = []
        for idx, doc in enumerate(documents[:25]):  # 최대 25개 주요 문서 분석
            title = getattr(doc, 'translated_title', None) or getattr(doc, 'title', '')
            content = getattr(doc, 'translated_content', None) or getattr(doc, 'content', '')
            source = getattr(doc, 'source_name', '출처 미상')
            category = getattr(doc, 'category', '미분류')
            region = getattr(doc, 'region', '전국')
            school_lvl = getattr(doc, 'school_level', '전체')
            doc_details.append(
                f"[{idx+1}] 기관: {source} ({region}) | 분야: {category} | 학교급: {school_lvl}\n"
                f"제목: {title}\n요약/내용: {content[:300]}...\n"
            )

        input_docs_str = "\n---\n".join(doc_details)
        today_str = datetime.date.today().strftime('%Y년 %m월 %d일')

        prompt = f"""
당신은 대한민국 교육부 및 국책 교육연구기관(한국교육개발원 등)의 수석 정책연구관입니다.
수집된 최신 교육정책 보도자료 및 공문서 자료를 토대로, 정책 입안자 및 행정 실무자가 즉시 활용할 수 있는 정형화된 **[교육정책 동향 및 이슈 종합 분석 보고서]**를 작성하십시오.

■ 분석 테마: {theme}
■ 보고 일자: {today_str}

■ 수집된 정책 자료:
{input_docs_str}

■ 작성 지침:
1. 문체: 대한민국 정부 공문서 및 정책기획보고서 표준 개조식 문체(종결어미 '~추진함', '~계획임', '~판단됨', '~필요함' 등)를 엄격히 준수할 것. 감정적이거나 과장된 미사여구, 외국계 컨설팅 수사는 일체 배제할 것.
2. 부호 체계: 대항목(Ⅰ, Ⅱ, Ⅲ, Ⅳ), 중항목(■), 소항목(○), 세부내용(-), 참고(※) 부호 체계를 일관되게 적용할 것.
3. 마크다운 형식: 아래의 4대 챕터 양식을 반드시 준수하여 작성할 것.

# [교육정책 동향 및 이슈 종합 분석 보고서] ({today_str})

## Ⅰ. 정책 환경 및 거시 아젠다 분석
■ 정책 추진 배경 및 총괄 기조
○ 주요 현안 및 핵심 추진 축 요약
■ 주요 아젠다별 비교 분석표
| 핵심 아젠다 | 정부 및 교육청 주요 추진 기조 | 현장 쟁점 및 파급 영향 |
| :--- | :--- | :--- |
(수집 문서 기반 3개 주요 아젠다 행 작성)

## Ⅱ. 중앙 및 시도교육청별 정책 추진 현황
■ 중앙(교육부) 및 지역 교육청별 주요 추진 사업 비교
○ 수도권 및 비수도권 간 정책 집중도 및 추진 격차 분석
(수집된 문서들의 기관별 구체적 사업 사례 명시)

## Ⅲ. 국외 주요국 유사 정책 및 시사점
■ 해외 선진 교육기관(미국, 영국, OECD 등) 정책 동향
○ 글로벌 정책 사례와 국내 추진 과제 간 비교
○ 국내 정책 수립 시 고려사항 및 리스크 예방책

## Ⅳ. 현장 파급효과 및 단계별 정책 제언
■ 단기 실행 과제 (1~3개월 내)
- 2~3개 실행 과제 개조식 서술
■ 중장기 제도 정비 과제 (6개월~1년 이상)
- 2~3개 법령·예산 제도화 과제 개조식 서술
"""

        try:
            response = model.generate_content(prompt)
            if response and response.text:
                return response.text
            return self._mock_report(documents, theme)
        except Exception as e:
            print(f"[ReportAgent] LLM generation error with model {resolved_model}: {e}. Falling back to Official Mock Report.")
            return self._mock_report(documents, theme)

    def _mock_report(self, documents: list, theme: str = "전체 종합") -> str:
        today_str = datetime.date.today().strftime('%Y년 %m월 %d일')

        domestic_items = []
        international_items = []

        for doc in documents:
            title = getattr(doc, 'translated_title', None) or getattr(doc, 'title', '')
            source = getattr(doc, 'source_name', '')
            content = getattr(doc, 'translated_content', None) or getattr(doc, 'content', '')
            region = getattr(doc, 'region', '')

            snippet = f"  - [{source} / {region}] {title}: {content[:130]}..."
            if region.startswith("해외") or region.startswith("국제기구") or getattr(doc, 'lang', 'ko') != 'ko':
                international_items.append(snippet)
            else:
                domestic_items.append(snippet)

        domestic_str = "\n".join(domestic_items[:6]) if domestic_items else "  - 최신 국내 정책 보도자료 분석 진행 중"
        international_str = "\n".join(international_items[:4]) if international_items else "  - 최신 국외 교육 정책 자료 분석 진행 중"

        report_md = f"""# [교육정책 동향 및 이슈 종합 분석 보고서] ({today_str})

## Ⅰ. 정책 환경 및 거시 아젠다 분석
■ 정책 추진 배경 및 총괄 기조
○ 미래 사회 대비 공교육 책임성 강화 및 교육 격차 해소를 위한 다각적 정책 전환 가속화
○ 초등 단계 공교육 책임 돌봄, 지능정보사회 대비 디지털 역량 강화, 안전한 교육활동 보호 중심 개편 지속

■ 주요 아젠다별 비교 분석표
| 핵심 아젠다 | 정부 및 교육청 주요 추진 기조 | 현장 쟁점 및 파급 영향 |
| :--- | :--- | :--- |
| **디지털·인공지능 교육** | 교원 연수 내실화, 미래형 교육과정 연계 및 인프라 구축 | 학교 현장 기기 관리 부담 및 개인정보 보호 규정 정비 (중요도: 상) |
| **공교육 책임 돌봄** | 늘봄학교 운영 단계적 확대 및 지역 거점형 돌봄 체계 구축 | 전담 행정인력 배치 안정성 및 학교 유휴공간 확보 (중요도: 중) |
| **교육활동 및 교권 보호** | 교권 전담 법률지원단 운영, 악성 민원 단일 대응창구 개설 | 분쟁 발생 시 신속 지원 체계 실효성 확보 (중요도: 상) |

---

## Ⅱ. 중앙 및 시도교육청별 정책 추진 현황
■ 교육부 중앙 및 16개 시도교육청 주요 추진 사업
○ 수도권 교육청(서울·경기·인천)을 중심으로 교원 심리·법률 원스톱 지원 및 미래형 학교 공간 재구조화 선도적 추진
○ 지방 교육청의 경우 지역 특성을 고려한 거점형 늘봄센터 모델 구축 및 기초학력 보장 체계 마련에 집중

■ 수집 보도자료 기반 세부 추진 사업 현황
{domestic_str}

---

## Ⅲ. 국외 주요국 유사 정책 및 시사점
■ 해외 주요국 교육정책 동향
{international_str}

■ 국내 정책 시사점
○ **미국 연방교육부(ED) 데이터 거버넌스**: 학교 현장 에듀테크 적용 시 학생 개인정보 유출 방지를 위한 엄격한 가이드라인 준용 필요
○ **영국 교육부(DfE) 사이버 안전 지원**: 단순 인프라 보급을 넘어 안전한 디지털 환경 이용 교육과 사전 예방 프로토콜 선제 수립 권고

---

## Ⅳ. 현장 파급효과 및 단계별 정책 제언
■ 단기 실행 과제 (1~3개월 내)
- 단위 학교별 늘봄학교 전담 행정 체계 구축 이행 점검 실시
- 교육청 단위 교원 법률지원관 전담 배치 및 핫라인 안내 강화

■ 중장기 제도 정비 과제 (6개월~1년 이상)
- 시도교육청 간 디지털 교육 인프라 격차 완화를 위한 공동 지원단 운영
- 지자체-교육청-지역사회 연계 교육발전특구 모델 안착 및 법적 근거 보완
"""
        return report_md

