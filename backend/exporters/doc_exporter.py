"""
K-EPASS 공문서 동향 보고서 네이티브 내보내기 엔진 (.hwpx / .docx / .html).

- .hwpx: 순수 Python 표준 라이브러리(zipfile + OWPML XML)로 한컴오피스 없이
  표준 개방형 한글 공문서 패키지(mimetype, META-INF/container.xml, version.xml,
  Contents/content.hpf, Contents/header.xml, Contents/section0.xml) 생성.
- .docx: python-docx 기반 A4 공문서 서식(맑은 고딕, 인라인 볼드/하이퍼링크 보존,
  비례 표 열 너비, 제목 keep_with_next, 선택적 결재란) 생성.
- .html: 브라우저 단독 열람 및 PDF 인쇄용 A4 스탠드얼론 보관 HTML 생성.
"""

from __future__ import annotations

import datetime
import html as html_lib
import io
import json
import re
import zipfile
from typing import Any, Optional
from xml.sax.saxutils import escape as xml_escape


def _strip_md_inline(text: str) -> str:
    """마크다운 인라인 문법(볼드, 코드, 링크)을 공문서용 평문으로 정제합니다."""
    s = re.sub(r"\[([^\]]+)\]\((https?://[^\)]+)\)", r"\1 (\2)", text)
    s = re.sub(r"\*\*([^*]+)\*\*", r"\1", s)
    s = re.sub(r"\*([^*]+)\*", r"\1", s)
    s = re.sub(r"`([^`]+)`", r"\1", s)
    return s.strip()


_INLINE_TOKEN_RE = re.compile(
    r"(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?://[^\)]+\))"
)


def _tokenize_md_inline(text: str) -> list[dict[str, str]]:
    """마크다운 인라인 문법을 (text | bold | code | link) 토큰으로 분리합니다."""
    tokens: list[dict[str, str]] = []
    pos = 0
    for m in _INLINE_TOKEN_RE.finditer(text or ""):
        if m.start() > pos:
            tokens.append({"type": "text", "text": text[pos : m.start()]})
        tok = m.group(0)
        if tok.startswith("**") and tok.endswith("**"):
            tokens.append({"type": "bold", "text": tok[2:-2]})
        elif tok.startswith("`") and tok.endswith("`"):
            tokens.append({"type": "code", "text": tok[1:-1]})
        else:
            lm = re.match(r"^\[([^\]]+)\]\((https?://[^\)]+)\)$", tok)
            if lm:
                tokens.append({"type": "link", "text": lm.group(1), "url": lm.group(2)})
            else:
                tokens.append({"type": "text", "text": tok})
        pos = m.end()
    if pos < len(text or ""):
        tokens.append({"type": "text", "text": (text or "")[pos:]})
    return tokens or [{"type": "text", "text": ""}]


def _parse_markdown_blocks(markdown_text: str) -> list[dict[str, Any]]:
    """마크다운 보고서를 제목·인용·목록·표·문단 블록 리스트로 구조화합니다."""
    lines = (markdown_text or "").splitlines()
    blocks: list[dict[str, Any]] = []
    i = 0
    while i < len(lines):
        line = lines[i].rstrip()
        stripped = line.strip()
        if not stripped or stripped == "---":
            i += 1
            continue

        # 마크다운 표 감지
        if stripped.startswith("|") and i + 1 < len(lines) and re.match(r"^\|[\s:\-|]+\|$", lines[i + 1].strip()):
            header_raw = [c.strip() for c in stripped.strip("|").split("|")]
            header_cells = [_strip_md_inline(c) for c in header_raw]
            i += 2
            rows: list[list[str]] = []
            raw_rows: list[list[str]] = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                r_raw = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                raw_rows.append(r_raw)
                rows.append([_strip_md_inline(c) for c in r_raw])
                i += 1
            blocks.append({"type": "table", "headers": header_cells, "rows": rows, "raw_rows": raw_rows})
            continue

        if stripped.startswith("# "):
            raw = stripped[2:].strip()
            blocks.append({"type": "h1", "text": _strip_md_inline(raw), "raw": raw})
        elif stripped.startswith("## "):
            raw = stripped[3:].strip()
            blocks.append({"type": "h2", "text": _strip_md_inline(raw), "raw": raw})
        elif stripped.startswith("### "):
            raw = stripped[4:].strip()
            blocks.append({"type": "h3", "text": _strip_md_inline(raw), "raw": raw})
        elif stripped.startswith("> "):
            raw = stripped[2:].strip()
            blocks.append({"type": "quote", "text": _strip_md_inline(raw), "raw": raw})
        elif stripped.startswith("- ") or stripped.startswith("* "):
            raw = stripped[2:].strip()
            blocks.append({"type": "bullet", "text": _strip_md_inline(raw), "raw": raw})
        else:
            blocks.append({"type": "paragraph", "text": _strip_md_inline(stripped), "raw": stripped})
        i += 1
    return blocks


def _compute_col_ratios(headers: list[str], rows: list[list[str]]) -> list[float]:
    """각 열의 헤더 및 대표 셀 텍스트 길이를 반영해 비례 열 너비 비율을 계산합니다."""
    col_cnt = max(1, len(headers))
    if col_cnt == 1:
        return [1.0]
    weights: list[float] = []
    for ci in range(col_cnt):
        h_len = len(headers[ci]) if ci < len(headers) else 4
        sample_lens = [len(r[ci]) for r in rows[:12] if ci < len(r)]
        avg_len = (sum(sample_lens) / len(sample_lens)) if sample_lens else h_len
        max_len = max(sample_lens, default=h_len)
        score = max(4.0, min(42.0, h_len * 0.4 + avg_len * 0.45 + max_len * 0.15))
        # 순위·건수·비중·단계 등 짧은 열 가중치 보정
        h_txt = headers[ci] if ci < len(headers) else ""
        if any(k in h_txt for k in ("순위", "단계", "건수", "비중", "증감", "국내", "해외", "합계", "일자", "발표일")):
            score = min(score, 9.5)
        weights.append(score)
    total = sum(weights) or float(col_cnt)
    return [w / total for w in weights]


# =============================================================================
# 1. 네이티브 HWPX (OWPML 표준 ZIP+XML) 생성기
# =============================================================================
_HWPX_VERSION_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version"
  tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="0" buildNumber="0"
  os="1" xmlVersion="1.4" application="K-EPASS" appVersion="3.5.0"/>"""

_HWPX_CONTAINER_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container"
  xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf">
  <ocf:rootfiles>
    <ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/>
  </ocf:rootfiles>
</ocf:container>"""

_HWPX_HEADER_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<hh:head xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head"
  xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" version="1.4" secCnt="1">
  <hh:beginNum page="1" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/>
  <hh:refList>
    <hh:fontfaces itemCnt="1">
      <hh:fontface lang="HANGUL" fontCnt="1">
        <hh:font id="0" face="맑은 고딕" type="TTF" isEmbedded="0"/>
      </hh:fontface>
    </hh:fontfaces>
    <hh:borderFills itemCnt="2">
      <hh:borderFill id="1" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">
        <hh:leftBorder type="SOLID" width="0.12 mm" color="#CBD5E1"/>
        <hh:rightBorder type="SOLID" width="0.12 mm" color="#CBD5E1"/>
        <hh:topBorder type="SOLID" width="0.12 mm" color="#CBD5E1"/>
        <hh:bottomBorder type="SOLID" width="0.12 mm" color="#CBD5E1"/>
      </hh:borderFill>
      <hh:borderFill id="2" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">
        <hh:leftBorder type="SOLID" width="0.12 mm" color="#94A3B8"/>
        <hh:rightBorder type="SOLID" width="0.12 mm" color="#94A3B8"/>
        <hh:topBorder type="SOLID" width="0.4 mm" color="#1B365D"/>
        <hh:bottomBorder type="SOLID" width="0.25 mm" color="#1B365D"/>
        <hc:fillBrush><hc:winBrush faceColor="#EFF6FF" hatchColor="#FFFFFF" alpha="0"/></hc:fillBrush>
      </hh:borderFill>
    </hh:borderFills>
    <hh:charProperties itemCnt="4">
      <hh:charPr id="0" height="1050" textColor="#1E293B" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1"/>
      <hh:charPr id="1" height="1600" textColor="#1B365D" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1"><hh:bold/></hh:charPr>
      <hh:charPr id="2" height="1250" textColor="#1B365D" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1"><hh:bold/></hh:charPr>
      <hh:charPr id="3" height="1050" textColor="#0F172A" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1"><hh:bold/></hh:charPr>
    </hh:charProperties>
    <hh:paraProperties itemCnt="2">
      <hh:paraPr id="0" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="1" suppressLineNumbers="0" checked="0">
        <hh:align horizontal="JUSTIFY" vertical="BASELINE"/>
        <hh:lineSpacing type="PERCENT" value="160" unit="HWPUNIT"/>
      </hh:paraPr>
      <hh:paraPr id="1" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="1" suppressLineNumbers="0" checked="0">
        <hh:align horizontal="CENTER" vertical="BASELINE"/>
        <hh:lineSpacing type="PERCENT" value="150" unit="HWPUNIT"/>
      </hh:paraPr>
    </hh:paraProperties>
  </hh:refList>
</hh:head>"""


def _hwpx_para(text: str, char_pr: int = 0, para_pr: int = 0) -> str:
    safe = xml_escape(text or "")
    return (
        f'<hp:p paraPrIDRef="{para_pr}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">'
        f'<hp:run charPrIDRef="{char_pr}"><hp:t>{safe}</hp:t></hp:run></hp:p>'
    )


def _hwpx_rich_para(raw_text: str, prefix: str = "", default_char_pr: int = 0, para_pr: int = 0) -> str:
    """볼드 인라인 마크다운을 HWPX charPrIDRef=3(Bold) 런으로 분할 출력합니다."""
    tokens = _tokenize_md_inline(raw_text)
    runs: list[str] = []
    if prefix:
        runs.append(f'<hp:run charPrIDRef="{default_char_pr}"><hp:t>{xml_escape(prefix)}</hp:t></hp:run>')
    for tok in tokens:
        ttype = tok["type"]
        if ttype == "bold":
            runs.append(f'<hp:run charPrIDRef="3"><hp:t>{xml_escape(tok["text"])}</hp:t></hp:run>')
        elif ttype == "link":
            runs.append(
                f'<hp:run charPrIDRef="{default_char_pr}"><hp:t>{xml_escape(tok["text"] + " (" + tok["url"] + ")")}</hp:t></hp:run>'
            )
        else:
            runs.append(f'<hp:run charPrIDRef="{default_char_pr}"><hp:t>{xml_escape(tok["text"])}</hp:t></hp:run>')
    if not runs:
        runs.append(f'<hp:run charPrIDRef="{default_char_pr}"><hp:t></hp:t></hp:run>')
    return (
        f'<hp:p paraPrIDRef="{para_pr}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">'
        + "".join(runs)
        + "</hp:p>"
    )


def _hwpx_table(
    headers: list[str],
    rows: list[list[str]],
    tbl_id: int,
    col_ratios: Optional[list[float]] = None,
    total_w: int = 42520,
) -> str:
    col_cnt = max(1, len(headers))
    row_cnt = 1 + len(rows)
    ratios = col_ratios or _compute_col_ratios(headers, rows)
    col_widths = [max(2800, int(total_w * r)) for r in ratios[:col_cnt]]
    # 합계를 total_w에 정확히 맞춤
    diff = total_w - sum(col_widths)
    col_widths[-1] = max(2800, col_widths[-1] + diff)

    def _cell(val: str, c_idx: int, r_idx: int, is_hdr: bool) -> str:
        bf = 2 if is_hdr else 1
        cp = 3 if is_hdr else 0
        pp = 1 if is_hdr else 0
        cw = col_widths[c_idx]
        return (
            f'<hp:tc name="" header="{1 if is_hdr else 0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="{bf}">'
            f'<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">'
            f'{_hwpx_para(val, char_pr=cp, para_pr=pp)}'
            f'</hp:subList>'
            f'<hp:cellAddr colAddr="{c_idx}" rowAddr="{r_idx}"/>'
            f'<hp:cellSpan colSpan="1" rowSpan="1"/>'
            f'<hp:cellSz width="{cw}" height="2200"/>'
            f'<hp:cellMargin left="283" right="283" top="141" bottom="141"/>'
            f'</hp:tc>'
        )

    tr_xml = [
        "<hp:tr>" + "".join(_cell(h, ci, 0, True) for ci, h in enumerate(headers)) + "</hp:tr>"
    ]
    for ri, row in enumerate(rows, start=1):
        padded = (row + [""] * col_cnt)[:col_cnt]
        tr_xml.append(
            "<hp:tr>" + "".join(_cell(v, ci, ri, False) for ci, v in enumerate(padded)) + "</hp:tr>"
        )

    return (
        f'<hp:p paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">'
        f'<hp:run charPrIDRef="0">'
        f'<hp:tbl id="{tbl_id}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" '
        f'lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="{row_cnt}" colCnt="{col_cnt}" '
        f'cellSpacing="0" borderFillIDRef="1" noAdjust="0">'
        f'<hp:sz width="{total_w}" widthRelTo="ABSOLUTE" height="{row_cnt * 2200}" heightRelTo="ABSOLUTE" protect="0"/>'
        f'<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" '
        f'vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>'
        + "".join(tr_xml)
        + "</hp:tbl></hp:run></hp:p>"
    )


def export_report_to_hwpx_bytes(
    title: str,
    report_date: str,
    markdown_content: str,
    include_approval_box: bool = False,
    department_label: str = "",
) -> bytes:
    """마크다운 교육정책 보고서를 표준 네이티브 .hwpx(OWPML) 바이트로 변환합니다."""
    blocks = _parse_markdown_blocks(markdown_content)
    now_iso = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    kicker = (
        f"{department_label} · K-EPASS 교육정책 분석평가 지원시스템"
        if department_label
        else "K-EPASS 교육정책 분석평가 지원시스템 · 공식 동향 보고서"
    )
    section_parts: list[str] = [
        '<hp:p paraPrIDRef="1" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">'
        '<hp:run charPrIDRef="0">'
        '<hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" outlineShapeIDRef="1" '
        'memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0">'
        '<hp:pagePr landscape="WIDELY" width="59528" height="84188" gutterType="LEFT_ONLY">'
        '<hp:margin header="4252" footer="4252" gutter="0" left="8504" right="8504" top="5668" bottom="4252"/>'
        '</hp:pagePr></hp:secPr>'
        f'<hp:t>{xml_escape(kicker)}</hp:t>'
        '</hp:run></hp:p>',
        _hwpx_para(title, char_pr=1, para_pr=1),
        _hwpx_para(f"작성 기준일: {report_date}  |  생성 시스템: K-EPASS v3.5 (사실 기반 정책 분석)", char_pr=0, para_pr=1),
        _hwpx_para("", char_pr=0, para_pr=0),
    ]

    tbl_seq = 100
    if include_approval_box:
        tbl_seq += 1
        section_parts.append(
            _hwpx_table(
                headers=["결재", "기안", "검토", "결재"],
                rows=[["서명 / 일자", " ", " ", " "]],
                tbl_id=tbl_seq,
                col_ratios=[0.18, 0.27, 0.27, 0.28],
            )
        )
        section_parts.append(_hwpx_para("", char_pr=0, para_pr=0))

    for blk in blocks:
        btype = blk["type"]
        if btype == "h1":
            continue  # 상단 공문서 헤더에 이미 제목 배치
        if btype == "h2":
            section_parts.append(_hwpx_para(f"□ {blk['text']}", char_pr=2, para_pr=0))
        elif btype == "h3":
            section_parts.append(_hwpx_para(f"  ○ {blk['text']}", char_pr=3, para_pr=0))
        elif btype == "quote":
            section_parts.append(_hwpx_rich_para(blk.get("raw", blk["text"]), prefix="  ※ ", default_char_pr=0, para_pr=0))
        elif btype == "bullet":
            section_parts.append(_hwpx_rich_para(blk.get("raw", blk["text"]), prefix="    - ", default_char_pr=0, para_pr=0))
        elif btype == "table":
            tbl_seq += 1
            section_parts.append(_hwpx_table(blk["headers"], blk["rows"], tbl_seq))
        else:
            section_parts.append(_hwpx_rich_para(blk.get("raw", blk["text"]), default_char_pr=0, para_pr=0))

    section_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" '
        'xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" '
        'xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core">'
        + "\n".join(section_parts)
        + "\n</hs:sec>"
    )

    content_hpf = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<opf:package xmlns:opf="http://www.idpf.org/2007/opf/" version="" unique-identifier="" id="">
  <opf:metadata>
    <opf:title>{xml_escape(title)}</opf:title>
    <opf:language>ko</opf:language>
    <opf:meta name="creator" content="text">K-EPASS</opf:meta>
    <opf:meta name="CreatedDate" content="text">{now_iso}</opf:meta>
  </opf:metadata>
  <opf:manifest>
    <opf:item id="header" href="Contents/header.xml" media-type="application/xml"/>
    <opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/>
  </opf:manifest>
  <opf:spine>
    <opf:itemref idref="header" linear="yes"/>
    <opf:itemref idref="section0" linear="yes"/>
  </opf:spine>
</opf:package>"""

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        # OCF/HWPX 규약: mimetype은 첫 엔트리이며 무압축(ZIP_STORED)
        zf.writestr("mimetype", "application/hwp+zip", compress_type=zipfile.ZIP_STORED)
        zf.writestr("version.xml", _HWPX_VERSION_XML.encode("utf-8"))
        zf.writestr("META-INF/container.xml", _HWPX_CONTAINER_XML.encode("utf-8"))
        zf.writestr("Contents/content.hpf", content_hpf.encode("utf-8"))
        zf.writestr("Contents/header.xml", _HWPX_HEADER_XML.encode("utf-8"))
        zf.writestr("Contents/section0.xml", section_xml.encode("utf-8"))
    return buf.getvalue()


# =============================================================================
# 2. 네이티브 DOCX (MS Word, python-docx) 생성기
# =============================================================================
def _add_docx_hyperlink(paragraph: Any, label: str, url: str, font_size_pt: float = 9.5) -> None:
    """python-docx 문단에 실제 클릭 가능한 외부 하이퍼링크(w:hyperlink)를 삽입합니다."""
    from docx.opc.constants import RELATIONSHIP_TYPE
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    part = paragraph.part
    r_id = part.relate_to(url, RELATIONSHIP_TYPE.HYPERLINK, is_external=True)

    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), r_id)

    new_run = OxmlElement("w:r")
    r_pr = OxmlElement("w:rPr")
    r_fonts = OxmlElement("w:rFonts")
    r_fonts.set(qn("w:ascii"), "Malgun Gothic")
    r_fonts.set(qn("w:hAnsi"), "Malgun Gothic")
    r_fonts.set(qn("w:eastAsia"), "Malgun Gothic")
    r_pr.append(r_fonts)

    color = OxmlElement("w:color")
    color.set(qn("w:val"), "1D4ED8")
    r_pr.append(color)

    underline = OxmlElement("w:u")
    underline.set(qn("w:val"), "single")
    r_pr.append(underline)

    sz = OxmlElement("w:sz")
    sz.set(qn("w:val"), str(int(font_size_pt * 2)))
    r_pr.append(sz)

    new_run.append(r_pr)
    t_elem = OxmlElement("w:t")
    t_elem.text = label
    new_run.append(t_elem)
    hyperlink.append(new_run)
    paragraph._p.append(hyperlink)


def _append_docx_inline_runs(
    paragraph: Any,
    raw_text: str,
    prefix: str = "",
    font_size_pt: float = 10.0,
    base_color: tuple[int, int, int] = (0x1E, 0x29, 0x3B),
) -> None:
    from docx.shared import Pt, RGBColor

    if prefix:
        r0 = paragraph.add_run(prefix)
        r0.font.name = "Malgun Gothic"
        r0.font.size = Pt(font_size_pt)
        r0.font.color.rgb = RGBColor(*base_color)

    for tok in _tokenize_md_inline(raw_text):
        ttype = tok["type"]
        if ttype == "link":
            _add_docx_hyperlink(paragraph, tok["text"], tok["url"], font_size_pt=font_size_pt)
        else:
            r = paragraph.add_run(tok["text"])
            r.font.name = "Malgun Gothic"
            r.font.size = Pt(font_size_pt)
            if ttype == "bold":
                r.font.bold = True
                r.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
            elif ttype == "code":
                r.font.color.rgb = RGBColor(0x1D, 0x4E, 0xD8)
                r.font.bold = True
            else:
                r.font.color.rgb = RGBColor(*base_color)


def export_report_to_docx_bytes(
    title: str,
    report_date: str,
    markdown_content: str,
    include_approval_box: bool = False,
    department_label: str = "",
) -> bytes:
    """마크다운 교육정책 보고서를 A4 공문서 스타일의 .docx 바이트로 변환합니다."""
    from docx import Document
    from docx.enum.table import WD_TABLE_ALIGNMENT
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.oxml import OxmlElement, parse_xml
    from docx.oxml.ns import nsdecls, qn
    from docx.shared import Mm, Pt, RGBColor

    doc = Document()

    # A4 용지 및 여백 설정
    for sec in doc.sections:
        sec.page_width = Mm(210)
        sec.page_height = Mm(297)
        sec.top_margin = Mm(20)
        sec.bottom_margin = Mm(18)
        sec.left_margin = Mm(20)
        sec.right_margin = Mm(20)

    normal_style = doc.styles["Normal"]
    normal_style.font.name = "Malgun Gothic"
    normal_style.font.size = Pt(10.5)
    normal_style.font.color.rgb = RGBColor(0x1E, 0x29, 0x3B)

    # 기관 헤더 배너
    kicker_txt = (
        f"{department_label} · K-EPASS 교육정책 분석평가 지원시스템"
        if department_label
        else "K-EPASS 교육정책 분석평가 지원시스템 · 공식 동향 보고서"
    )
    kicker = doc.add_paragraph()
    kicker.alignment = WD_ALIGN_PARAGRAPH.CENTER
    k_run = kicker.add_run(kicker_txt)
    k_run.font.name = "Malgun Gothic"
    k_run.font.size = Pt(9.5)
    k_run.font.bold = True
    k_run.font.color.rgb = RGBColor(0x1B, 0x36, 0x5D)

    title_p = doc.add_paragraph()
    title_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title_p.paragraph_format.space_after = Pt(4)
    title_p.paragraph_format.keep_with_next = True
    t_run = title_p.add_run(title)
    t_run.font.name = "Malgun Gothic"
    t_run.font.size = Pt(16)
    t_run.font.bold = True
    t_run.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

    meta_p = doc.add_paragraph()
    meta_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    meta_p.paragraph_format.space_after = Pt(10)
    m_run = meta_p.add_run(f"작성 기준일: {report_date}  |  로컬 사실 기반 자동 편찬")
    m_run.font.name = "Malgun Gothic"
    m_run.font.size = Pt(9)
    m_run.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

    if include_approval_box:
        app_tbl = doc.add_table(rows=2, cols=4)
        app_tbl.alignment = WD_TABLE_ALIGNMENT.RIGHT
        app_tbl.style = "Table Grid"
        app_headers = ["결재", "기안", "검토", "결재"]
        app_widths = [Mm(16), Mm(24), Mm(24), Mm(24)]
        for ci, h_txt in enumerate(app_headers):
            c0 = app_tbl.rows[0].cells[ci]
            c0.width = app_widths[ci]
            c0.text = ""
            p0 = c0.paragraphs[0]
            p0.alignment = WD_ALIGN_PARAGRAPH.CENTER
            r0 = p0.add_run(h_txt)
            r0.font.name = "Malgun Gothic"
            r0.font.size = Pt(8.5)
            r0.font.bold = True
            shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="F1F5F9"/>')
            c0._tc.get_or_add_tcPr().append(shd)

            c1 = app_tbl.rows[1].cells[ci]
            c1.width = app_widths[ci]
            c1.text = "서명" if ci == 0 else " "
            c1.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER
            for run in c1.paragraphs[0].runs:
                run.font.name = "Malgun Gothic"
                run.font.size = Pt(8.5)
        sp = doc.add_paragraph()
        sp.paragraph_format.space_after = Pt(4)

    usable_width_mm = 170.0  # A4 210mm - 좌우 20mm 여백
    blocks = _parse_markdown_blocks(markdown_content)
    for blk in blocks:
        btype = blk["type"]
        if btype == "h1":
            continue
        if btype == "h2":
            p = doc.add_paragraph()
            p.paragraph_format.space_before = Pt(11)
            p.paragraph_format.space_after = Pt(4)
            p.paragraph_format.keep_with_next = True
            r = p.add_run(f"□ {blk['text']}")
            r.font.name = "Malgun Gothic"
            r.font.size = Pt(12.5)
            r.font.bold = True
            r.font.color.rgb = RGBColor(0x1B, 0x36, 0x5D)
        elif btype == "h3":
            p = doc.add_paragraph()
            p.paragraph_format.space_before = Pt(7)
            p.paragraph_format.space_after = Pt(3)
            p.paragraph_format.keep_with_next = True
            r = p.add_run(f"  ○ {blk['text']}")
            r.font.name = "Malgun Gothic"
            r.font.size = Pt(10.8)
            r.font.bold = True
            r.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
        elif btype == "quote":
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Mm(4)
            p.paragraph_format.space_after = Pt(4)
            _append_docx_inline_runs(
                p, blk.get("raw", blk["text"]), prefix="※ ", font_size_pt=9.5, base_color=(0x33, 0x41, 0x55)
            )
        elif btype == "bullet":
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Mm(6)
            p.paragraph_format.space_after = Pt(2.5)
            _append_docx_inline_runs(
                p, blk.get("raw", blk["text"]), prefix="- ", font_size_pt=10.0, base_color=(0x1E, 0x29, 0x3B)
            )
        elif btype == "table":
            headers = blk["headers"]
            rows = blk["rows"]
            col_cnt = max(1, len(headers))
            ratios = _compute_col_ratios(headers, rows)
            table = doc.add_table(rows=1 + len(rows), cols=col_cnt)
            table.alignment = WD_TABLE_ALIGNMENT.CENTER
            table.style = "Table Grid"
            # 헤더 행 스타일 음영 + 비례 열 너비
            for ci, h_text in enumerate(headers):
                cell = table.rows[0].cells[ci]
                cell.width = Mm(max(12.0, usable_width_mm * ratios[ci]))
                cell.text = ""
                p = cell.paragraphs[0]
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                r = p.add_run(h_text)
                r.font.name = "Malgun Gothic"
                r.font.size = Pt(9.2)
                r.font.bold = True
                r.font.color.rgb = RGBColor(0x1B, 0x36, 0x5D)
                shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="EFF6FF"/>')
                cell._tc.get_or_add_tcPr().append(shd)
            for ri, row_vals in enumerate(rows, start=1):
                padded = (row_vals + [""] * col_cnt)[:col_cnt]
                for ci, val in enumerate(padded):
                    cell = table.rows[ri].cells[ci]
                    cell.width = Mm(max(12.0, usable_width_mm * ratios[ci]))
                    cell.text = ""
                    p = cell.paragraphs[0]
                    r = p.add_run(val)
                    r.font.name = "Malgun Gothic"
                    r.font.size = Pt(9.0)
            spacer = doc.add_paragraph()
            spacer.paragraph_format.space_after = Pt(4)
        else:
            p = doc.add_paragraph()
            p.paragraph_format.space_after = Pt(4)
            _append_docx_inline_runs(
                p, blk.get("raw", blk["text"]), font_size_pt=10.0, base_color=(0x1E, 0x29, 0x3B)
            )

    # 푸터에 페이지 번호 추가
    footer_p = doc.sections[0].footer.paragraphs[0]
    footer_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    fr = footer_p.add_run("K-EPASS 교육정책 분석평가 지원시스템  ·  Page ")
    fr.font.size = Pt(8.5)
    fr.font.color.rgb = RGBColor(0x94, 0xA3, 0xB8)
    fld = OxmlElement("w:fldSimple")
    fld.set(qn("w:instr"), "PAGE")
    footer_p._p.append(fld)

    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()


# =============================================================================
# 3. 스탠드얼론 A4 공문서 HTML 내보내기 (아카이브·PDF 인쇄·공유용)
# =============================================================================
def _render_html_inline(raw_text: str) -> str:
    parts: list[str] = []
    for tok in _tokenize_md_inline(raw_text):
        ttype = tok["type"]
        if ttype == "bold":
            parts.append(f"<strong>{html_lib.escape(tok['text'])}</strong>")
        elif ttype == "code":
            parts.append(f"<code>{html_lib.escape(tok['text'])}</code>")
        elif ttype == "link":
            href = html_lib.escape(tok["url"], quote=True)
            parts.append(f'<a href="{href}" target="_blank" rel="noopener noreferrer">{html_lib.escape(tok["text"])}</a>')
        else:
            parts.append(html_lib.escape(tok["text"]))
    return "".join(parts)


def export_report_to_html_bytes(
    title: str,
    report_date: str,
    markdown_content: str,
    meta_json: Optional[str] = None,
    include_approval_box: bool = False,
) -> bytes:
    """마크다운 교육정책 보고서를 단독 열람·인쇄 가능한 A4 HTML 문서로 내보냅니다."""
    meta: dict[str, Any] = {}
    if meta_json:
        try:
            meta = json.loads(meta_json) if isinstance(meta_json, str) else dict(meta_json)
        except Exception:
            meta = {}

    blocks = _parse_markdown_blocks(markdown_content)
    body_html: list[str] = []
    in_list = False

    def _close_list() -> None:
        nonlocal in_list
        if in_list:
            body_html.append("</ul>")
            in_list = False

    for blk in blocks:
        btype = blk["type"]
        if btype == "h1":
            continue
        if btype == "bullet":
            if not in_list:
                body_html.append("<ul>")
                in_list = True
            body_html.append(f"<li>{_render_html_inline(blk.get('raw', blk['text']))}</li>")
            continue
        _close_list()
        if btype == "h2":
            body_html.append(f"<h2>{html_lib.escape(blk['text'])}</h2>")
        elif btype == "h3":
            body_html.append(f"<h3>{html_lib.escape(blk['text'])}</h3>")
        elif btype == "quote":
            body_html.append(f"<blockquote>{_render_html_inline(blk.get('raw', blk['text']))}</blockquote>")
        elif btype == "table":
            ths = "".join(f"<th>{html_lib.escape(h)}</th>" for h in blk["headers"])
            trs = []
            for row in blk["rows"]:
                tds = "".join(f"<td>{html_lib.escape(c)}</td>" for c in row)
                trs.append(f"<tr>{tds}</tr>")
            body_html.append(
                f"<table><thead><tr>{ths}</tr></thead><tbody>{''.join(trs)}</tbody></table>"
            )
        else:
            body_html.append(f"<p>{_render_html_inline(blk.get('raw', blk['text']))}</p>")
    _close_list()

    kpi_html = ""
    if meta.get("total_docs"):
        kpi_html = (
            '<div class="kpi-grid">'
            f'<div class="kpi"><span>분석 문서</span><strong>{int(meta.get("total_docs", 0))}건</strong></div>'
            f'<div class="kpi"><span>주요 정책(HIGH)</span><strong>{int(meta.get("high_impact_count", 0))}건</strong></div>'
            f'<div class="kpi"><span>원문·첨부 전문</span><strong>{int(meta.get("fulltext_count", 0))}건</strong></div>'
            f'<div class="kpi"><span>예산·일정 확인</span><strong>{int(meta.get("budget_count", 0))} / {int(meta.get("deadline_count", 0))}건</strong></div>'
            "</div>"
        )

    approval_html = ""
    if include_approval_box:
        approval_html = (
            '<table class="approval-box"><tr><th>결재</th><th>기안</th><th>검토</th><th>결재</th></tr>'
            '<tr><td style="text-align:center;color:#64748b;">서명</td><td></td><td></td><td></td></tr></table>'
        )

    doc_html = f"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>{html_lib.escape(title)}</title>
<style>
  @page {{ size: A4; margin: 18mm 16mm; }}
  body {{ font-family: 'Malgun Gothic', 'Pretendard', -apple-system, sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 24px; line-height: 1.65; }}
  .sheet {{ max-width: 820px; margin: 0 auto; background: #ffffff; padding: 36px 42px; border: 1px solid #e2e8f0; border-radius: 10px; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.05); }}
  .header {{ border-bottom: 2px solid #1b365d; padding-bottom: 14px; margin-bottom: 20px; display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; }}
  .kicker {{ font-size: 11px; font-weight: 700; color: #1d4ed8; letter-spacing: 0.04em; }}
  h1 {{ font-size: 22px; margin: 6px 0 4px; color: #0f172a; }}
  .meta {{ font-size: 12px; color: #64748b; }}
  .approval-box {{ width: 220px; border-collapse: collapse; font-size: 11px; flex-shrink: 0; }}
  .approval-box th, .approval-box td {{ border: 1px solid #94a3b8; padding: 4px 6px; }}
  .approval-box th {{ background: #f1f5f9; }}
  .approval-box td {{ height: 34px; }}
  .kpi-grid {{ display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 16px 0 22px; }}
  .kpi {{ background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; }}
  .kpi span {{ display: block; font-size: 11px; color: #64748b; }}
  .kpi strong {{ font-size: 17px; color: #1b365d; }}
  h2 {{ font-size: 16px; color: #1b365d; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-top: 24px; break-after: avoid; }}
  h3 {{ font-size: 13.5px; color: #0f172a; margin-top: 14px; break-after: avoid; }}
  blockquote {{ margin: 8px 0 12px; padding: 8px 14px; border-left: 3px solid #2563eb; background: #f8fafc; color: #334155; font-size: 13px; break-inside: avoid; }}
  table {{ width: 100%; border-collapse: collapse; margin: 10px 0 16px; font-size: 12.5px; break-inside: avoid; }}
  th, td {{ border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }}
  th {{ background: #eff6ff; color: #1b365d; font-weight: 700; }}
  ul {{ padding-left: 20px; margin: 6px 0 12px; }}
  li {{ margin-bottom: 4px; font-size: 13px; }}
  code {{ background: #eff6ff; color: #1d4ed8; padding: 1px 5px; border-radius: 4px; font-size: 11.5px; }}
  a {{ color: #1d4ed8; text-decoration: none; }}
  a:hover {{ text-decoration: underline; }}
  @media print {{ body {{ background: #fff; padding: 0; }} .sheet {{ border: none; box-shadow: none; padding: 0; max-width: 100%; }} }}
</style>
</head>
<body>
  <article class="sheet">
    <div class="header">
      <div>
        <div class="kicker">K-EPASS 교육정책 분석평가 지원시스템 · 공식 동향 보고서</div>
        <h1>{html_lib.escape(title)}</h1>
        <div class="meta">작성 기준일: {html_lib.escape(report_date)} · 로컬 사실 기반 자동 편찬</div>
      </div>
      {approval_html}
    </div>
    {kpi_html}
    {"".join(body_html)}
  </article>
</body>
</html>"""
    return doc_html.encode("utf-8")
