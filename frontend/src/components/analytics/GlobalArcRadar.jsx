import React from 'react';
import { Globe2, Building2 } from 'lucide-react';
import OdometerNumber from '../hud/OdometerNumber';
import { Badge } from '../ui/Badge';
import { AppTooltip } from '../ui/Tooltip';
import { getCategoryLabel, getCategoryColorVar } from '../../constants/categories';
import { getCategoryIcon, shortenSourceName } from '../../constants/categoryIcons';
import { cn } from '../../lib/cn';

/**
 * Lens 2: 국내 vs 글로벌 베지어 아크 레이더 보드
 * - 상단 11대 실질 도메인 아이콘 도크
 * - 중앙 KR 허브 ↔ 해외 국가/국제기구 애니메이션 데이터 아크
 * - 하단 압축 좌우 비교 도시에
 */
export default function GlobalArcRadar({
  globalData,
  selectedDomain,
  setSelectedDomain,
  onOpenPolicyById,
  calmMode = false,
}) {
  const overview = globalData?.domain_overview || [];
  const domSide = globalData?.domestic || { count: 0, top_keywords: [], highlights: [] };
  const globSide = globalData?.global || { count: 0, top_keywords: [], countries: [], highlights: [] };
  const shared = globalData?.shared_concepts || [];
  const activeDomain = globalData?.active_domain || selectedDomain;

  const countries = (globSide.countries || []).slice(0, 7);
  const maxCountry = Math.max(...countries.map((c) => c.count || 1), 1);

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3.5 pb-20 md:pb-4">
      {/* 1. 도메인 아이콘 도크 */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5 shrink-0">
        {overview.map((item) => {
          const Icon = getCategoryIcon(item.domain);
          const color = getCategoryColorVar(item.domain);
          const active = activeDomain === item.domain;
          return (
            <AppTooltip
              key={item.domain}
              content={`${getCategoryLabel(item.domain)} · KR ${item.domestic_count} / GLB ${item.global_count}`}
            >
              <button
                type="button"
                onClick={() => setSelectedDomain(item.domain)}
                className={cn(
                  'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] border px-2.5 text-[11.5px] font-medium transition-colors',
                  active
                    ? 'border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                )}
              >
                <Icon size={13} style={{ color: active ? 'var(--accent)' : color }} />
                <span>{getCategoryLabel(item.domain)}</span>
                <span className="font-mono text-[10px] text-[var(--text-dim)] tabular-nums">
                  {item.domestic_count}/{item.global_count}
                </span>
              </button>
            </AppTooltip>
          );
        })}
      </div>

      {/* 2. 중앙 KR ↔ Global 베지어 아크 레이더 SVG */}
      <div className="hud-grid-bg hud-corner-frame relative shrink-0 overflow-hidden rounded-[12px] border border-[var(--border-default)] px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="hud-mono-label text-[var(--accent)]">GLOBAL ARC TELEMETRY</span>
            <Badge variant="accent" size="xs">
              {getCategoryLabel(activeDomain)}
            </Badge>
          </div>
          <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
            <span className="text-[var(--accent)]">
              KR <OdometerNumber value={domSide.count} className="font-bold" />
            </span>
            <span className="text-[var(--text-dim)]">/</span>
            <span className="text-[var(--signal)]">
              GLB <OdometerNumber value={globSide.count} className="font-bold" />
            </span>
          </div>
        </div>

        <svg
          viewBox="0 0 860 190"
          className="mt-1 h-[155px] sm:h-[175px] w-full"
          role="img"
          aria-label="한국과 해외 교육정책 연결 아크 레이더"
        >
          {/* 배경 레이더 아크 */}
          <g stroke="var(--border-strong)" strokeOpacity="0.24" fill="none" strokeDasharray="3 6">
            <circle cx="145" cy="95" r="58" strokeWidth="0.8" />
            <circle cx="145" cy="95" r="92" strokeWidth="0.7" />
          </g>

          {/* 한국 허브 → 글로벌 국가 아크 빔 */}
          {countries.map((c, idx) => {
            const total = Math.max(countries.length, 1);
            const y = total === 1 ? 95 : 26 + (idx / (total - 1)) * 138;
            const x = 675 + (idx % 2 === 0 ? 0 : 32);
            const ctrlX = 415;
            const ctrlY = 95 + (y - 95) * 0.35 - 14;
            const ratio = (c.count || 1) / maxCountry;
            const label = String(c.region || '').replace(/^해외\/|^국제기구\//, '');

            return (
              <g key={c.region}>
                <path
                  d={`M 168 95 Q ${ctrlX} ${ctrlY} ${x - 10} ${y}`}
                  fill="none"
                  stroke="var(--signal)"
                  strokeOpacity={0.28 + ratio * 0.55}
                  strokeWidth={1 + ratio * 2.2}
                  strokeDasharray="6 6"
                  className={!calmMode ? 'hud-dash-stream' : undefined}
                />
                <circle
                  cx={x}
                  cy={y}
                  r={4 + ratio * 4}
                  fill="var(--signal)"
                  fillOpacity="0.25"
                  stroke="var(--signal)"
                  strokeWidth="1.4"
                />
                <circle cx={x} cy={y} r="2.5" fill="var(--signal)" />
                <text
                  x={x + 14}
                  y={y + 3.5}
                  className="font-sans"
                  style={{ fontSize: '11px', fontWeight: 600, fill: 'var(--text-primary)' }}
                >
                  {label}
                </text>
                <text
                  x={x + 92}
                  y={y + 3.5}
                  className="font-mono tabular-nums"
                  style={{ fontSize: '10.5px', fontWeight: 700, fill: 'var(--signal)' }}
                >
                  {c.count}
                </text>
              </g>
            );
          })}

          {/* 좌측 대한민국 중앙 허브 오비탈 */}
          <g transform="translate(145, 95)">
            <circle
              r="36"
              fill="none"
              stroke="var(--accent)"
              strokeOpacity="0.45"
              strokeWidth="1.2"
              strokeDasharray="4 6"
              className={!calmMode ? 'hud-spin-slow' : undefined}
            />
            <circle
              r="26"
              fill="var(--bg-glass-strong)"
              stroke="var(--accent)"
              strokeWidth="1.6"
            />
            <text
              y="-3"
              textAnchor="middle"
              className="font-mono"
              style={{ fontSize: '10px', fontWeight: 700, fill: 'var(--accent)' }}
            >
              KR HUB
            </text>
            <text
              y="12"
              textAnchor="middle"
              className="font-mono tabular-nums"
              style={{ fontSize: '13px', fontWeight: 800, fill: 'var(--text-primary)' }}
            >
              {domSide.count}
            </text>
          </g>
        </svg>

        {/* 한·영 교차 핵심 개념 브리지 */}
        {shared.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2">
            <span className="hud-mono-label text-[var(--text-dim)] mr-1">BRIDGE</span>
            {shared.slice(0, 6).map((sc) => (
              <Badge key={sc.global_term} variant="accent" size="xs" className="font-mono">
                {sc.domestic_term} ↔ {sc.global_term} ({sc.domestic_count}/{sc.global_count})
              </Badge>
            ))}
          </div>
        )}
      </div>

      {/* 3. 좌우 압축 도시에 스트림 */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 min-h-0">
        {/* 대한민국 */}
        <section className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)]/80 p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--accent)]">
              <Building2 size={13} />
              <span>대한민국</span>
            </span>
            <div className="flex flex-wrap gap-1">
              {(domSide.top_keywords || []).slice(0, 4).map((k) => (
                <span
                  key={k.keyword}
                  className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-muted)]"
                >
                  #{k.keyword}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            {domSide.highlights.length === 0 ? (
              <p className="py-6 text-center text-[12px] text-[var(--text-muted)]">국내 자료 없음</p>
            ) : (
              domSide.highlights.slice(0, 6).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onOpenPolicyById && onOpenPolicyById(d.id)}
                  className="hud-row rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 px-3 py-2 text-left"
                >
                  <div className="flex items-center justify-between font-mono text-[10px] text-[var(--text-muted)]">
                    <span className="font-sans font-semibold text-[var(--accent)]">
                      {shortenSourceName(d.source_name)}
                    </span>
                    <span>{d.published_date}</span>
                  </div>
                  <div className="mt-0.5 line-clamp-1 text-[12.5px] font-semibold text-[var(--text-primary)]">
                    {d.title}
                  </div>
                </button>
              ))
            )}
          </div>
        </section>

        {/* 해외 · 국제기구 */}
        <section className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)]/80 p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--signal)]">
              <Globe2 size={13} />
              <span>해외 · OECD · UNESCO · arXiv</span>
            </span>
            <span className="font-mono text-[11px] font-bold text-[var(--signal)] tabular-nums">
              {globSide.count}
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            {globSide.highlights.length === 0 ? (
              <p className="py-6 text-center text-[12px] text-[var(--text-muted)]">
                해당 영역 해외 자료 없음
              </p>
            ) : (
              globSide.highlights.slice(0, 6).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => onOpenPolicyById && onOpenPolicyById(d.id)}
                  className="hud-row rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 px-3 py-2 text-left"
                >
                  <div className="flex items-center justify-between font-mono text-[10px] text-[var(--text-muted)]">
                    <span className="font-sans font-semibold text-[var(--signal)]">
                      {shortenSourceName(d.source_name)} · {d.region}
                    </span>
                    <span>{d.published_date}</span>
                  </div>
                  <div className="mt-0.5 line-clamp-1 text-[12.5px] font-semibold text-[var(--text-primary)]">
                    {d.title}
                  </div>
                </button>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
