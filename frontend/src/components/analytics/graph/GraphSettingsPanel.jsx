import React from 'react';
import {
  RotateCcw,
  Play,
  X,
  SlidersHorizontal,
  Filter,
  Palette,
  Eye,
  Atom,
} from 'lucide-react';
import { FORCE_DEFAULTS } from './graphConfig';
import { Button } from '../../ui/Button';
import {
  AppSwitch,
  AppSlider,
  AppAccordionRoot,
  AppAccordionItem,
} from '../../ui/Controls';
import { cn } from '../../../lib/cn';

function RangeRow({ label, value, min, max, step, displayValue, onChange }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[11.5px] text-[var(--text-secondary)]">
        <span>{label}</span>
        <span className="font-mono text-[10.5px] font-bold text-[var(--accent)] tabular-nums">
          {displayValue ?? value}
        </span>
      </div>
      <AppSlider
        value={value}
        min={min}
        max={max}
        step={step}
        onValueChange={onChange}
        ariaLabel={label}
      />
    </div>
  );
}

function ToggleRow({ label, hint, checked, onChange }) {
  return (
    <div
      onClick={() => onChange(!checked)}
      className="flex items-center justify-between gap-2.5 cursor-pointer select-none py-0.5"
    >
      <div className="flex flex-col gap-0.5 min-w-0">
        <span className="text-[11.5px] font-semibold text-[var(--text-primary)] leading-tight">
          {label}
        </span>
        {hint && (
          <span className="text-[10px] text-[var(--text-muted)] leading-tight">{hint}</span>
        )}
      </div>
      <div onClick={(e) => e.stopPropagation()}>
        <AppSwitch checked={checked} onCheckedChange={onChange} ariaLabel={label} size="sm" />
      </div>
    </div>
  );
}

export default function GraphSettingsPanel({
  settings,
  onChangeSetting,
  onResetForces,
  onClose,
  minEdge,
  onChangeMinEdge,
  topN,
  onChangeTopN,
  includeDocs,
  onToggleIncludeDocs,
  orphanCount = 0,
  docCount = 0,
  canTimelapse = false,
  onOpenTimelapse,
}) {
  return (
    <div
      role="dialog"
      aria-label="연결망 그래프 설정"
      className={cn(
        'absolute z-24 flex flex-col overflow-hidden rounded-[14px]',
        'border border-[var(--border-strong)] bg-[var(--bg-glass)] backdrop-blur-xl shadow-[var(--shadow-lg)]',
        'left-2.5 right-2.5 bottom-2.5 max-h-[62%] sm:left-auto sm:top-13 sm:right-3 sm:bottom-auto sm:w-[276px] sm:max-h-[calc(100%-64px)]'
      )}
    >
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-default)] px-3 py-2.5">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-primary)]">
          <SlidersHorizontal size={13} className="text-[var(--accent)]" />
          <span>그래프 스튜디오 설정</span>
        </span>
        <Button variant="ghost" size="iconXs" onClick={onClose} aria-label="설정 닫기">
          <X size={14} />
        </Button>
      </div>

      <div className="overflow-y-auto">
        <AppAccordionRoot defaultValue={['filters', 'display']}>
          {/* 1. Filters */}
          <AppAccordionItem value="filters" title="필터 (Filters)" icon={Filter}>
            {onChangeTopN && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                  키워드 규모
                </span>
                <div className="inline-flex rounded-[7px] bg-[var(--bg-subtle)] p-0.5 gap-0.5">
                  {[50, 90, 140].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onChangeTopN(val)}
                      className={cn(
                        'rounded-[5px] px-2 py-0.5 text-[10.5px] font-semibold tabular-nums transition-colors',
                        topN === val
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      {val}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {onChangeMinEdge && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">
                  최소 동시출현
                </span>
                <div className="inline-flex rounded-[7px] bg-[var(--bg-subtle)] p-0.5 gap-0.5">
                  {[1, 2, 3].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onChangeMinEdge(val)}
                      className={cn(
                        'rounded-[5px] px-2 py-0.5 text-[10.5px] font-semibold tabular-nums transition-colors',
                        minEdge === val
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      {val}회+
                    </button>
                  ))}
                </div>
              </div>
            )}

            <ToggleRow
              label="고립 노드 표시"
              hint={orphanCount > 0 ? `미연결 키워드 ${orphanCount}개` : '모두 연결됨'}
              checked={settings.showOrphans}
              onChange={(val) => onChangeSetting('showOrphans', val)}
            />

            <ToggleRow
              label="정책 문서 노드 함께 보기"
              hint={
                settings.showDocNodes && docCount > 0
                  ? `교량 문서 ${docCount}건 연결 중`
                  : '노트+태그 하이브리드 모드'
              }
              checked={Boolean(includeDocs && settings.showDocNodes)}
              onChange={(val) => {
                onChangeSetting('showDocNodes', val);
                if (onToggleIncludeDocs) onToggleIncludeDocs(val);
              }}
            />
          </AppAccordionItem>

          {/* 2. Groups */}
          <AppAccordionItem value="groups" title="그룹 색상 (Groups)" icon={Palette}>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'cluster', label: '의제 군집', desc: '커뮤니티' },
                { id: 'category', label: '정책 분야', desc: '12대 분야' },
                { id: 'recency', label: '최근 동향', desc: '14일 급등' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeSetting('colorBy', opt.id)}
                  className={cn(
                    'flex flex-col items-center gap-0.5 rounded-[9px] border px-1.5 py-2 text-center transition-colors',
                    settings.colorBy === opt.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)]'
                  )}
                >
                  <span className="text-[11px] font-bold text-[var(--text-primary)]">
                    {opt.label}
                  </span>
                  <span className="text-[9.5px] text-[var(--text-muted)]">{opt.desc}</span>
                </button>
              ))}
            </div>
            {settings.colorBy === 'recency' && (
              <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-[10px] text-[var(--text-muted)] pt-1">
                <span className="inline-flex items-center gap-1">
                  <i className="h-2 w-2 rounded-full bg-[var(--status-alert)]" /> 급상승(60%+)
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="h-2 w-2 rounded-full bg-[var(--status-warm)]" /> 활성(30%+)
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="h-2 w-2 rounded-full bg-[var(--accent)]" /> 최근 등장
                </span>
              </div>
            )}
          </AppAccordionItem>

          {/* 3. Display */}
          <AppAccordionItem value="display" title="표시 (Display)" icon={Eye}>
            <RangeRow
              label="텍스트 페이드 임계값"
              value={settings.textFadeThreshold}
              min={0.35}
              max={2.0}
              step={0.05}
              displayValue={`${Math.round(settings.textFadeThreshold * 100)}%`}
              onChange={(v) => onChangeSetting('textFadeThreshold', v)}
            />
            <RangeRow
              label="노드 크기"
              value={settings.nodeSizeScale}
              min={0.65}
              max={1.75}
              step={0.05}
              displayValue={`${settings.nodeSizeScale.toFixed(2)}×`}
              onChange={(v) => onChangeSetting('nodeSizeScale', v)}
            />
            <RangeRow
              label="연결선 굵기"
              value={settings.linkThickness}
              min={0.4}
              max={2.2}
              step={0.1}
              displayValue={`${settings.linkThickness.toFixed(1)}×`}
              onChange={(v) => onChangeSetting('linkThickness', v)}
            />

            <ToggleRow
              label="2-Hop 간접 이웃 표시"
              hint="호버·선택 시 2단계 연결 강조"
              checked={settings.showTwoHop}
              onChange={(val) => onChangeSetting('showTwoHop', val)}
            />

            <ToggleRow
              label="부드러운 곡선 연결선"
              hint="직선 대신 베지어 곡선 적용"
              checked={settings.curvedLinks}
              onChange={(val) => onChangeSetting('curvedLinks', val)}
            />

            {canTimelapse && onOpenTimelapse && (
              <Button
                variant="active"
                size="xs"
                className="w-full mt-1"
                onClick={onOpenTimelapse}
              >
                <Play size={11.5} />
                <span>시간순 타임랩스 재생</span>
              </Button>
            )}
          </AppAccordionItem>

          {/* 4. Forces */}
          <AppAccordionItem value="forces" title="물리 힘 (Forces)" icon={Atom}>
            <RangeRow
              label="중심 인력 (Center)"
              value={settings.centerForce}
              min={0.08}
              max={1.0}
              step={0.02}
              displayValue={settings.centerForce.toFixed(2)}
              onChange={(v) => onChangeSetting('centerForce', v)}
            />
            <RangeRow
              label="노드 척력 (Repel)"
              value={settings.repelForce}
              min={0.3}
              max={2.4}
              step={0.05}
              displayValue={`${settings.repelForce.toFixed(2)}×`}
              onChange={(v) => onChangeSetting('repelForce', v)}
            />
            <RangeRow
              label="연결 장력 (Link Force)"
              value={settings.linkForce}
              min={0.2}
              max={1.8}
              step={0.05}
              displayValue={`${settings.linkForce.toFixed(2)}×`}
              onChange={(v) => onChangeSetting('linkForce', v)}
            />
            <RangeRow
              label="연결 거리 (Link Distance)"
              value={settings.linkDistance}
              min={0.45}
              max={2.2}
              step={0.05}
              displayValue={`${settings.linkDistance.toFixed(2)}×`}
              onChange={(v) => onChangeSetting('linkDistance', v)}
            />

            <Button
              variant="secondary"
              size="xs"
              className="w-full mt-1"
              onClick={() => onResetForces(FORCE_DEFAULTS)}
            >
              <RotateCcw size={11} />
              <span>물리 기본값 복원</span>
            </Button>
          </AppAccordionItem>
        </AppAccordionRoot>
      </div>
    </div>
  );
}
