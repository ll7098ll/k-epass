import React, { useMemo, useState } from 'react';
import { getCategoryLabel } from '../../constants/categories';

const TONE_COLORS = [
  'var(--tone-0)',
  'var(--tone-1)',
  'var(--tone-2)',
  'var(--tone-3)',
];

const VIEW_W = 760;
const VIEW_H = 420;

function estimateWordBox(text, fontSize) {
  let widthUnits = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) {
      widthUnits += 0.98;
    } else if (code === 32 || text[i] === '·') {
      widthUnits += 0.42;
    } else if (code >= 65 && code <= 90) {
      widthUnits += 0.7;
    } else {
      widthUnits += 0.56;
    }
  }
  const w = Math.max(38, widthUnits * fontSize) + 20;
  const h = fontSize * 1.32 + 10;
  return { w, h };
}

function boxesOverlap(a, b) {
  return !(
    a.x + a.w / 2 < b.x - b.w / 2 ||
    a.x - a.w / 2 > b.x + b.w / 2 ||
    a.y + a.h / 2 < b.y - b.h / 2 ||
    a.y - a.h / 2 > b.y + b.h / 2
  );
}

export default function KeywordWordCloud({
  words = [],
  selectedKeyword = null,
  onSelectKeyword,
}) {
  const [hovered, setHovered] = useState(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });

  const placedWords = useMemo(() => {
    if (!words || words.length === 0) return [];

    const list = words.slice(0, 42);
    const maxCount = Math.max(...list.map((w) => w.count), 1);
    const minCount = Math.min(...list.map((w) => w.count), 1);

    const cx = VIEW_W / 2;
    const cy = VIEW_H / 2;
    const placed = [];

    const tryPlace = (item, idx, fontSize, fontWeight) => {
      const { w, h } = estimateWordBox(item.text, fontSize);
      const startAngle = (idx * 2.399963) % (Math.PI * 2);

      for (let step = 0; step < 560; step += 1) {
        const t = step * 0.24;
        const r = step === 0 ? 0 : 4.2 * t;
        const angle = startAngle + t;
        const x = cx + Math.cos(angle) * r * 1.44;
        const y = cy + Math.sin(angle) * r * 0.85;

        if (
          x - w / 2 < 16 ||
          x + w / 2 > VIEW_W - 16 ||
          y - h / 2 < 16 ||
          y + h / 2 > VIEW_H - 16
        ) {
          continue;
        }

        const candidate = { x, y, w, h };
        let overlaps = false;
        for (let j = 0; j < placed.length; j += 1) {
          if (boxesOverlap(candidate, placed[j])) {
            overlaps = true;
            break;
          }
        }
        if (!overlaps) {
          return { ...item, x, y, w, h, fontSize, fontWeight };
        }
      }
      return null;
    };

    list.forEach((item, idx) => {
      const norm =
        maxCount === minCount
          ? list.length > 20
            ? 0.3
            : list.length > 10
              ? 0.44
              : 0.58
          : Math.sqrt((item.count - minCount) / (maxCount - minCount));
      const fontSize = Math.round(13 + norm * 25);
      const fontWeight = norm > 0.6 ? 800 : norm > 0.3 ? 650 : 500;

      let chosen = tryPlace(item, idx, fontSize, fontWeight);
      if (!chosen && fontSize > 13) {
        chosen = tryPlace(item, idx, Math.max(12, Math.round(fontSize * 0.78)), fontWeight);
      }

      if (chosen) placed.push(chosen);
    });

    return placed;
  }, [words]);

  const effectiveHovered = useMemo(
    () => (hovered && placedWords.some((w) => w.text === hovered) ? hovered : null),
    [hovered, placedWords]
  );

  const activeFocusWord = effectiveHovered || selectedKeyword;
  const activeRelatedSet = useMemo(() => {
    if (!activeFocusWord) return null;
    const target = placedWords.find((w) => w.text === activeFocusWord);
    if (!target) return null;
    const set = new Set([target.text]);
    (target.related || []).forEach((r) => set.add(r.keyword));
    return set;
  }, [activeFocusWord, placedWords]);

  const hoveredObj = useMemo(
    () => (effectiveHovered ? placedWords.find((w) => w.text === effectiveHovered) : null),
    [effectiveHovered, placedWords]
  );

  if (!words || words.length === 0) {
    return (
      <div className="obsidian-dot-canvas flex min-h-[460px] items-center justify-center">
        <p className="text-[13px] text-[var(--text-muted)]">표시할 키워드가 없습니다.</p>
      </div>
    );
  }

  return (
    <div
      className="obsidian-dot-canvas relative flex min-h-[460px] sm:min-h-[500px] items-center justify-center overflow-hidden"
      onMouseMove={(e) => {
        if (!effectiveHovered) return;
        const rect = e.currentTarget.getBoundingClientRect();
        setTooltipPos({
          x: Math.min(rect.width - 220, Math.max(12, e.clientX - rect.left + 14)),
          y: Math.min(rect.height - 104, Math.max(12, e.clientY - rect.top - 10)),
        });
      }}
      onMouseLeave={() => setHovered(null)}
    >
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="block h-full w-full max-h-[500px]"
        role="img"
        aria-label="교육정책 주요 키워드 클라우드"
      >
        {placedWords.map((w) => {
          const isSelected = selectedKeyword === w.text;
          const isHovered = effectiveHovered === w.text;
          const isHighlighted = !activeRelatedSet || activeRelatedSet.has(w.text);
          const color = TONE_COLORS[(w.cluster || 0) % TONE_COLORS.length];

          return (
            <g
              key={w.text}
              transform={`translate(${w.x}, ${w.y})`}
              style={{
                cursor: 'pointer',
                opacity: isHighlighted ? 1 : 0.16,
                transition: 'opacity 0.18s ease',
              }}
              onMouseEnter={() => setHovered(w.text)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => onSelectKeyword && onSelectKeyword(w.text)}
            >
              {(isSelected || isHovered) && (
                <rect
                  x={-w.w / 2 + 2}
                  y={-w.h / 2 + 2}
                  width={w.w - 4}
                  height={w.h - 4}
                  rx={8}
                  fill="var(--accent-soft)"
                  stroke={isSelected ? color : 'var(--accent-border)'}
                  strokeWidth={isSelected ? 1.4 : 0.9}
                />
              )}
              <text
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={w.fontSize}
                fontWeight={w.fontWeight}
                fill={color}
                style={{
                  userSelect: 'none',
                  letterSpacing: '-0.025em',
                }}
              >
                {w.text}
              </text>
            </g>
          );
        })}
      </svg>

      {hoveredObj && (
        <div
          className="pointer-events-none absolute z-20 min-w-[165px] max-w-[235px] rounded-[11px] border border-[var(--border-strong)] bg-[var(--bg-glass)] p-2.5 backdrop-blur-md shadow-[var(--shadow-md)]"
          style={{ left: `${tooltipPos.x}px`, top: `${tooltipPos.y}px` }}
        >
          <div className="mb-1 flex items-center justify-between gap-2.5">
            <strong className="text-[13px] font-bold text-[var(--text-primary)]">
              #{hoveredObj.text}
            </strong>
            <span className="text-[11.5px] font-bold text-[var(--accent)] tabular-nums">
              {hoveredObj.count}건 ({hoveredObj.share}%)
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
            {hoveredObj.facet_label && (
              <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                {hoveredObj.facet_label}
              </span>
            )}
            <span>{getCategoryLabel(hoveredObj.category)}</span>
          </div>
          {hoveredObj.related && hoveredObj.related.length > 0 && (
            <div className="mt-1.5 border-t border-[var(--border-subtle)] pt-1.5 text-[11px] text-[var(--text-secondary)]">
              연관: {hoveredObj.related.slice(0, 3).map((r) => r.keyword).join(', ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
