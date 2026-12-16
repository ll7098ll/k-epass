"""
K-EPASS 공문서 동향 보고서 네이티브 내보내기 엔진 (.hwpx / .docx).

- .hwpx: 순수 Python 표준 라이브러리(zipfile + OWPML XML)로 한컴오피스 없이
  표준 개방형 한글 공문서 패키지(mimetype, META-INF/container.xml, version.xml,
  Contents/content.hpf, Contents/header.xml, Contents/section0.xml) 생성.
- .docx: python-docx 기반 A4 공문서 서식(맑은 고딕, 표 테두리/헤더 음영, 개조식 위계) 생성.
"""

from __future__ import annotations

import datetime
import io
import re
import zipfile
from typing import Any
from xml.sax.saxutils import escape as xml_escape


def _strip_md_inline(text: str) -> str:
    """마크다운 인라인 문법(볼드, 코드, 링크)을 공문서용 평문으로 정제합니다."""
    s = re.sub(r"\[([^\]]+)\]\((https?://[^\)]+)\)", r"\1 (\2)", text)
    s = re.sub(r"\*\*([^*]+)\*\*", r"\1", s)
    s = re.sub(r"`([^`]+)`", r"\1", s)
    return s.strip()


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
            header_cells = [_strip_md_inline(c.strip()) for c in stripped.strip("|").split("|")]
            i += 2
            rows: list[list[str]] = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                row_cells = [_strip_md_inline(c.strip()) for c in lines[i].strip().strip("|").split("|")]
                rows.append(row_cells)
                i += 1
            blocks.append({"type": "table", "headers": header_cells, "rows": rows})
            continue

        if stripped.startswith("# "):
            blocks.append({"type": "h1", "text": _strip_md_inline(stripped[2:])})
        elif stripped.startswith("## "):
            blocks.append({"type": "h2", "text": _strip_md_inline(stripped[3:])})
        elif stripped.startswith("### "):
            blocks.append({"type": "h3", "text": _strip_md_inline(stripped[4:])})
        elif stripped.startswith("> "):
            blocks.append({"type": "quote", "text": _strip_md_inline(stripped[2:])})
        elif stripped.startswith("- ") or stripped.startswith("* "):
            blocks.append({"type": "bullet", "text": _strip_md_inline(stripped[2:])})
        else:
            blocks.append({"type": "paragraph", "text": _strip_md_inline(stripped)})
        i += 1
    return blocks


# =============================================================================
# 1. 네이티브 HWPX (OWPML 표준 ZIP+XML) 생성기
# =============================================================================
_HWPX_VERSION_XML = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version"
  tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="0" buildNumber="0"
  os="1" xmlVersion="1.4" application="K-EPASS" appVersion="3.0.0"/>"""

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


def _hwpx_table(headers: list[str], rows: list[list[str]], tbl_id: int) -> str:
    col_cnt = max(1, len(headers))
    row_cnt = 1 + len(rows)
    total_w = 42520  # A4 본문 가용폭 (HWPUNIT, 약 150mm)
    col_w = total_w // col_cnt

    def _cell(val: str, c_idx: int, r_idx: int, is_hdr: bool) -> str:
        bf = 2 if is_hdr else 1
        cp = 3 if is_hdr else 0
        pp = 1 if is_hdr else 0
        return (
            f'<hp:tc name="" header="{1 if is_hdr else 0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="{bf}">'
            f'<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">'
            f'{_hwpx_para(val, char_pr=cp, para_pr=pp)}'
            f'</hp:subList>'
            f'<hp:cellAddr colAddr="{c_idx}" rowAddr="{r_idx}"/>'
            f'<hp:cellSpan colSpan="1" rowSpan="1"/>'
            f'<hp:cellSz width="{col_w}" height="2200"/>'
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


def export_report_to_hwpx_bytes(title: str, report_date: str, markdown_content: str) -> bytes:
    """마크다운 교육정책 보고서를 표준 네이티브 .hwpx(OWPML) 바이트로 변환합니다."""
    blocks = _parse_markdown_blocks(markdown_content)
    now_iso = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    section_parts: list[str] = [
        '<hp:p paraPrIDRef="1" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">'
        '<hp:run charPrIDRef="0">'
        '<hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" outlineShapeIDRef="1" '
        'memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0">'
        '<hp:pagePr landscape="WIDELY" width="59528" height="84188" gutterType="LEFT_ONLY">'
        '<hp:margin header="4252" footer="4252" gutter="0" left="8504" right="8504" top="5668" bottom="4252"/>'
        '</hp:pagePr></hp:secPr>'
        f'<hp:t>{xml_escape("K-EPASS 교육정책 분석평가 지원시스템 · 공식 동향 보고서")}</hp:t>'
        '</hp:run></hp:p>',
        _hwpx_para(title, char_pr=1, para_pr=1),
        _hwpx_para(f"작성 기준일: {report_date}  |  생성 시스템: K-EPASS v3.0 (사실 기반 로컬 분석)", char_pr=0, para_pr=1),
        _hwpx_para("", char_pr=0, para_pr=0),
    ]

    tbl_seq = 100
    for blk in blocks:
        btype = blk["type"]
        if btype == "h1":
            continue  # 상단 공문서 헤더에 이미 제목 배치
        if btype == "h2":
            section_parts.append(_hwpx_para(f"□ {blk['text']}", char_pr=2, para_pr=0))
        elif btype == "h3":
            section_parts.append(_hwpx_para(f"  ○ {blk['text']}", char_pr=3, para_pr=0))
        elif btype == "quote":
            section_parts.append(_hwpx_para(f"  ※ {blk['text']}", char_pr=0, para_pr=0))
        elif btype == "bullet":
            section_parts.append(_hwpx_para(f"    - {blk['text']}", char_pr=0, para_pr=0))
        elif btype == "table":
            tbl_seq += 1
            section_parts.append(_hwpx_table(blk["headers"], blk["rows"], tbl_seq))
        else:
            section_parts.append(_hwpx_para(blk["text"], char_pr=0, para_pr=0))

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
def export_report_to_docx_bytes(title: str, report_date: str, markdown_content: str) -> bytes:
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
    kicker = doc.add_paragraph()
    kicker.alignment = WD_ALIGN_PARAGRAPH.CENTER
    k_run = kicker.add_run("K-EPASS 교육정책 분석평가 지원시스템 · 공식 동향 보고서")
    k_run.font.name = "Malgun Gothic"
    k_run.font.size = Pt(9.5)
    k_run.font.bold = True
    k_run.font.color.rgb = RGBColor(0x1B, 0x36, 0x5D)

    title_p = doc.add_paragraph()
    title_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title_p.paragraph_format.space_after = Pt(4)
    t_run = title_p.add_run(title)
    t_run.font.name = "Malgun Gothic"
    t_run.font.size = Pt(16)
    t_run.font.bold = True
    t_run.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)

    meta_p = doc.add_paragraph()
    meta_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    meta_p.paragraph_format.space_after = Pt(12)
    m_run = meta_p.add_run(f"작성 기준일: {report_date}  |  로컬 사실 기반 자동 편찬")
    m_run.font.name = "Malgun Gothic"
    m_run.font.size = Pt(9)
    m_run.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

    blocks = _parse_markdown_blocks(markdown_content)
    for blk in blocks:
        btype = blk["type"]
        if btype == "h1":
            continue
        if btype == "h2":
            p = doc.add_paragraph()
            p.paragraph_format.space_before = Pt(10)
            p.paragraph_format.space_after = Pt(4)
            r = p.add_run(f"□ {blk['text']}")
            r.font.name = "Malgun Gothic"
            r.font.size = Pt(12.5)
            r.font.bold = True
            r.font.color.rgb = RGBColor(0x1B, 0x36, 0x5D)
        elif btype == "h3":
            p = doc.add_paragraph()
            p.paragraph_format.space_before = Pt(6)
            p.paragraph_format.space_after = Pt(3)
            r = p.add_run(f"  ○ {blk['text']}")
            r.font.name = "Malgun Gothic"
            r.font.size = Pt(11)
            r.font.bold = True
            r.font.color.rgb = RGBColor(0x0F, 0x17, 0x2A)
        elif btype == "quote":
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Mm(4)
            p.paragraph_format.space_after = Pt(4)
            r = p.add_run(f"※ {blk['text']}")
            r.font.name = "Malgun Gothic"
            r.font.size = Pt(9.5)
            r.font.color.rgb = RGBColor(0x33, 0x41, 0x55)
        elif btype == "bullet":
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Mm(6)
            p.paragraph_format.space_after = Pt(2.5)
            r = p.add_run(f"- {blk['text']}")
            r.font.name = "Malgun Gothic"
            r.font.size = Pt(10)
        elif btype == "table":
            headers = blk["headers"]
            rows = blk["rows"]
            col_cnt = max(1, len(headers))
            table = doc.add_table(rows=1 + len(rows), cols=col_cnt)
            table.alignment = WD_TABLE_ALIGNMENT.CENTER
            table.style = "Table Grid"
            # 헤더 행 스타일 음영
            for ci, h_text in enumerate(headers):
                cell = table.rows[0].cells[ci]
                cell.text = ""
                p = cell.paragraphs[0]
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                r = p.add_run(h_text)
                r.font.name = "Malgun Gothic"
                r.font.size = Pt(9.5)
                r.font.bold = True
                r.font.color.rgb = RGBColor(0x1B, 0x36, 0x5D)
                shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="EFF6FF"/>')
                cell._tc.get_or_add_tcPr().append(shd)
            for ri, row_vals in enumerate(rows, start=1):
                padded = (row_vals + [""] * col_cnt)[:col_cnt]
                for ci, val in enumerate(padded):
                    cell = table.rows[ri].cells[ci]
                    cell.text = ""
                    p = cell.paragraphs[0]
                    r = p.add_run(val)
                    r.font.name = "Malgun Gothic"
                    r.font.size = Pt(9.2)
            # 표 하단 여백용 빈 문단
            spacer = doc.add_paragraph()
            spacer.paragraph_format.space_after = Pt(4)
        else:
            p = doc.add_paragraph(blk["text"])
            p.paragraph_format.space_after = Pt(4)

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
