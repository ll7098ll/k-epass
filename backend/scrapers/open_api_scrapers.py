"""
대한민국 공공 입법·법령 Open API 선택형(Opt-in) 수집기.

Zero API Key 기본 원칙을 준수하여, 환경변수가 설정된 경우에만 활성화됩니다:
- OPEN_ASSEMBLY_API_KEY: 열린국회정보 교육위원회 의안 Open API
- LAW_GO_KR_OC: 법제처 국가법령정보센터 입법예고 Open API (교육부 소관)
"""

from __future__ import annotations

import datetime
import os
import xml.etree.ElementTree as ET
from typing import Optional

import requests

from parsers.attachment_parser import parse_korean_date
from scrapers.base_scraper import BaseScraper

HEADERS = {
    "User-Agent": "K-EPASS/3.0 (Education Policy Intelligence System)",
    "Accept": "application/json, application/xml, text/xml;q=0.9, */*;q=0.8",
}


class OpenAssemblyEducationScraper(BaseScraper):
    """열린국회정보 Open API — 교육위원회 발의·계류 법률안 1차 공식 수집기"""

    API_URL = "https://open.assembly.go.kr/portal/openapi/nzmimeepazxkubdpn"

    def __init__(self, api_key: Optional[str] = None, mock_mode: bool = False):
        self.api_key = (api_key or os.getenv("OPEN_ASSEMBLY_API_KEY") or "").strip()
        self.mock_mode = mock_mode
        self.doc_type = "legislation"
        super().__init__(source_name="열린국회 교육위 의안(API)", base_url=self.API_URL)

    def fetch_latest(self) -> list[dict]:
        if self.mock_mode:
            return [{
                "title": "[의안] 초·중등교육법 일부개정법률안 (교육위원회 심사)",
                "content": "국회 교육위원회 소관 초·중등교육법 일부개정법률안 제안이유 및 주요내용 시연 데이터입니다.",
                "url": "https://likms.assembly.go.kr/bill/billDetail.do?billId=PRC_MOCK_001",
                "published_at": datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None),
                "lang": "ko",
                "region": "전국/중앙",
                "department": "국회 교육위원회",
                "doc_type": "legislation",
                "is_sample": True,
            }]
        if not self.api_key:
            return []
        try:
            params = {
                "KEY": self.api_key,
                "Type": "json",
                "pIndex": 1,
                "pSize": 8,
                "AGE": "22",
                "COMMITTEE": "교육위원회",
            }
            r = requests.get(self.API_URL, params=params, headers=HEADERS, timeout=10)
            if r.status_code != 200:
                return self.fail(f"열린국회 API HTTP {r.status_code}")
            data = r.json()
            rows = []
            for block in data.get("nzmimeepazxkubdpn", []):
                if isinstance(block, dict) and "row" in block:
                    rows.extend(block["row"])
            posts = []
            for row in rows[:8]:
                bill_name = (row.get("BILL_NAME") or "").strip()
                detail_link = (row.get("DETAIL_LINK") or "").strip()
                proposer = (row.get("PROPOSER") or "국회의원").strip()
                proc_result = (row.get("PROC_RESULT") or "심사중").strip()
                propose_dt = parse_korean_date(row.get("PROPOSE_DT")) or datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
                if not bill_name or not detail_link:
                    continue
                posts.append({
                    "title": f"[국회 의안] {bill_name}",
                    "content": f"소관위원회: 교육위원회 | 제안자: {proposer} | 처리상태: {proc_result} | 의안번호: {row.get('BILL_NO', '')}",
                    "url": detail_link,
                    "published_at": propose_dt,
                    "lang": "ko",
                    "region": "전국/중앙",
                    "department": f"국회 교육위원회 ({proposer})",
                    "doc_type": "legislation",
                })
            return posts or self.fail("열린국회 API 반환 행 없음")
        except Exception as exc:
            return self.fail(f"열린국회 API 오류: {exc}")


class LawGoKrNoticeScraper(BaseScraper):
    """법제처 국가법령정보 Open API — 교육부 소관 입법예고 1차 공식 수집기"""

    API_URL = "https://www.law.go.kr/DRF/lawSearch.do"

    def __init__(self, oc_key: Optional[str] = None, mock_mode: bool = False):
        self.oc_key = (oc_key or os.getenv("LAW_GO_KR_OC") or "").strip()
        self.mock_mode = mock_mode
        self.doc_type = "legislation"
        super().__init__(source_name="법제처 교육부 입법예고(API)", base_url=self.API_URL)

    def fetch_latest(self) -> list[dict]:
        if self.mock_mode:
            return [{
                "title": "[입법예고] 고등교육법 시행령 일부개정령안 입법예고",
                "content": "교육부 소관 고등교육법 시행령 일부개정령안 입법예고(예고 마감 2026-12-31) 시연 데이터입니다.",
                "url": "https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=MOCK001",
                "published_at": datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None),
                "lang": "ko",
                "region": "전국/중앙",
                "department": "교육부 법령·입법예고",
                "doc_type": "legislation",
                "is_sample": True,
            }]
        if not self.oc_key:
            return []
        try:
            params = {
                "OC": self.oc_key,
                "target": "eflaw",
                "type": "XML",
                "org": "1342000",  # 교육부 기관코드
                "display": 8,
            }
            r = requests.get(self.API_URL, params=params, headers=HEADERS, timeout=10)
            if r.status_code != 200:
                return self.fail(f"법제처 API HTTP {r.status_code}")
            root = ET.fromstring(r.content)
            posts = []
            for law_el in root.findall(".//law")[:8]:
                name = (law_el.findtext("법령명한글") or "").strip()
                link_path = (law_el.findtext("법령상세링크") or "").strip()
                prom_dt = parse_korean_date(law_el.findtext("공포일자") or law_el.findtext("시행일자")) or datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None)
                eff_str = (law_el.findtext("시행일자") or "").strip()
                rev_kind = (law_el.findtext("제개정구분명") or "개정").strip()
                if not name or not link_path:
                    continue
                full_url = link_path if link_path.startswith("http") else f"https://www.law.go.kr{link_path}"
                posts.append({
                    "title": f"[교육부 법령·{rev_kind}] {name}",
                    "content": f"소관부처: 교육부 | 제개정구분: {rev_kind} | 시행일자: {eff_str}",
                    "url": full_url,
                    "published_at": prom_dt,
                    "lang": "ko",
                    "region": "전국/중앙",
                    "department": "교육부 법령정보",
                    "doc_type": "legislation",
                })
            return posts or self.fail("법제처 API 반환 법령 없음")
        except Exception as exc:
            return self.fail(f"법제처 API 오류: {exc}")


def get_optional_openapi_scrapers(mock_mode: bool = False) -> list[BaseScraper]:
    """환경변수(OPEN_ASSEMBLY_API_KEY / LAW_GO_KR_OC)가 설정된 공공 Open API 수집기만 반환합니다."""
    scrapers: list[BaseScraper] = []
    if mock_mode or os.getenv("OPEN_ASSEMBLY_API_KEY", "").strip():
        scrapers.append(OpenAssemblyEducationScraper(mock_mode=mock_mode))
    if mock_mode or os.getenv("LAW_GO_KR_OC", "").strip():
        scrapers.append(LawGoKrNoticeScraper(mock_mode=mock_mode))
    return scrapers
