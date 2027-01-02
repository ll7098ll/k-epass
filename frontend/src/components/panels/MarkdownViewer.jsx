import React from 'react';
import { ExternalLink } from 'lucide-react';

function isSafeHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

/**
 * 인라인 마크다운(링크, [#ID] 문서 인용 칩, 볼드, 이탤릭, 코드)을 안전하게 React 노드로 파싱합니다.
 * HTML 문자열 삽입 없이 순수 React 엘리먼트로만 렌더링하여 XSS 위험을 원천 차단합니다.
 */
function parseInline(text, onOpenPolicyById, keyPrefix = 'in') {
  if (!text) return null;

  const tokens = [];
  const regex =
    /(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|`\[#\d+\]`|\[#\d+\]|\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.substring(lastIndex, match.index));
    }
    const tokenStr = match[0];
    const key = `${keyPrefix}-${match.index}`;

    // 1. 마크다운 외부 링크 [라벨](https://...)
    if (tokenStr.startsWith('[') && tokenStr.includes('](') && tokenStr.endsWith(')')) {
      const mLink = tokenStr.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (mLink && isSafeHttpUrl(mLink[2])) {
        tokens.push(
          <a
            key={key}
            href={mLink[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="md-link"
          >
            <span>{mLink[1]}</span>
            <ExternalLink size={11} aria-hidden="true" className="md-link-icon" />
          </a>
        );
      } else {
        tokens.push(tokenStr);
      }
    }
    // 2. 인터랙티브 문서 인용 칩 `[#123]` 또는 [#123]
    else if (/^`?\[#(\d+)\]`?$/.test(tokenStr)) {
      const idMatch = tokenStr.match(/#(\d+)/);
      const docId = idMatch ? Number(idMatch[1]) : null;
      if (docId && typeof onOpenPolicyById === 'function') {
        tokens.push(
          <button
            key={key}
            type="button"
            onClick={() => onOpenPolicyById(docId)}
            className="md-doc-cite"
            title={`정책 문서 #${docId} 상세 보기`}
          >
            #{docId}
          </button>
        );
      } else {
        tokens.push(
          <code key={key} className="md-doc-cite-static">
            #{docId}
          </code>
        );
      }
    }
    // 3. 볼드 (**...**) — 내부 링크/인용도 재귀 지원
    else if (tokenStr.startsWith('**') && tokenStr.endsWith('**')) {
      tokens.push(
        <strong key={key}>
          {parseInline(tokenStr.slice(2, -2), onOpenPolicyById, `${key}-b`)}
        </strong>
      );
    }
    // 4. 인라인 코드 (`...`)
    else if (tokenStr.startsWith('`') && tokenStr.endsWith('`')) {
      tokens.push(<code key={key}>{tokenStr.slice(1, -1)}</code>);
    }
    // 5. 이탤릭 (*...*)
    else if (tokenStr.startsWith('*') && tokenStr.endsWith('*') && tokenStr.length > 2) {
      tokens.push(
        <em key={key}>
          {parseInline(tokenStr.slice(1, -1), onOpenPolicyById, `${key}-i`)}
        </em>
      );
    } else {
      tokens.push(tokenStr);
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.substring(lastIndex));
  }

  return tokens.length > 0 ? tokens : text;
}

function parseTableAlignments(separatorLine) {
  return separatorLine
    .split('|')
    .slice(1, -1)
    .map((col) => {
      const s = col.trim();
      if (s.startsWith(':') && s.endsWith(':')) return 'center';
      if (s.endsWith(':')) return 'right';
      return 'left';
    });
}

/**
 * MarkdownViewer: 표(정렬·키보드 스크롤 접근성 포함), 헤더, 구분선, 인용구, 목록,
 * 클릭 가능한 외부 링크 및 [#ID] 문서 드릴다운 칩을 렌더링하는 순수 React 컴포넌트
 */
export default function MarkdownViewer({ content, onOpenPolicyById }) {
  if (!content) return null;

  const rawLines = content.split('\n');
  const elements = [];
  let i = 0;
  let h2Counter = 0;

  while (i < rawLines.length) {
    const line = rawLines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      elements.push(<div key={`blank-${i}`} style={{ height: '6px' }} />);
      i++;
      continue;
    }

    if (trimmed === '---' || trimmed === '***' || trimmed === '___') {
      elements.push(<hr key={`hr-${i}`} className="md-divider" />);
      i++;
      continue;
    }

    // 표(Table) 블록
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableLines = [];
      while (
        i < rawLines.length &&
        rawLines[i].trim().startsWith('|') &&
        rawLines[i].trim().endsWith('|')
      ) {
        tableLines.push(rawLines[i].trim());
        i++;
      }

      if (tableLines.length > 0) {
        const headerCells = tableLines[0]
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim());

        let dataStartIndex = 1;
        let alignments = headerCells.map(() => 'left');
        if (tableLines.length > 1 && tableLines[1].replace(/[\s\-:|]/g, '') === '') {
          alignments = parseTableAlignments(tableLines[1]);
          dataStartIndex = 2;
        }

        const dataRows = tableLines.slice(dataStartIndex).map((r) =>
          r.split('|').slice(1, -1).map((c) => c.trim())
        );

        elements.push(
          <div
            key={`table-${i}`}
            tabIndex={0}
            role="region"
            aria-label="보고서 분석 데이터 표"
            className="table-responsive"
          >
            <table className="md-table">
              <thead>
                <tr>
                  {headerCells.map((h, hIdx) => (
                    <th
                      key={hIdx}
                      scope="col"
                      style={{ textAlign: alignments[hIdx] || 'left' }}
                    >
                      {parseInline(h, onOpenPolicyById, `th-${i}-${hIdx}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dataRows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        style={{ textAlign: alignments[cIdx] || 'left' }}
                      >
                        {parseInline(cell, onOpenPolicyById, `td-${i}-${rIdx}-${cIdx}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      continue;
    }

    if (trimmed.startsWith('# ')) {
      elements.push(
        <h1 key={`h1-${i}`}>{parseInline(trimmed.substring(2), onOpenPolicyById, `h1-${i}`)}</h1>
      );
      i++;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      const secId = `report-sec-${h2Counter}`;
      h2Counter += 1;
      elements.push(
        <h2 key={`h2-${i}`} id={secId}>
          {parseInline(trimmed.substring(3), onOpenPolicyById, `h2-${i}`)}
        </h2>
      );
      i++;
      continue;
    }
    if (trimmed.startsWith('### ')) {
      elements.push(
        <h3 key={`h3-${i}`}>{parseInline(trimmed.substring(4), onOpenPolicyById, `h3-${i}`)}</h3>
      );
      i++;
      continue;
    }
    if (trimmed.startsWith('#### ')) {
      elements.push(
        <h4 key={`h4-${i}`}>{parseInline(trimmed.substring(5), onOpenPolicyById, `h4-${i}`)}</h4>
      );
      i++;
      continue;
    }

    // 연속 인용구 (> ...) 그룹화
    if (trimmed.startsWith('> ')) {
      const quoteLines = [];
      const startIdx = i;
      while (i < rawLines.length && rawLines[i].trim().startsWith('> ')) {
        quoteLines.push(rawLines[i].trim().substring(2));
        i++;
      }
      elements.push(
        <blockquote key={`quote-${startIdx}`}>
          {quoteLines.map((ql, qIdx) => (
            <div key={qIdx} className={qIdx > 0 ? 'mt-1' : undefined}>
              {parseInline(ql, onOpenPolicyById, `q-${startIdx}-${qIdx}`)}
            </div>
          ))}
        </blockquote>
      );
      continue;
    }

    // 목록 (*, -, 1., 2.)
    if (trimmed.startsWith('* ') || trimmed.startsWith('- ') || /^\d+\.\s/.test(trimmed)) {
      const listItems = [];
      const isOrdered = /^\d+\.\s/.test(trimmed);
      const startIdx = i;

      while (
        i < rawLines.length &&
        (rawLines[i].trim().startsWith('* ') ||
          rawLines[i].trim().startsWith('- ') ||
          /^\d+\.\s/.test(rawLines[i].trim()))
      ) {
        const itemLine = rawLines[i].trim();
        const cleanContent = itemLine.replace(/^[*-]\s+|^\d+\.\s+/, '');
        listItems.push(cleanContent);
        i++;
      }

      if (isOrdered) {
        elements.push(
          <ol key={`ol-${startIdx}`}>
            {listItems.map((item, lIdx) => (
              <li key={lIdx}>{parseInline(item, onOpenPolicyById, `ol-${startIdx}-${lIdx}`)}</li>
            ))}
          </ol>
        );
      } else {
        elements.push(
          <ul key={`ul-${startIdx}`}>
            {listItems.map((item, lIdx) => (
              <li key={lIdx}>{parseInline(item, onOpenPolicyById, `ul-${startIdx}-${lIdx}`)}</li>
            ))}
          </ul>
        );
      }
      continue;
    }

    elements.push(
      <p key={`p-${i}`}>{parseInline(trimmed, onOpenPolicyById, `p-${i}`)}</p>
    );
    i++;
  }

  return <div className="markdown-report-content">{elements}</div>;
}
