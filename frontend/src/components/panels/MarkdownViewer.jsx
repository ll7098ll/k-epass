import React from 'react';

/**
 * 인라인 마크다운 (볼드, 코드, 링크 등)을 안전하게 React 노드로 파싱합니다.
 */
function parseInline(text) {
  if (!text) return null;

  // 정규식 토큰 분할: **볼드**, `코드`
  const tokens = [];

  const regex = /(\*\*.*?\*\*|`.*?`)/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    // 매치 이전 일반 텍스트
    if (match.index > lastIndex) {
      tokens.push(text.substring(lastIndex, match.index));
    }
    const tokenStr = match[0];
    if (tokenStr.startsWith('**') && tokenStr.endsWith('**')) {
      tokens.push(
        <strong key={match.index}>
          {tokenStr.slice(2, -2)}
        </strong>
      );
    } else if (tokenStr.startsWith('`') && tokenStr.endsWith('`')) {
      tokens.push(
        <code key={match.index}>
          {tokenStr.slice(1, -1)}
        </code>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.substring(lastIndex));
  }

  return tokens.length > 0 ? tokens : text;
}

/**
 * MarkdownViewer: 표(Table), 헤더, 구분선, 인용구, 목록 등을 전문적으로 렌더링하는 순수 React 컴포넌트
 */
export default function MarkdownViewer({ content }) {
  if (!content) return null;

  const rawLines = content.split('\n');
  const elements = [];
  let i = 0;
  let h2Counter = 0;

  while (i < rawLines.length) {
    const line = rawLines[i];
    const trimmed = line.trim();

    // 1. 빈 줄 건너뛰기
    if (!trimmed) {
      elements.push(<div key={`blank-${i}`} style={{ height: '6px' }} />);
      i++;
      continue;
    }

    // 2. 구분선 (--- 또는 ***)
    if (trimmed === '---' || trimmed === '***' || trimmed === '___') {
      elements.push(<hr key={`hr-${i}`} className="md-divider" />);
      i++;
      continue;
    }

    // 3. 표 (Table) 블록 감지 (| 로 시작하고 끝나는 라인)
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableLines = [];
      while (i < rawLines.length && rawLines[i].trim().startsWith('|') && rawLines[i].trim().endsWith('|')) {
        tableLines.push(rawLines[i].trim());
        i++;
      }

      if (tableLines.length > 0) {
        const headerRow = tableLines[0];
        const headerCells = headerRow
          .split('|')
          .slice(1, -1)
          .map(c => c.trim());

        // 두 번째 줄이 구분선 (|:---|---:| 등)인지 확인
        let dataStartIndex = 1;
        if (tableLines.length > 1 && tableLines[1].replace(/[\s\-:|]/g, '') === '') {
          dataStartIndex = 2;
        }

        const dataRows = tableLines.slice(dataStartIndex).map(r => 
          r.split('|').slice(1, -1).map(c => c.trim())
        );

        elements.push(
          <div key={`table-${i}`} className="table-responsive">
            <table className="md-table">
              <thead>
                <tr>
                  {headerCells.map((h, hIdx) => (
                    <th key={hIdx}>{parseInline(h)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dataRows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx}>{parseInline(cell)}</td>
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

    // 4. 제목 (H1, H2, H3, H4)
    if (trimmed.startsWith('# ')) {
      elements.push(<h1 key={`h1-${i}`}>{parseInline(trimmed.substring(2))}</h1>);
      i++;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      const secId = `report-sec-${h2Counter}`;
      h2Counter += 1;
      elements.push(
        <h2 key={`h2-${i}`} id={secId}>
          {parseInline(trimmed.substring(3))}
        </h2>
      );
      i++;
      continue;
    }
    if (trimmed.startsWith('### ')) {
      elements.push(<h3 key={`h3-${i}`}>{parseInline(trimmed.substring(4))}</h3>);
      i++;
      continue;
    }
    if (trimmed.startsWith('#### ')) {
      elements.push(<h4 key={`h4-${i}`}>{parseInline(trimmed.substring(5))}</h4>);
      i++;
      continue;
    }

    // 5. 인용구 (> ...)
    if (trimmed.startsWith('> ')) {
      elements.push(
        <blockquote key={`quote-${i}`}>
          {parseInline(trimmed.substring(2))}
        </blockquote>
      );
      i++;
      continue;
    }

    // 6. 목록 아이템 (*, -, 1., 2.)
    if (trimmed.startsWith('* ') || trimmed.startsWith('- ') || /^\d+\.\s/.test(trimmed)) {
      const listItems = [];
      const isOrdered = /^\d+\.\s/.test(trimmed);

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
          <ol key={`ol-${i}`}>
            {listItems.map((item, lIdx) => (
              <li key={lIdx}>{parseInline(item)}</li>
            ))}
          </ol>
        );
      } else {
        elements.push(
          <ul key={`ul-${i}`}>
            {listItems.map((item, lIdx) => (
              <li key={lIdx}>{parseInline(item)}</li>
            ))}
          </ul>
        );
      }
      continue;
    }

    // 7. 일반 단락
    elements.push(
      <p key={`p-${i}`}>
        {parseInline(trimmed)}
      </p>
    );
    i++;
  }

  return (
    <div className="markdown-report-content">
      {elements}
    </div>
  );
}
