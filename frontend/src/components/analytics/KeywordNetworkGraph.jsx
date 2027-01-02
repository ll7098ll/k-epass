import React, { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Crosshair,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  Search,
  GitBranch,
  X,
  FileText,
  Pin,
  Download,
  Clock,
} from 'lucide-react';
import {
  DEFAULT_GRAPH_SETTINGS,
  readGraphTheme,
  buildGraphModel,
} from './graph/graphConfig';
import { ForceGraphSimulation } from './graph/graphSimulation';
import { GraphCamera } from './graph/graphCamera';
import { GraphCanvasRenderer } from './graph/graphRenderer';
import GraphSettingsPanel from './graph/GraphSettingsPanel';
import GraphTimelapseBar from './graph/GraphTimelapseBar';
import { BrandMark } from '../brand/BrandLogo';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { AppTooltip } from '../ui/Tooltip';
import { cn } from '../../lib/cn';

export default function KeywordNetworkGraph({
  network,
  theme = 'dark',
  calmMode = false,
  selectedKeyword = null,
  selectedEdge = null,
  activeCluster = null,
  minEdge = 1,
  onChangeMinEdge,
  topN = 90,
  onChangeTopN,
  includeDocs = false,
  onToggleIncludeDocs,
  onSelectKeyword,
  onSelectEdge,
  onClearSelection,
  onOpenPolicyById,
  compact = false,
  hideTopLeftSearch = false,
  fullscreenInspector = null,
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const searchInputRef = useRef(null);

  // 명령형 60fps 엔진 인스턴스 (React re-render 완전 분리)
  const [engine] = useState(() => ({
    sim: new ForceGraphSimulation(),
    camera: new GraphCamera(),
    renderer: new GraphCanvasRenderer(),
  }));
  const simRef = useRef(engine.sim);
  const cameraRef = useRef(engine.camera);
  const rendererRef = useRef(engine.renderer);

  const themeRef = useRef(readGraphTheme());
  const sizeRef = useRef({ width: 840, height: compact ? 390 : 520 });

  // UI 저빈도 상태
  const [settings, setSettings] = useState(DEFAULT_GRAPH_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [localMode, setLocalMode] = useState(false);
  const [localDepth, setLocalDepth] = useState(1);
  const [localCenterId, setLocalCenterId] = useState(null);
  const [tooltip, setTooltip] = useState(null);

  // 타임랩스 상태
  const [timelapseOpen, setTimelapseOpen] = useState(false);
  const [timelapsePlaying, setTimelapsePlaying] = useState(false);
  const [timelapseIndex, setTimelapseIndex] = useState(0);
  const [timelapseSpeed, setTimelapseSpeed] = useState(1);

  // 고빈도 포인터·호버 Ref
  const interactionRef = useRef({
    hoveredNodeId: null,
    hoveredEdgeId: null,
    selectedNodeId: selectedKeyword,
    selectedEdgeId: selectedEdge?.id || null,
    draggingNode: null,
    panning: false,
    pointerId: null,
    downX: 0,
    downY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
    activePointers: new Map(),
    lastPinchDist: null,
  });

  const rafWakeRef = useRef(() => {});

  // 필터/검색으로 network 데이터셋이 교체되면 이전 로컬 모드·타임랩스·툴팁 상태를 즉시 초기화
  const [prevNetwork, setPrevNetwork] = useState(network);
  if (network !== prevNetwork) {
    setPrevNetwork(network);
    setLocalMode(false);
    setLocalCenterId(null);
    setTimelapseOpen(false);
    setTimelapsePlaying(false);
    setTimelapseIndex(0);
    setTooltip(null);
  }

  const hasNodes = (network?.nodes?.length || 0) > 0;
  const effectiveLocalCenterId = localCenterId || selectedKeyword;
  const effectiveLocalMode = localMode && Boolean(effectiveLocalCenterId);

  useEffect(() => {
    interactionRef.current.selectedNodeId = selectedKeyword;
    if (selectedKeyword) {
      const node = simRef.current.nodeById.get(selectedKeyword);
      if (node && !interactionRef.current.draggingNode) {
        cameraRef.current.flyTo(node.x, node.y, Math.max(cameraRef.current.scale, 1.32));
      }
    }
    rafWakeRef.current();
  }, [selectedKeyword]);

  useEffect(() => {
    interactionRef.current.selectedEdgeId = selectedEdge?.id || null;
    rafWakeRef.current();
  }, [selectedEdge]);

  const effectiveShowDocNodes = Boolean(includeDocs);

  const allTimelineDates = useMemo(() => {
    const base = buildGraphModel(network, {
      activeCluster,
      showOrphans: settings.showOrphans,
      showDocNodes: effectiveShowDocNodes,
    });
    return base.timelineDates;
  }, [network, activeCluster, settings.showOrphans, effectiveShowDocNodes]);

  const timelapseCutoff = useMemo(() => {
    if (!timelapseOpen || allTimelineDates.length === 0) return null;
    const idx = Math.min(timelapseIndex, allTimelineDates.length - 1);
    return allTimelineDates[idx];
  }, [timelapseOpen, timelapseIndex, allTimelineDates]);

  const graphModel = useMemo(
    () =>
      buildGraphModel(network, {
        activeCluster,
        showOrphans: settings.showOrphans,
        showDocNodes: effectiveShowDocNodes,
        localMode: effectiveLocalMode,
        localCenterId: effectiveLocalCenterId,
        localDepth,
        timelapseCutoff,
      }),
    [
      network,
      activeCluster,
      settings.showOrphans,
      effectiveShowDocNodes,
      effectiveLocalMode,
      effectiveLocalCenterId,
      localDepth,
      timelapseCutoff,
    ]
  );

  const networkSignature = useMemo(() => {
    const nodeIds = (network?.nodes || []).map((n) => n.id).join(',');
    const edgeCount = network?.edges?.length || 0;
    const docCount = effectiveShowDocNodes ? network?.doc_nodes?.length || 0 : 0;
    return `${nodeIds}#e${edgeCount}#d${docCount}`;
  }, [network, effectiveShowDocNodes]);

  const searchMatches = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return new Set();
    const set = new Set();
    graphModel.nodes.forEach((n) => {
      const hay = `${n.label || ''} ${n.full_title || ''} ${n.category || ''}`.toLowerCase();
      if (hay.includes(q)) set.add(n.id);
    });
    return set;
  }, [searchText, graphModel.nodes]);

  const settingsRef = useRef(settings);
  const modelRef = useRef(graphModel);
  const searchMatchesRef = useRef(searchMatches);
  const calmModeRef = useRef(calmMode);

  useEffect(() => {
    settingsRef.current = { ...settings, showDocNodes: effectiveShowDocNodes };
    modelRef.current = graphModel;
    searchMatchesRef.current = searchMatches;
  }, [settings, effectiveShowDocNodes, graphModel, searchMatches]);

  useEffect(() => {
    calmModeRef.current = calmMode;
    rafWakeRef.current();
  }, [calmMode]);

  useEffect(() => {
    if (!timelapseOpen || !timelapsePlaying || allTimelineDates.length <= 1) return undefined;
    const intervalMs = Math.max(110, Math.round(480 / timelapseSpeed));
    const timer = window.setInterval(() => {
      setTimelapseIndex((prev) => {
        if (prev >= allTimelineDates.length - 1) {
          setTimelapsePlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [timelapseOpen, timelapsePlaying, timelapseSpeed, allTimelineDates.length]);

  const prevTopologyKeyRef = useRef('');
  useEffect(() => {
    const sim = simRef.current;
    if (!hasNodes) {
      prevTopologyKeyRef.current = '';
      sim.setGraph([], [], { resetPositions: true });
      rendererRef.current.resetVisuals();
      interactionRef.current.hoveredNodeId = null;
      interactionRef.current.hoveredEdgeId = null;
      return;
    }

    const topoKey = `${activeCluster ?? 'all'}|${effectiveLocalMode ? `${effectiveLocalCenterId}:${localDepth}` : 'global'}|${networkSignature}`;
    const isMajorSwitch = prevTopologyKeyRef.current !== topoKey && !timelapseOpen;
    prevTopologyKeyRef.current = topoKey;

    if (isMajorSwitch) {
      rendererRef.current.resetVisuals();
      interactionRef.current.hoveredNodeId = null;
      interactionRef.current.hoveredEdgeId = null;
    }

    sim.setGraph(graphModel.nodes, graphModel.edges, { resetPositions: isMajorSwitch });

    if (isMajorSwitch && graphModel.nodes.length > 0) {
      const { width, height } = sizeRef.current;
      cameraRef.current.fitToNodes(
        sim.nodes,
        width,
        height,
        compact && !isFullscreen ? 44 : 66,
        true
      );
    }
    rafWakeRef.current();
  }, [
    hasNodes,
    graphModel,
    activeCluster,
    effectiveLocalMode,
    effectiveLocalCenterId,
    localDepth,
    networkSignature,
    timelapseOpen,
    compact,
    isFullscreen,
  ]);

  useEffect(() => {
    simRef.current.updateForces(
      {
        centerForce: settings.centerForce,
        repelForce: settings.repelForce,
        linkForce: settings.linkForce,
        linkDistance: settings.linkDistance,
        nodeSizeScale: settings.nodeSizeScale,
      },
      true
    );
    rafWakeRef.current();
  }, [
    settings.centerForce,
    settings.repelForce,
    settings.linkForce,
    settings.linkDistance,
    settings.nodeSizeScale,
  ]);

  useEffect(() => {
    rafWakeRef.current();
  }, [
    settings.colorBy,
    settings.textFadeThreshold,
    settings.linkThickness,
    settings.showTwoHop,
    settings.curvedLinks,
    searchMatches,
  ]);

  useEffect(() => {
    const syncTheme = () => {
      themeRef.current = readGraphTheme();
      rafWakeRef.current();
    };
    syncTheme();
    const obs = new MutationObserver(syncTheme);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, [theme]);

  useEffect(() => {
    if (!isFullscreen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onWinKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (settingsOpen) setSettingsOpen(false);
        else setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onWinKeyDown);
    const timer = window.setTimeout(() => {
      const { width, height } = sizeRef.current;
      cameraRef.current.fitToNodes(simRef.current.nodes, width, height, 80, false);
      rafWakeRef.current();
    }, 45);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onWinKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreen, settingsOpen]);

  useEffect(() => {
    if (!hasNodes) return undefined;
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return undefined;

    let rafId = null;
    let lastTime = performance.now();

    const resizeCanvas = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      sizeRef.current = { width: w, height: h };
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      wake();
    };

    const computeHopSets = () => {
      const inter = interactionRef.current;
      const focusNodeId = inter.hoveredNodeId || inter.selectedNodeId;
      const focusEdgeId = inter.hoveredEdgeId || inter.selectedEdgeId;
      const adj = modelRef.current.adjacency;

      if (focusEdgeId && !inter.hoveredNodeId) {
        const edge = simRef.current.links.find((l) => l.id === focusEdgeId);
        if (edge) {
          return {
            oneHop: new Set([edge.sourceId, edge.targetId]),
            twoHop: new Set(),
          };
        }
      }

      if (!focusNodeId || !adj) {
        return { oneHop: null, twoHop: null };
      }

      const oneHop = new Set([focusNodeId]);
      const direct = adj.get(focusNodeId);
      if (direct) direct.forEach((nb) => oneHop.add(nb));

      const twoHop = new Set();
      if (settingsRef.current.showTwoHop && direct) {
        direct.forEach((nb) => {
          const second = adj.get(nb);
          if (second) {
            second.forEach((n2) => {
              if (!oneHop.has(n2)) twoHop.add(n2);
            });
          }
        });
      }

      return { oneHop, twoHop };
    };

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const frame = (now) => {
      rafId = null;
      if (document.visibilityState === 'hidden') return;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const sim = simRef.current;
      const cam = cameraRef.current;
      const ren = rendererRef.current;
      const { width, height } = sizeRef.current;

      const simMoved = sim.step();
      const camMoved = cam.update(dt);
      const ambientMotion = !calmModeRef.current && !prefersReducedMotion;

      const ctx = canvas.getContext('2d');
      let visualMoving = false;
      if (ctx) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const { oneHop, twoHop } = computeHopSets();
        const inter = interactionRef.current;
        visualMoving = ren.render(ctx, width, height, {
          nodes: sim.nodes,
          links: sim.links,
          camera: cam,
          theme: themeRef.current,
          settings: settingsRef.current,
          hoveredNodeId: inter.hoveredNodeId,
          selectedNodeId: inter.selectedNodeId,
          hoveredEdgeId: inter.hoveredEdgeId,
          selectedEdgeId: inter.selectedEdgeId,
          searchMatches: searchMatchesRef.current,
          focusOneHop: oneHop,
          focusTwoHop: twoHop,
          maxEdgeWeight: modelRef.current.maxEdgeWeight || 1,
          dt,
          time: now * 0.001,
          ambientMotion,
        });
      }

      if (simMoved || camMoved || visualMoving) {
        rafId = window.requestAnimationFrame(frame);
      }
    };

    const wake = () => {
      if (rafId === null && document.visibilityState !== 'hidden') {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(frame);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') wake();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    rafWakeRef.current = wake;
    resizeCanvas();
    if (simRef.current.nodes.length > 0) {
      cameraRef.current.fitToNodes(
        simRef.current.nodes,
        sizeRef.current.width,
        sizeRef.current.height,
        66,
        true
      );
      wake();
    }

    const ro = new ResizeObserver(resizeCanvas);
    ro.observe(container);

    const onWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const clampedDelta = Math.max(-120, Math.min(120, e.deltaY));
      const factor = Math.exp(-clampedDelta * 0.0022);
      cameraRef.current.zoomAt(factor, sx, sy, sizeRef.current.width, sizeRef.current.height);
      wake();
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafWakeRef.current = () => {};
      document.removeEventListener('visibilitychange', onVisibilityChange);
      ro.disconnect();
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [hasNodes]);

  const getCanvasPoint = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return { sx: e.clientX - rect.left, sy: e.clientY - rect.top };
  };

  const updateCursor = (mode) => {
    if (!canvasRef.current) return;
    canvasRef.current.style.cursor = mode;
  };

  const handlePointerDown = (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);

    const inter = interactionRef.current;
    const { sx, sy } = getCanvasPoint(e);
    inter.activePointers.set(e.pointerId, { sx, sy });

    if (inter.activePointers.size === 2) {
      const pts = Array.from(inter.activePointers.values());
      inter.lastPinchDist = Math.hypot(pts[0].sx - pts[1].sx, pts[0].sy - pts[1].sy);
      inter.draggingNode = null;
      inter.panning = false;
      return;
    }

    const { width, height } = sizeRef.current;
    const world = cameraRef.current.screenToWorld(sx, sy, width, height);
    const hitNode = simRef.current.findNodeAt(
      world.x,
      world.y,
      settingsRef.current.nodeSizeScale,
      cameraRef.current.scale
    );

    inter.pointerId = e.pointerId;
    inter.downX = sx;
    inter.downY = sy;
    inter.lastX = sx;
    inter.lastY = sy;
    inter.moved = false;

    if (hitNode) {
      if (e.altKey) {
        simRef.current.togglePin(hitNode);
        rafWakeRef.current();
        return;
      }
      inter.draggingNode = hitNode;
      inter.panning = false;
      simRef.current.startDrag(hitNode, world.x, world.y);
      updateCursor('grabbing');
      rafWakeRef.current();
    } else {
      inter.draggingNode = null;
      inter.panning = true;
      updateCursor('grabbing');
    }
  };

  const handlePointerMove = (e) => {
    const inter = interactionRef.current;
    const { sx, sy } = getCanvasPoint(e);
    const { width, height } = sizeRef.current;

    if (inter.activePointers.has(e.pointerId)) {
      inter.activePointers.set(e.pointerId, { sx, sy });
    }

    if (inter.activePointers.size === 2) {
      const pts = Array.from(inter.activePointers.values());
      const dist = Math.hypot(pts[0].sx - pts[1].sx, pts[0].sy - pts[1].sy);
      const midX = (pts[0].sx + pts[1].sx) * 0.5;
      const midY = (pts[0].sy + pts[1].sy) * 0.5;
      if (inter.lastPinchDist && dist > 10) {
        const factor = dist / inter.lastPinchDist;
        cameraRef.current.zoomAt(factor, midX, midY, width, height, true);
        rafWakeRef.current();
      }
      inter.lastPinchDist = dist;
      return;
    }

    if (inter.draggingNode) {
      if (Math.hypot(sx - inter.downX, sy - inter.downY) > 4) {
        inter.moved = true;
      }
      const world = cameraRef.current.screenToWorld(sx, sy, width, height);
      simRef.current.moveDrag(inter.draggingNode, world.x, world.y);
      setTooltip(null);
      rafWakeRef.current();
      return;
    }

    if (inter.panning) {
      const dx = sx - inter.lastX;
      const dy = sy - inter.lastY;
      if (Math.hypot(sx - inter.downX, sy - inter.downY) > 4) {
        inter.moved = true;
      }
      inter.lastX = sx;
      inter.lastY = sy;
      cameraRef.current.panBy(dx, dy);
      setTooltip(null);
      rafWakeRef.current();
      return;
    }

    const world = cameraRef.current.screenToWorld(sx, sy, width, height);
    const hitNode = simRef.current.findNodeAt(
      world.x,
      world.y,
      settingsRef.current.nodeSizeScale,
      cameraRef.current.scale
    );

    if (hitNode) {
      const changed = inter.hoveredNodeId !== hitNode.id || inter.hoveredEdgeId !== null;
      inter.hoveredNodeId = hitNode.id;
      inter.hoveredEdgeId = null;
      updateCursor('pointer');
      setTooltip({
        type: hitNode.nodeType === 'document' ? 'document' : 'keyword',
        node: hitNode,
        x: Math.min(sx + 16, width - 235),
        y: Math.max(12, Math.min(sy - 12, height - 115)),
      });
      if (changed) rafWakeRef.current();
      return;
    }

    const hitEdge = simRef.current.findEdgeAt(world.x, world.y, cameraRef.current.scale);
    if (hitEdge) {
      const changed = inter.hoveredEdgeId !== hitEdge.id || inter.hoveredNodeId !== null;
      inter.hoveredNodeId = null;
      inter.hoveredEdgeId = hitEdge.id;
      updateCursor('pointer');
      setTooltip({
        type: 'edge',
        edge: hitEdge,
        x: Math.min(sx + 16, width - 245),
        y: Math.max(12, Math.min(sy - 12, height - 105)),
      });
      if (changed) rafWakeRef.current();
      return;
    }

    if (inter.hoveredNodeId !== null || inter.hoveredEdgeId !== null) {
      inter.hoveredNodeId = null;
      inter.hoveredEdgeId = null;
      updateCursor('grab');
      setTooltip(null);
      rafWakeRef.current();
    }
  };

  const handlePointerUp = (e) => {
    const inter = interactionRef.current;
    inter.activePointers.delete(e.pointerId);
    if (inter.activePointers.size < 2) inter.lastPinchDist = null;

    if (canvasRef.current && canvasRef.current.hasPointerCapture(e.pointerId)) {
      canvasRef.current.releasePointerCapture(e.pointerId);
    }

    const { sx, sy } = getCanvasPoint(e);
    const { width, height } = sizeRef.current;

    if (inter.draggingNode) {
      const targetNode = inter.draggingNode;
      simRef.current.endDrag(targetNode, false);
      inter.draggingNode = null;
      updateCursor('pointer');

      if (!inter.moved) {
        if (targetNode.nodeType === 'document') {
          if (onOpenPolicyById && targetNode.doc_id) {
            onOpenPolicyById(targetNode.doc_id);
          }
        } else if (onSelectKeyword) {
          onSelectKeyword(targetNode.id);
        }
      }
      rafWakeRef.current();
      return;
    }

    if (inter.panning) {
      inter.panning = false;
      updateCursor('grab');

      if (!inter.moved) {
        const world = cameraRef.current.screenToWorld(sx, sy, width, height);
        const hitEdge = simRef.current.findEdgeAt(world.x, world.y, cameraRef.current.scale);
        if (hitEdge && onSelectEdge) {
          onSelectEdge(hitEdge);
          rafWakeRef.current();
        } else if (onClearSelection && (selectedKeyword || selectedEdge)) {
          onClearSelection();
          rafWakeRef.current();
        }
      }
    }
  };

  const handlePointerLeave = () => {
    const inter = interactionRef.current;
    if (inter.draggingNode || inter.panning) return;
    if (inter.hoveredNodeId !== null || inter.hoveredEdgeId !== null) {
      inter.hoveredNodeId = null;
      inter.hoveredEdgeId = null;
      setTooltip(null);
      rafWakeRef.current();
    }
  };

  const handleDoubleClick = (e) => {
    const { sx, sy } = getCanvasPoint(e);
    const { width, height } = sizeRef.current;
    const world = cameraRef.current.screenToWorld(sx, sy, width, height);
    const hitNode = simRef.current.findNodeAt(
      world.x,
      world.y,
      settingsRef.current.nodeSizeScale,
      cameraRef.current.scale
    );
    if (hitNode && hitNode.nodeType === 'keyword') {
      if (onSelectKeyword && selectedKeyword !== hitNode.id) {
        onSelectKeyword(hitNode.id);
      }
      setLocalCenterId(hitNode.id);
      setLocalMode(true);
    } else {
      cameraRef.current.fitToNodes(simRef.current.nodes, width, height, 60, false);
      rafWakeRef.current();
    }
  };

  const handleSettingChange = useCallback((key, value) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }, []);

  const handleResetForces = useCallback((defaults) => {
    setSettings((prev) => ({ ...prev, ...defaults }));
  }, []);

  const handleZoomButton = useCallback((factor) => {
    const { width, height } = sizeRef.current;
    cameraRef.current.zoomAt(factor, width * 0.5, height * 0.5, width, height);
    rafWakeRef.current();
  }, []);

  const handleFitView = useCallback(() => {
    const { width, height } = sizeRef.current;
    cameraRef.current.fitToNodes(
      simRef.current.nodes,
      width,
      height,
      compact && !isFullscreen ? 44 : 66,
      false
    );
    rafWakeRef.current();
  }, [compact, isFullscreen]);

  const handleExportPng = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `K-EPASS_키워드네트워크_${new Date().toISOString().split('T')[0]}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      // ignore canvas security/export error
    }
  }, []);

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Enter') {
      if (e.nativeEvent?.isComposing || e.keyCode === 229) return;
      if (searchMatches.size > 0) {
        e.preventDefault();
        const firstId = Array.from(searchMatches)[0];
        const node = simRef.current.nodeById.get(firstId);
        if (node) {
          cameraRef.current.flyTo(node.x, node.y, 1.55);
          if (node.nodeType === 'keyword' && onSelectKeyword) {
            onSelectKeyword(node.id);
          }
          rafWakeRef.current();
        }
      }
    } else if (e.key === 'Escape') {
      setSearchText('');
      e.currentTarget.blur();
    }
  };

  const handleContainerKeyDown = (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      handleFitView();
    } else if (e.key === '/') {
      e.preventDefault();
      if (searchInputRef.current) searchInputRef.current.focus();
    } else if ((e.key === 'l' || e.key === 'L') && (selectedKeyword || localCenterId)) {
      e.preventDefault();
      setLocalMode((v) => !v);
    } else if (e.key === 'Escape') {
      if (settingsOpen) setSettingsOpen(false);
      else if (isFullscreen) setIsFullscreen(false);
    }
  };

  const handleOpenTimelapse = () => {
    if (allTimelineDates.length < 2) return;
    setSettingsOpen(false);
    setTimelapseIndex(0);
    setTimelapseOpen(true);
    setTimelapsePlaying(true);
  };

  const handleCloseTimelapse = () => {
    setTimelapsePlaying(false);
    setTimelapseOpen(false);
  };

  if (!hasNodes) {
    return (
      <div className={cn('obsidian-dot-canvas flex min-h-[440px] items-center justify-center', compact && 'min-h-[390px]')}>
        <p className="text-[13px] text-[var(--text-muted)]">
          표시할 연관 주제 그래프 데이터가 없습니다.
        </p>
      </div>
    );
  }

  const showExpandedControls = !compact || isFullscreen;

  return (
    <div
      className={cn(
        'obs-graph-shell',
        compact && !isFullscreen && 'compact',
        isFullscreen && 'obs-fullscreen'
      )}
      tabIndex={0}
      onKeyDown={handleContainerKeyDown}
    >
      {isFullscreen && (
        <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4.5">
          <div className="flex items-center gap-2.5 text-[13.5px] text-[var(--text-primary)] min-w-0">
            <BrandMark size={22} />
            <strong className="font-bold tracking-[-0.02em] truncate">
              K-EPASS 연관 주제 지식 연결망
            </strong>
            <span className="hidden sm:inline text-[12px] font-medium text-[var(--text-muted)] tabular-nums">
              노드 {graphModel.nodes.length} · 연결 {graphModel.edges.length}
              {effectiveLocalMode && effectiveLocalCenterId ? ` · 로컬(#${effectiveLocalCenterId}, ${localDepth}홉)` : ''}
            </span>
          </div>
          <Button variant="secondary" size="xs" onClick={() => setIsFullscreen(false)}>
            <Minimize2 size={13} />
            <span>전체화면 종료 (ESC)</span>
          </Button>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 w-full">
        <div ref={containerRef} className="obs-canvas-viewport">
          <canvas
            ref={canvasRef}
            className="obs-graph-canvas"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={handlePointerLeave}
            onDoubleClick={handleDoubleClick}
            role="img"
            aria-label="교육정책 연관 주제 인터랙티브 연결망 그래프"
          />

          {/* 좌상단 검색 & 로컬 그래프 컨트롤 */}
          {(!hideTopLeftSearch || selectedKeyword || effectiveLocalMode) && (
            <div
              className={cn(
                'absolute z-12 flex flex-wrap items-center gap-1.5 max-w-[calc(100%-220px)]',
                hideTopLeftSearch ? 'top-14 left-3' : 'top-3 left-3'
              )}
            >
              {showExpandedControls && !hideTopLeftSearch && (
                <div
                  className={cn(
                    'inline-flex h-8 items-center gap-1.5 rounded-[9px] px-2.5',
                    'border bg-[var(--bg-glass)] backdrop-blur-md shadow-[var(--shadow-xs)] transition-all',
                    searchText
                      ? 'border-[var(--accent)] ring-2 ring-[var(--accent-ring)]'
                      : 'border-[var(--border-default)] focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent-ring)]'
                  )}
                >
                  <Search size={12.5} className="shrink-0 text-[var(--text-muted)]" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    onKeyDown={handleSearchKeyDown}
                    placeholder="노드 검색 (/)"
                    aria-label="그래프 내 키워드 검색"
                    className="w-[116px] sm:w-[132px] bg-transparent text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                  />
                  {searchText && (
                    <>
                      <span className="rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent)] tabular-nums">
                        {searchMatches.size}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSearchText('')}
                        aria-label="검색어 지우기"
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <X size={11} />
                      </button>
                    </>
                  )}
                </div>
              )}

              {(selectedKeyword || effectiveLocalMode) && (
                <div
                  className={cn(
                    'inline-flex h-7.5 items-center gap-1 rounded-[8px] p-0.5 border backdrop-blur-md shadow-[var(--shadow-xs)]',
                    effectiveLocalMode
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-glass-strong)]'
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!effectiveLocalMode && selectedKeyword) setLocalCenterId(selectedKeyword);
                      setLocalMode((v) => !v);
                    }}
                    title="선택 키워드 중심 로컬 그래프 전환 (L)"
                    className={cn(
                      'inline-flex h-6 items-center gap-1.5 rounded-[6px] px-2 text-[11px] font-semibold whitespace-nowrap transition-colors',
                      effectiveLocalMode ? 'text-[var(--accent)] font-bold' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    <GitBranch size={11.5} />
                    <span>{effectiveLocalMode ? `#${effectiveLocalCenterId}` : '로컬'}</span>
                  </button>
                  {effectiveLocalMode && (
                    <div
                      role="group"
                      aria-label="탐색 깊이"
                      className="inline-flex items-center gap-0.5 border-l border-[var(--border-default)] pl-1"
                    >
                      {[1, 2, 3].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setLocalDepth(d)}
                          className={cn(
                            'h-5.5 rounded-[5px] px-1.5 font-mono text-[10px] font-semibold transition-colors',
                            localDepth === d
                              ? 'bg-[var(--accent)] text-[var(--text-inverse)]'
                              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                          )}
                        >
                          {d}H
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 우상단 프로스티드 컨트롤 바 */}
          <div className="absolute top-3 right-3 z-12 inline-flex items-center gap-0.5 rounded-[10px] border border-[var(--border-default)] bg-[var(--bg-glass-strong)] p-1 backdrop-blur-xl shadow-[var(--shadow-sm)]">
            <AppTooltip content="확대">
              <Button variant="ghost" size="iconXs" className="hidden sm:inline-flex" onClick={() => handleZoomButton(1.28)} aria-label="확대">
                <ZoomIn size={13.5} />
              </Button>
            </AppTooltip>
            <AppTooltip content="축소">
              <Button variant="ghost" size="iconXs" className="hidden sm:inline-flex" onClick={() => handleZoomButton(1 / 1.28)} aria-label="축소">
                <ZoomOut size={13.5} />
              </Button>
            </AppTooltip>
            <AppTooltip content="화면 맞춤" shortcut="F">
              <Button variant="ghost" size="iconXs" onClick={handleFitView} aria-label="전체 화면 맞춤">
                <Crosshair size={13.5} />
              </Button>
            </AppTooltip>
            {allTimelineDates.length >= 2 && (
              <AppTooltip content="시간순 타임랩스 재생">
                <Button
                  variant={timelapseOpen ? 'active' : 'ghost'}
                  size="iconXs"
                  onClick={() => (timelapseOpen ? handleCloseTimelapse() : handleOpenTimelapse())}
                  aria-label="타임랩스 재생"
                >
                  <Clock size={13.5} />
                </Button>
              </AppTooltip>
            )}
            <AppTooltip content="PNG 저장">
              <Button variant="ghost" size="iconXs" className="hidden sm:inline-flex" onClick={handleExportPng} aria-label="그래프 PNG 저장">
                <Download size={13.5} />
              </Button>
            </AppTooltip>
            <AppTooltip content={isFullscreen ? '전체화면 종료' : '전체화면'} shortcut="ESC">
              <Button
                variant="ghost"
                size="iconXs"
                onClick={() => setIsFullscreen((v) => !v)}
                aria-label={isFullscreen ? '전체화면 종료' : '전체화면 열기'}
              >
                {isFullscreen ? <Minimize2 size={13.5} /> : <Maximize2 size={13.5} />}
              </Button>
            </AppTooltip>
            <AppTooltip content="그래프 물리 · 표시 설정">
              <Button
                variant={settingsOpen ? 'active' : 'ghost'}
                size="iconXs"
                onClick={() => setSettingsOpen((v) => !v)}
                aria-label="그래프 설정 열기"
              >
                <SlidersHorizontal size={13.5} />
              </Button>
            </AppTooltip>
          </div>

          {settingsOpen && (
            <GraphSettingsPanel
              settings={settings}
              onChangeSetting={handleSettingChange}
              onResetForces={handleResetForces}
              onClose={() => setSettingsOpen(false)}
              minEdge={minEdge}
              onChangeMinEdge={onChangeMinEdge}
              topN={topN}
              onChangeTopN={onChangeTopN}
              includeDocs={includeDocs}
              onToggleIncludeDocs={onToggleIncludeDocs}
              orphanCount={graphModel.orphanCount}
              docCount={graphModel.docCount}
              canTimelapse={allTimelineDates.length >= 2}
              onOpenTimelapse={handleOpenTimelapse}
            />
          )}

          {/* 플로팅 글래스 툴팁 */}
          {tooltip && (
            <div
              className="pointer-events-none absolute z-20 min-w-[165px] max-w-[250px] rounded-[11px] border border-[var(--border-strong)] bg-[var(--bg-glass)] p-2.5 backdrop-blur-md shadow-[var(--shadow-md)]"
              style={{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }}
            >
              {tooltip.type === 'keyword' && (
                <>
                  <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[12.5px] text-[var(--text-primary)]">
                    <strong className="font-bold">#{tooltip.node.label}</strong>
                    {tooltip.node.is_bridge && <Badge variant="accent" size="xs">교량 허브</Badge>}
                    {tooltip.node.pinned && (
                      <Badge variant="warm" size="xs">
                        <Pin size={9} /> 고정
                      </Badge>
                    )}
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
                    출현 {tooltip.node.count}건 · 연결 {tooltip.node.liveDegree}개 · 중심성{' '}
                    {tooltip.node.centrality}
                  </div>
                  <div className="mt-0.5 text-[10.5px] text-[var(--text-muted)]">
                    {tooltip.node.category}
                    {tooltip.node.recent_count > 0 ? ` · 최근 14일 ${tooltip.node.recent_count}건` : ''}
                  </div>
                  <div className="mt-1.5 border-t border-[var(--border-subtle)] pt-1 text-[10px] text-[var(--text-muted)]">
                    더블클릭: 로컬 그래프 · Alt+클릭: 위치 고정
                  </div>
                </>
              )}

              {tooltip.type === 'document' && (
                <>
                  <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11.5px] font-semibold text-[var(--text-primary)]">
                    <FileText size={11} className="text-[var(--accent)]" />
                    <span>{tooltip.node.source_name}</span>
                    {tooltip.node.impact_level === 'HIGH' && (
                      <Badge variant="alert" size="xs">중점</Badge>
                    )}
                  </div>
                  <div className="line-clamp-2 text-[11.5px] leading-snug text-[var(--text-primary)]">
                    {tooltip.node.full_title}
                  </div>
                  <div className="mt-1.5 border-t border-[var(--border-subtle)] pt-1 text-[10px] text-[var(--text-muted)]">
                    {tooltip.node.published_date} · 클릭하여 정책 원문 보기
                  </div>
                </>
              )}

              {tooltip.type === 'edge' && (
                <>
                  <div className="mb-1 text-[12px] font-bold text-[var(--text-primary)]">
                    {tooltip.edge.sourceId} ↔ {tooltip.edge.targetId}
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
                    공동출현 {tooltip.edge.weight}건 · 결합강도{' '}
                    {Math.round((tooltip.edge.strength || 0) * 100)}%
                  </div>
                  {tooltip.edge.sample_docs?.[0] && (
                    <div className="mt-1 line-clamp-2 text-[11px] text-[var(--text-primary)]">
                      {tooltip.edge.sample_docs[0].title}
                    </div>
                  )}
                  <div className="mt-1.5 border-t border-[var(--border-subtle)] pt-1 text-[10px] text-[var(--text-muted)]">
                    클릭하여 공동 출현 정책 목록 보기
                  </div>
                </>
              )}
            </div>
          )}

          {timelapseOpen ? (
            <GraphTimelapseBar
              dates={allTimelineDates}
              currentIndex={timelapseIndex}
              isPlaying={timelapsePlaying}
              speed={timelapseSpeed}
              visibleNodeCount={graphModel.nodes.length}
              visibleEdgeCount={graphModel.edges.length}
              onTogglePlay={() => {
                if (timelapseIndex >= allTimelineDates.length - 1) {
                  setTimelapseIndex(0);
                  setTimelapsePlaying(true);
                } else {
                  setTimelapsePlaying((p) => !p);
                }
              }}
              onSeek={(idx) => {
                setTimelapsePlaying(false);
                setTimelapseIndex(idx);
              }}
              onCycleSpeed={() => setTimelapseSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
              onRestart={() => {
                setTimelapseIndex(0);
                setTimelapsePlaying(true);
              }}
              onClose={handleCloseTimelapse}
            />
          ) : (
            <div className="pointer-events-none absolute bottom-[70px] md:bottom-2.5 left-3 z-8 inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-glass)] px-2.5 py-1 text-[10.5px] text-[var(--text-muted)] backdrop-blur-md">
              <span className="tabular-nums font-medium">
                노드 {graphModel.nodes.length} · 연결 {graphModel.edges.length}
              </span>
              <span className="hidden sm:inline opacity-40">·</span>
              <span className="hidden sm:inline">드래그: 이동 · 휠: 확대 · 더블클릭: 로컬 그래프</span>
            </div>
          )}
        </div>

        {isFullscreen && fullscreenInspector && (
          <aside className="hidden md:flex w-[340px] shrink-0 flex-col gap-3.5 border-l border-[var(--border-default)] bg-[var(--bg-surface)] p-4.5 overflow-y-auto max-h-[calc(100vh-48px)]">
            {fullscreenInspector}
          </aside>
        )}
      </div>
    </div>
  );
}
