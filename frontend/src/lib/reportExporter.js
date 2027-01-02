/**
 * K-EPASS 브라우저 네이티브 보고서 내보내기 유틸리티 (.hwpx / .html / .md)
 * - 외부 라이브러리 없이 순수 JS IEEE CRC-32 + ZIP_STORED 패키저로
 *   정적(GitHub Pages) 모드에서도 한컴오피스 호환 표준 .hwpx(OWPML) 파일을 즉시 생성합니다.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildStoredZip(entries) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, content } of entries) {
    const nameBytes = encoder.encode(name);
    const dataBytes = typeof content === 'string' ? encoder.encode(content) : content;
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    // Local file header (30 bytes + filename)
    const lh = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(lh);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, 0, true); // ZIP_STORED
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    new Uint8Array(lh, 30).set(nameBytes);

    localParts.push(new Uint8Array(lh), dataBytes);

    // Central directory header (46 bytes + filename)
    const ch = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(ch);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    new Uint8Array(ch, 46).set(nameBytes);

    centralParts.push(new Uint8Array(ch));
    offset += lh.byteLength + dataBytes.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], {
    type: 'application/hwp+zip',
  });
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function stripMdInline(text) {
  return String(text || '')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1 ($2)')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

function parseMdBlocks(markdown) {
  const lines = String(markdown || '').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed === '---') {
      i += 1;
      continue;
    }
    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|[\s:\-|]+\|$/.test(lines[i + 1].trim())
    ) {
      const headers = trimmed.replace(/^\||\|$/g, '').split('|').map((c) => stripMdInline(c));
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => stripMdInline(c)));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }
    if (trimmed.startsWith('# ')) {
      blocks.push({ type: 'h1', text: stripMdInline(trimmed.slice(2)) });
    } else if (trimmed.startsWith('## ')) {
      blocks.push({ type: 'h2', text: stripMdInline(trimmed.slice(3)) });
    } else if (trimmed.startsWith('### ')) {
      blocks.push({ type: 'h3', text: stripMdInline(trimmed.slice(4)) });
    } else if (trimmed.startsWith('> ')) {
      blocks.push({ type: 'quote', text: stripMdInline(trimmed.slice(2)), raw: trimmed.slice(2) });
    } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      blocks.push({ type: 'bullet', text: stripMdInline(trimmed.slice(2)), raw: trimmed.slice(2) });
    } else {
      blocks.push({ type: 'paragraph', text: stripMdInline(trimmed), raw: trimmed });
    }
    i += 1;
  }
  return blocks;
}

function hwpxPara(text, charPr = 0, paraPr = 0) {
  return `<hp:p paraPrIDRef="${paraPr}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="${charPr}"><hp:t>${escapeXml(text)}</hp:t></hp:run></hp:p>`;
}

function hwpxTable(headers, rows, tblId, customRatios = null) {
  const colCnt = Math.max(1, headers.length);
  const rowCnt = 1 + rows.length;
  const totalW = 42520;
  const ratios = customRatios || headers.map((_, ci) => {
    const hLen = (headers[ci] || '').length;
    const avg = rows.slice(0, 10).reduce((s, r) => s + (r[ci] || '').length, 0) / Math.max(1, Math.min(10, rows.length));
    return Math.max(5, Math.min(38, hLen * 0.4 + avg * 0.6));
  });
  const sumR = ratios.reduce((a, b) => a + b, 0) || colCnt;
  const widths = ratios.map((r) => Math.max(2800, Math.floor((totalW * r) / sumR)));
  widths[widths.length - 1] += totalW - widths.reduce((a, b) => a + b, 0);

  const cell = (val, ci, ri, isHdr) =>
    `<hp:tc name="" header="${isHdr ? 1 : 0}" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${isHdr ? 2 : 1}">` +
    `<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">` +
    hwpxPara(val, isHdr ? 3 : 0, isHdr ? 1 : 0) +
    `</hp:subList><hp:cellAddr colAddr="${ci}" rowAddr="${ri}"/><hp:cellSpan colSpan="1" rowSpan="1"/>` +
    `<hp:cellSz width="${widths[ci]}" height="2200"/><hp:cellMargin left="283" right="283" top="141" bottom="141"/></hp:tc>`;

  const trs = [`<hp:tr>${headers.map((h, ci) => cell(h, ci, 0, true)).join('')}</hp:tr>`];
  rows.forEach((row, ri) => {
    const padded = Array.from({ length: colCnt }, (_, ci) => row[ci] || '');
    trs.push(`<hp:tr>${padded.map((v, ci) => cell(v, ci, ri + 1, false)).join('')}</hp:tr>`);
  });

  return (
    `<hp:p paraPrIDRef="0" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="0">` +
    `<hp:tbl id="${tblId}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="${rowCnt}" colCnt="${colCnt}" cellSpacing="0" borderFillIDRef="1" noAdjust="0">` +
    `<hp:sz width="${totalW}" widthRelTo="ABSOLUTE" height="${rowCnt * 2200}" heightRelTo="ABSOLUTE" protect="0"/>` +
    `<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>` +
    trs.join('') +
    `</hp:tbl></hp:run></hp:p>`
  );
}

export function exportReportToHwpxBlob(report, { approvalBox = false } = {}) {
  const title = report?.title || '교육정책 동향 보고서';
  const reportDate = report?.report_date || new Date().toISOString().slice(0, 10);
  const blocks = parseMdBlocks(report?.content || '');
  const nowIso = new Date().toISOString().replace(/\.\d+Z$/, 'Z');

  const sectionParts = [
    '<hp:p paraPrIDRef="1" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="0">' +
      '<hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0">' +
      '<hp:pagePr landscape="WIDELY" width="59528" height="84188" gutterType="LEFT_ONLY">' +
      '<hp:margin header="4252" footer="4252" gutter="0" left="8504" right="8504" top="5668" bottom="4252"/>' +
      '</hp:pagePr></hp:secPr>' +
      `<hp:t>${escapeXml('K-EPASS 교육정책 분석평가 지원시스템 · 공식 동향 보고서')}</hp:t></hp:run></hp:p>`,
    hwpxPara(title, 1, 1),
    hwpxPara(`작성 기준일: ${reportDate}  |  생성 시스템: K-EPASS v3.5`, 0, 1),
    hwpxPara('', 0, 0),
  ];

  let tblSeq = 100;
  if (approvalBox) {
    tblSeq += 1;
    sectionParts.push(
      hwpxTable(['결재', '기안', '검토', '결재'], [['서명 / 일자', ' ', ' ', ' ']], tblSeq, [0.18, 0.27, 0.27, 0.28])
    );
    sectionParts.push(hwpxPara('', 0, 0));
  }

  for (const blk of blocks) {
    if (blk.type === 'h1') continue;
    if (blk.type === 'h2') sectionParts.push(hwpxPara(`□ ${blk.text}`, 2, 0));
    else if (blk.type === 'h3') sectionParts.push(hwpxPara(`  ○ ${blk.text}`, 3, 0));
    else if (blk.type === 'quote') sectionParts.push(hwpxPara(`  ※ ${blk.text}`, 0, 0));
    else if (blk.type === 'bullet') sectionParts.push(hwpxPara(`    - ${blk.text}`, 0, 0));
    else if (blk.type === 'table') {
      tblSeq += 1;
      sectionParts.push(hwpxTable(blk.headers, blk.rows, tblSeq));
    } else {
      sectionParts.push(hwpxPara(blk.text, 0, 0));
    }
  }

  const versionXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="0" buildNumber="0" os="1" xmlVersion="1.4" application="K-EPASS" appVersion="3.5.0"/>';

  const containerXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf">' +
    '<ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/></ocf:rootfiles></ocf:container>';

  const headerXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<hh:head xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" version="1.4" secCnt="1">' +
    '<hh:beginNum page="1" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/><hh:refList>' +
    '<hh:fontfaces itemCnt="1"><hh:fontface lang="HANGUL" fontCnt="1"><hh:font id="0" face="맑은 고딕" type="TTF" isEmbedded="0"/></hh:fontface></hh:fontfaces>' +
    '<hh:borderFills itemCnt="2">' +
    '<hh:borderFill id="1" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0"><hh:leftBorder type="SOLID" width="0.12 mm" color="#CBD5E1"/><hh:rightBorder type="SOLID" width="0.12 mm" color="#CBD5E1"/><hh:topBorder type="SOLID" width="0.12 mm" color="#CBD5E1"/><hh:bottomBorder type="SOLID" width="0.12 mm" color="#CBD5E1"/></hh:borderFill>' +
    '<hh:borderFill id="2" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0"><hh:leftBorder type="SOLID" width="0.12 mm" color="#94A3B8"/><hh:rightBorder type="SOLID" width="0.12 mm" color="#94A3B8"/><hh:topBorder type="SOLID" width="0.4 mm" color="#1B365D"/><hh:bottomBorder type="SOLID" width="0.25 mm" color="#1B365D"/><hc:fillBrush><hc:winBrush faceColor="#EFF6FF" hatchColor="#FFFFFF" alpha="0"/></hc:fillBrush></hh:borderFill>' +
    '</hh:borderFills>' +
    '<hh:charProperties itemCnt="4">' +
    '<hh:charPr id="0" height="1050" textColor="#1E293B" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1"/>' +
    '<hh:charPr id="1" height="1600" textColor="#1B365D" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1"><hh:bold/></hh:charPr>' +
    '<hh:charPr id="2" height="1250" textColor="#1B365D" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1"><hh:bold/></hh:charPr>' +
    '<hh:charPr id="3" height="1050" textColor="#0F172A" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1"><hh:bold/></hh:charPr>' +
    '</hh:charProperties>' +
    '<hh:paraProperties itemCnt="2">' +
    '<hh:paraPr id="0" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="1" suppressLineNumbers="0" checked="0"><hh:align horizontal="JUSTIFY" vertical="BASELINE"/><hh:lineSpacing type="PERCENT" value="160" unit="HWPUNIT"/></hh:paraPr>' +
    '<hh:paraPr id="1" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="1" suppressLineNumbers="0" checked="0"><hh:align horizontal="CENTER" vertical="BASELINE"/><hh:lineSpacing type="PERCENT" value="150" unit="HWPUNIT"/></hh:paraPr>' +
    '</hh:paraProperties></hh:refList></hh:head>';

  const sectionXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core">' +
    sectionParts.join('\n') +
    '\n</hs:sec>';

  const contentHpf =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<opf:package xmlns:opf="http://www.idpf.org/2007/opf/" version="" unique-identifier="" id=""><opf:metadata><opf:title>${escapeXml(title)}</opf:title><opf:language>ko</opf:language><opf:meta name="creator" content="text">K-EPASS</opf:meta><opf:meta name="CreatedDate" content="text">${nowIso}</opf:meta></opf:metadata>` +
    '<opf:manifest><opf:item id="header" href="Contents/header.xml" media-type="application/xml"/><opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/></opf:manifest>' +
    '<opf:spine><opf:itemref idref="header" linear="yes"/><opf:itemref idref="section0" linear="yes"/></opf:spine></opf:package>';

  return buildStoredZip([
    { name: 'mimetype', content: 'application/hwp+zip' },
    { name: 'version.xml', content: versionXml },
    { name: 'META-INF/container.xml', content: containerXml },
    { name: 'Contents/content.hpf', content: contentHpf },
    { name: 'Contents/header.xml', content: headerXml },
    { name: 'Contents/section0.xml', content: sectionXml },
  ]);
}

function renderInlineHtmlSafe(raw) {
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)]+\))/g;
  let out = '';
  let last = 0;
  let m;
  const src = String(raw || '');
  while ((m = regex.exec(src)) !== null) {
    if (m.index > last) out += escapeXml(src.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('**') && tok.endsWith('**')) {
      out += `<strong>${escapeXml(tok.slice(2, -2))}</strong>`;
    } else if (tok.startsWith('`') && tok.endsWith('`')) {
      out += `<code>${escapeXml(tok.slice(1, -1))}</code>`;
    } else {
      const lm = tok.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
      if (lm) {
        out += `<a href="${escapeXml(lm[2])}" target="_blank" rel="noopener noreferrer">${escapeXml(lm[1])}</a>`;
      } else {
        out += escapeXml(tok);
      }
    }
    last = regex.lastIndex;
  }
  if (last < src.length) out += escapeXml(src.slice(last));
  return out;
}

export function exportReportToHtmlBlob(report, { approvalBox = false } = {}) {
  const title = report?.title || '교육정책 동향 보고서';
  const reportDate = report?.report_date || new Date().toISOString().slice(0, 10);
  const meta = report?.meta || {};
  const blocks = parseMdBlocks(report?.content || '');
  const parts = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      parts.push('</ul>');
      inList = false;
    }
  };

  for (const blk of blocks) {
    if (blk.type === 'h1') continue;
    if (blk.type === 'bullet') {
      if (!inList) {
        parts.push('<ul>');
        inList = true;
      }
      parts.push(`<li>${renderInlineHtmlSafe(blk.raw || blk.text)}</li>`);
      continue;
    }
    closeList();
    if (blk.type === 'h2') parts.push(`<h2>${escapeXml(blk.text)}</h2>`);
    else if (blk.type === 'h3') parts.push(`<h3>${escapeXml(blk.text)}</h3>`);
    else if (blk.type === 'quote') parts.push(`<blockquote>${renderInlineHtmlSafe(blk.raw || blk.text)}</blockquote>`);
    else if (blk.type === 'table') {
      const ths = blk.headers.map((h) => `<th>${escapeXml(h)}</th>`).join('');
      const trs = blk.rows.map((r) => `<tr>${r.map((c) => `<td>${escapeXml(c)}</td>`).join('')}</tr>`).join('');
      parts.push(`<table><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table>`);
    } else {
      parts.push(`<p>${renderInlineHtmlSafe(blk.raw || blk.text)}</p>`);
    }
  }
  closeList();

  const kpiHtml = meta.total_docs
    ? `<div class="kpi-grid">
        <div class="kpi"><span>분석 문서</span><strong>${Number(meta.total_docs)}건</strong></div>
        <div class="kpi"><span>주요 정책(HIGH)</span><strong>${Number(meta.high_impact_count || 0)}건</strong></div>
        <div class="kpi"><span>원문·첨부 전문</span><strong>${Number(meta.fulltext_count || 0)}건</strong></div>
        <div class="kpi"><span>예산·일정 확인</span><strong>${Number(meta.budget_count || 0)} / ${Number(meta.deadline_count || 0)}건</strong></div>
      </div>`
    : '';

  const approvalHtml = approvalBox
    ? '<table class="approval-box"><tr><th>결재</th><th>기안</th><th>검토</th><th>결재</th></tr><tr><td style="text-align:center;color:#64748b">서명</td><td></td><td></td><td></td></tr></table>'
    : '';

  const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeXml(title)}</title>
<style>
  @page { size: A4; margin: 18mm 16mm; }
  body { font-family: 'Malgun Gothic', 'Pretendard', -apple-system, sans-serif; color: #0f172a; background: #f8fafc; margin: 0; padding: 24px; line-height: 1.65; }
  .sheet { max-width: 820px; margin: 0 auto; background: #fff; padding: 36px 42px; border: 1px solid #e2e8f0; border-radius: 10px; }
  .header { border-bottom: 2px solid #1b365d; padding-bottom: 14px; margin-bottom: 20px; display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; }
  .kicker { font-size: 11px; font-weight: 700; color: #1d4ed8; }
  h1 { font-size: 22px; margin: 6px 0 4px; }
  .meta { font-size: 12px; color: #64748b; }
  .approval-box { width: 220px; border-collapse: collapse; font-size: 11px; flex-shrink: 0; }
  .approval-box th, .approval-box td { border: 1px solid #94a3b8; padding: 4px 6px; }
  .approval-box th { background: #f1f5f9; }
  .approval-box td { height: 34px; }
  .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 16px 0 22px; }
  .kpi { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; }
  .kpi span { display: block; font-size: 11px; color: #64748b; }
  .kpi strong { font-size: 17px; color: #1b365d; }
  h2 { font-size: 16px; color: #1b365d; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-top: 24px; break-after: avoid; }
  h3 { font-size: 13.5px; margin-top: 14px; break-after: avoid; }
  blockquote { margin: 8px 0 12px; padding: 8px 14px; border-left: 3px solid #2563eb; background: #f8fafc; color: #334155; font-size: 13px; break-inside: avoid; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0 16px; font-size: 12.5px; break-inside: avoid; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #eff6ff; color: #1b365d; font-weight: 700; }
  ul { padding-left: 20px; }
  li { margin-bottom: 4px; font-size: 13px; }
  code { background: #eff6ff; color: #1d4ed8; padding: 1px 5px; border-radius: 4px; font-size: 11.5px; }
  a { color: #1d4ed8; text-decoration: none; }
  @media print { body { background: #fff; padding: 0; } .sheet { border: none; padding: 0; max-width: 100%; } }
</style>
</head>
<body>
  <article class="sheet">
    <div class="header">
      <div>
        <div class="kicker">K-EPASS 교육정책 분석평가 지원시스템 · 공식 동향 보고서</div>
        <h1>${escapeXml(title)}</h1>
        <div class="meta">작성 기준일: ${escapeXml(reportDate)}</div>
      </div>
      ${approvalHtml}
    </div>
    ${kpiHtml}
    ${parts.join('\n')}
  </article>
</body>
</html>`;
  return new Blob([html], { type: 'text/html;charset=utf-8' });
}

export function downloadBlobFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
