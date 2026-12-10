import os
import datetime
from collections import Counter
from agents.agent_factory import generate_content_with_fallback, resolve_api_key, DEFAULT_GEMINI_MODEL

SOURCE_LLM = "llm"
SOURCE_RULE = "rule"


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
        """하위 호환용: 리포트 마크다운 문자열만 반환"""
        report_md, _ = self.generate_report_with_source(
            documents, theme=theme, api_key=api_key, model_name=model_name
        )
        return report_md

    def generate_report_with_source(
        self,
        documents: list,
        theme: str = "전체 종합",
        api_key: str = None,
        model_name: str = None
    ) -> tuple[str, str]:
        """
        수집된 최신 교육정책 문서를 종합하여 전략 리포트를 생성하고
        (markdown, report_source) 튜플을 반환합니다.
        report_source는 'llm' 또는 'rule'(AI 미연결 기초 집계)입니다.
        """
        if not documents:
            return (
                f"# [{theme} 교육정책 인텔리전스 리포트]\n\n수집된 최신 정책 데이터가 존재하지 않습니다.",
                SOURCE_RULE,
            )

        active_key = api_key or self.api_key
        active_model_name = model_name or self.model_name

        if not resolve_api_key(active_key):
            return self._factual_digest_report(documents, theme), SOURCE_RULE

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
            response_text, resolved_model = generate_content_with_fallback(
                prompt,
                api_key=active_key,
                model_name=active_model_name,
            )
            if response_text:
                return response_text, SOURCE_LLM
            return self._factual_digest_report(documents, theme), SOURCE_RULE
        except Exception as e:
            print(f"[ReportAgent] LLM generation error: {e}. Falling back to factual digest.")
            return self._factual_digest_report(documents, theme), SOURCE_RULE

    def _factual_digest_report(self, documents: list, theme: str = "전체 종합") -> str:
        """
        AI 엔진 미연결 또는 호출 실패 시, 허구 분석 문구를 지어내지 않고
        실제 수집 문서의 집계와 목록만 사실 기반으로 정리한 기초 보고서를 반환합니다.
        """
        today_str = datetime.date.today().strftime('%Y년 %m월 %d일')

        cat_counter = Counter()
        impact_counter = Counter()
        domestic_items = []
        international_items = []

        for doc in documents:
            title = getattr(doc, 'translated_title', None) or getattr(doc, 'title', '')
            source = getattr(doc, 'source_name', '출처 미상')
            region = getattr(doc, 'region', '') or '기타'
            category = getattr(doc, 'category', None) or '미분류'
            impact = getattr(doc, 'impact_level', None) or 'MEDIUM'
            pub = getattr(doc, 'published_at', None)
            pub_str = pub.strftime('%Y-%m-%d') if hasattr(pub, 'strftime') else ''

            cat_counter[category] += 1
            impact_counter[impact] += 1

            date_prefix = f" ({pub_str})" if pub_str else ""
            bullet = f"- **[{source} / {region}]** {title}{date_prefix} · 분류: {category}"
            if region.startswith("해외") or region.startswith("국제기구") or getattr(doc, 'lang', 'ko') != 'ko':
                international_items.append(bullet)
            else:
                domestic_items.append(bullet)

        cat_rows = "\n".join(
            f"| {cat} | {cnt}건 |" for cat, cnt in cat_counter.most_common()
        ) or "| 데이터 없음 | 0건 |"

        domestic_str = "\n".join(domestic_items[:15]) if domestic_items else "- 해당 조건에 수집된 국내 문서가 없습니다."
        international_str = "\n".join(international_items[:10]) if international_items else "- 해당 조건에 수집된 국외 문서가 없습니다."

        return f"""# [교육정책 기초 집계 보고서 - {theme}] ({today_str})

> **안내 (AI 미연결 기초 집계)**: Gemini AI 분석 엔진이 연결되지 않아 심층 분석 대신 수집된 {len(documents)}건의 실제 문서 메타데이터를 사실 기반으로 집계했습니다. 심층 정책 제언 및 비교 분석을 생성하려면 상단 설정에서 Gemini API 키를 연결해 주세요.

## Ⅰ. 수집 현황 집계
| 정책 분야 | 수집 건수 |
| :--- | :--- |
{cat_rows}

- 총 분석 대상: **{len(documents)}건** (국내 {len(domestic_items)}건 · 국외 {len(international_items)}건)
- 중요도 분포: 상(HIGH) {impact_counter.get('HIGH', 0)}건 · 중(MEDIUM) {impact_counter.get('MEDIUM', 0)}건 · 일반(LOW) {impact_counter.get('LOW', 0)}건

---

## Ⅱ. 국내 수집 문서 목록 (교육부 및 시도교육청)
{domestic_str}

---

## Ⅲ. 국외 수집 문서 목록 (해외 교육당국 및 국제기구)
{international_str}
"""

