import React, { useState, useEffect, useMemo, useCallback } from 'react';
import TelemetryDock from './TelemetryDock';
import TacticalMapStage from './TacticalMapStage';
import IntelStreamDock from './IntelStreamDock';
import { apiFetch } from '../../api/client';
import { isGlobalRegion } from '../../data/geo/geoRegistry';
import { cn } from '../../lib/cn';

/**
 * K-EPASS 1번 작전 모듈 — OPS CENTER (J.A.R.V.I.S. 통합 상황실).
 * - 좌측 텔레메트리 독 · 중앙 60fps 전략 지도(대한민국 16시도 기본 ↔ 세계 ↔ 3D 글로브) · 우측 라이브 인텔 스트림 3분할
 * - 모든 패널 간 실시간 양방향 크로스필터링 + SSE 패킷 핑 + 채널 LED 레이저 핑 연동
 */
export default function OpsCenterView({
  theme = 'light',
  shouldAnimate = true,
  motionPaused = false,
  mapMode = 'korea',
  onChangeMapMode,
  documents = [],
  allDocuments = [],
  bookmarks = [],
  trends = null,
  stats = null,
  liveEvents = [],
  ssePulses = [],
  scanningSource = null,
  liveSavedCount = 0,
  selectedCategory = '전체',
  setSelectedCategory,
  selectedDocType = '전체',
  setSelectedDocType,
  selectedRegion = '전체',
  setSelectedRegion,
  selectedImpactLevel = '전체',
  setSelectedImpactLevel,
  selectedDaysAgo = null,
  setSelectedDaysAgo,
  leftCollapsed = false,
  setLeftCollapsed,
  rightCollapsed = false,
  setRightCollapsed,
  mapFullscreen = false,
  setMapFullscreen,
  onOpenPolicy,
  onToggleBookmark,
  onOpenCollect,
  onNavigateView,
  onJumpToCompare,
  onJumpToGraph,
  onGenerateRegionReport,
  onOpenWatchWithRegion,
  onFilterByKeyword,
  playCue,
}) {
  const [channelHealth, setChannelHealth] = useState(null);
  const [hoveredBurstKw, setHoveredBurstKw] = useState(null);
  const [hoveredChannel, setHoveredChannel] = useState(null);
  const [laserPulses, setLaserPulses] = useState([]);

  // 42채널 헬스 매트릭스 데이터 조회
  useEffect(() => {
    let active = true;
    apiFetch('/api/channels/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) setChannelHealth(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [liveSavedCount]);

  // 지도 집계용 문서 풀 (지역 필터 이전 기준의 넓은 문서셋을 사용해 다른 시도 분포가 사라지지 않게 함)
  const mapDocuments = useMemo(() => {
    const pool = allDocuments.length > 0 ? allDocuments : documents;
    return pool.filter((d) => {
      if (selectedCategory !== '전체' && d.category !== selectedCategory) return false;
      if (selectedDocType !== '전체' && (d.doc_type || 'press') !== selectedDocType) return false;
      if (selectedImpactLevel !== '전체' && (d.impact_level || 'MEDIUM') !== selectedImpactLevel) {
        return false;
      }
      return true;
    });
  }, [allDocuments, documents, selectedCategory, selectedDocType, selectedImpactLevel]);

  // Burst 키워드 또는 채널 LED 호버 시 지도 동시 점등 대상 지역 계산
  const highlightedRegions = useMemo(() => {
    const set = new Set();
    if (hoveredChannel?.region) {
      set.add(hoveredChannel.region);
    }
    if (hoveredBurstKw) {
      const q = hoveredBurstKw.toLowerCase();
      mapDocuments.forEach((d) => {
        const hay = `${d.title || ''} ${d.translated_title || ''} ${d.keywords || ''}`.toLowerCase();
        if (hay.includes(q) && d.region) {
          set.add(d.region);
        }
      });
    }
    return set.size > 0 ? set : null;
  }, [hoveredChannel, hoveredBurstKw, mapDocuments]);

  // 채널 LED 호버 시 지도에 레이저 핑 발사
  const handleHoverChannel = useCallback((ch) => {
    setHoveredChannel(ch);
    if (ch?.coords) {
      setLaserPulses([
        {
          coords: ch.coords,
          tone: ch.level === 'error' ? 'alert' : ch.level === 'warning' ? 'warm' : 'cyan',
          bornAt: performance.now(),
          duration: 1.4,
          kind: 'laser',
        },
      ]);
    } else {
      setLaserPulses([]);
    }
  }, []);

  const handleSelectChannel = useCallback(
    (ch) => {
      if (!ch) return;
      if (playCue) playCue('lock');
      if (isGlobalRegion(ch.region) && mapMode === 'korea') {
        onChangeMapMode('world');
      } else if (!isGlobalRegion(ch.region) && mapMode !== 'korea') {
        onChangeMapMode('korea');
      }
      setSelectedRegion(ch.region);
    },
    [mapMode, onChangeMapMode, setSelectedRegion, playCue]
  );

  const handleSelectRegionFromMap = useCallback(
    (regVal) => {
      setSelectedRegion(regVal);
    },
    [setSelectedRegion]
  );

  // 래디얼 HUD 5대 퀵 액션 라우팅
  const handleRadialAction = useCallback(
    (actionId, target) => {
      const reg = target?.filterValue || target?.id || '전체';
      if (playCue) playCue('switch');
      if (actionId === 'feed') {
        setSelectedRegion(reg);
        onNavigateView('feed');
      } else if (actionId === 'graph') {
        setSelectedRegion(reg);
        onJumpToGraph();
      } else if (actionId === 'compare') {
        onJumpToCompare(isGlobalRegion(reg) ? 'global' : 'regions', reg);
      } else if (actionId === 'report') {
        onGenerateRegionReport(reg);
      } else if (actionId === 'watch') {
        onOpenWatchWithRegion(reg);
      }
    },
    [
      setSelectedRegion,
      onNavigateView,
      onJumpToGraph,
      onJumpToCompare,
      onGenerateRegionReport,
      onOpenWatchWithRegion,
      playCue,
    ]
  );

  const mergedPulses = useMemo(
    () => [...ssePulses, ...laserPulses],
    [ssePulses, laserPulses]
  );

  return (
    <div
      className={cn(
        'w-full px-2.5 pt-2 pb-20 md:pb-[calc(var(--ticker-height)+8px)]',
        !mapFullscreen && 'ops-grid'
      )}
      data-left={leftCollapsed ? 'collapsed' : 'open'}
      data-right={rightCollapsed ? 'collapsed' : 'open'}
    >
      {/* 좌측 텔레메트리 독 */}
      {!mapFullscreen && (
        <TelemetryDock
          collapsed={leftCollapsed}
          onToggleCollapse={() => setLeftCollapsed((v) => !v)}
          motionPaused={motionPaused}
          documents={documents}
          trends={trends}
          stats={stats}
          channelHealth={channelHealth}
          scanningSource={scanningSource}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
          selectedImpactLevel={selectedImpactLevel}
          onToggleHighImpact={() =>
            setSelectedImpactLevel((v) => (v === 'HIGH' ? '전체' : 'HIGH'))
          }
          onSwitchMapMode={() =>
            onChangeMapMode(mapMode === 'korea' ? 'world' : mapMode === 'world' ? 'globe' : 'korea')
          }
          onOpenAnalyticsGraph={onJumpToGraph}
          onHoverBurstKeyword={setHoveredBurstKw}
          onSelectBurstKeyword={onFilterByKeyword}
          onHoverChannel={handleHoverChannel}
          onSelectChannel={handleSelectChannel}
          onOpenCollect={onOpenCollect}
          playCue={playCue}
        />
      )}

      {/* 중앙 60fps J.A.R.V.I.S. 전략 지도 스테이지 */}
      <TacticalMapStage
        mapMode={mapMode}
        onChangeMapMode={onChangeMapMode}
        theme={theme}
        shouldAnimate={shouldAnimate}
        documents={mapDocuments}
        trends={trends}
        selectedRegion={selectedRegion}
        onSelectRegion={handleSelectRegionFromMap}
        selectedDocType={selectedDocType}
        onSelectDocType={setSelectedDocType}
        selectedImpactLevel={selectedImpactLevel}
        onToggleHighImpact={() =>
          setSelectedImpactLevel((v) => (v === 'HIGH' ? '전체' : 'HIGH'))
        }
        selectedDaysAgo={selectedDaysAgo}
        onSelectDaysAgo={setSelectedDaysAgo}
        highlightedRegions={highlightedRegions}
        externalPulses={mergedPulses}
        isFullscreen={mapFullscreen}
        onToggleFullscreen={() => setMapFullscreen((v) => !v)}
        onRadialAction={handleRadialAction}
        playCue={playCue}
      />

      {/* 우측 라이브 인텔 스트림 & TARGET LOCKED 브리핑 독 */}
      {!mapFullscreen && (
        <IntelStreamDock
          collapsed={rightCollapsed}
          onToggleCollapse={() => setRightCollapsed((v) => !v)}
          documents={documents}
          bookmarks={bookmarks}
          trends={trends}
          liveEvents={liveEvents}
          selectedRegion={selectedRegion}
          onClearRegion={() => setSelectedRegion('전체')}
          selectedCategory={selectedCategory}
          onClearCategory={() => setSelectedCategory('전체')}
          onOpenPolicy={onOpenPolicy}
          onToggleBookmark={onToggleBookmark}
          onOpenFullFeed={() => onNavigateView('feed')}
          onGenerateRegionReport={onGenerateRegionReport}
          playCue={playCue}
        />
      )}
    </div>
  );
}
