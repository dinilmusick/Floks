'use client';
import type React from 'react';
import { useRef, useState, useEffect, useCallback } from 'react';
import type { GraphNode, GraphEdge, NodeGraphConfig, ViewportState, Socket, NodeDefinition } from '@floks/contracts';
import { NodeCard } from './NodeCard.js';
import { WireRenderer } from './WireRenderer.js';
import { canvasToScreen, isNodeInCenterDeadZone, getCenterPanForNode, getNodesInSelection, ConnectionRuleStore } from '@floks/contracts';
import { CompatibleNodePicker } from './node-graph-ui/widgets/CompatibleNodePicker.js';
import { NodeSearchPalette } from './node-graph-ui/widgets/NodeSearchPalette.js';
import { CanvasContextMenu } from './node-graph-ui/widgets/CanvasContextMenu.js';

export interface NodeGraphCanvasProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  viewport: ViewportState;
  config?: NodeGraphConfig;
  selectedNodeIds: Set<string>;
  availableNodeTypes?: NodeDefinition[];
  onNodesChange?: (nodes: GraphNode[]) => void;
  onEdgesChange?: (edges: GraphEdge[]) => void;
  onNodeDoubleClick?: (nodeId: string) => void;
  onViewportChange?: (viewport: ViewportState) => void;
  onSelectionChange?: (selectedIds: Set<string>) => void;
  getSocketTelemetry?: (node: GraphNode, socketId: string, isOutput: boolean) => any;
}

export function NodeGraphCanvas({
  nodes,
  edges,
  viewport,
  config,
  selectedNodeIds,
  availableNodeTypes,
  onNodesChange,
  onEdgesChange,
  onNodeDoubleClick,
  onViewportChange,
  onSelectionChange,
  getSocketTelemetry
}: NodeGraphCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [dragNodeId, setDragNodeId] = useState<string | null>(null);
  const nodeMouseDownPos = useRef<{ x: number; y: number; nodeId: string } | null>(null);
  const hasDraggedNode = useRef(false);
  const animFrameRef = useRef<number | null>(null);

  // Touch / pointer gesture refs
  const activeTouchPointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{
    distance: number;
    midX: number;
    midY: number;
    zoom: number;
    panX: number;
    panY: number;
  } | null>(null);
  const touchPanLastRef = useRef<{ pointerId: number; x: number; y: number; startX: number; startY: number; moved: boolean } | null>(null);
  const touchNodeDragRef = useRef<{ pointerId: number; nodeId: string; lastX: number; lastY: number; startX: number; startY: number; moved: boolean } | null>(null);
  const touchConnectingPointerId = useRef<number | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastNodeTapRef = useRef<{ nodeId: string; time: number; x: number; y: number } | null>(null);
  const lastTouchTimeRef = useRef<number>(0);

  const minZoom = config?.minZoom ?? 0.25;
  const maxZoom = config?.maxZoom ?? 2.5;

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  // Smooth camera glide
  const smoothPanTo = useCallback((targetX: number, targetY: number) => {
    if (!onViewportChange) return;
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    const startX = viewport.panX;
    const startY = viewport.panY;
    const startTime = performance.now();
    const duration = 220; // 220ms smooth glide

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const ease = 1 - Math.pow(1 - progress, 3);
      onViewportChange({
        ...viewport,
        panX: Math.round(startX + (targetX - startX) * ease),
        panY: Math.round(startY + (targetY - startY) * ease)
      });
      if (progress < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        animFrameRef.current = null;
      }
    };
    animFrameRef.current = requestAnimationFrame(step);
  }, [viewport, onViewportChange]);

  useEffect(() => {
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      clearLongPressTimer();
    };
  }, [clearLongPressTimer]);

  const [boxSelection, setBoxSelection] = useState<{ startX: number; startY: number; endX: number; endY: number } | null>(null);
  const [connecting, setConnecting] = useState<{
    nodeId: string; socketId: string; type: 'input' | 'output'; dataType?: string; startX: number; startY: number; endX: number; endY: number;
  } | null>(null);
  const [pickerState, setPickerState] = useState<{
    x: number; y: number; graphX: number; graphY: number; sourceHandle: { nodeId: string; socketId: string; direction: 'input' | 'output'; dataType?: string };
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; graphX: number; graphY: number } | null>(null);
  const [spawnMenuState, setSpawnMenuState] = useState<{ x: number; y: number; graphX: number; graphY: number } | null>(null);
  const lastMousePos = useRef<{ screenX: number; screenY: number }>({ screenX: 0, screenY: 0 });

  // Initialize central rules store
  useEffect(() => {
    if (!ConnectionRuleStore.isInitialized()) ConnectionRuleStore.initializeDefaults();
  }, []);

  const deleteSelectedNodes = useCallback(() => {
    if (selectedNodeIds.size === 0 || !onNodesChange) return;
    const remainingNodes = nodes.filter(n => !selectedNodeIds.has(n.id));
    onNodesChange(remainingNodes);
    onEdgesChange?.(edges.filter(ed => !selectedNodeIds.has(ed.source) && !selectedNodeIds.has(ed.target)));
    onSelectionChange?.(new Set());
  }, [selectedNodeIds, nodes, edges, onNodesChange, onEdgesChange, onSelectionChange]);

  const openSpawnMenuAtCenter = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    const screenX = rect ? rect.width / 2 : 250;
    const screenY = rect ? rect.height / 2 : 200;
    const graphX = (screenX - viewport.panX) / viewport.zoom;
    const graphY = (screenY - viewport.panY) / viewport.zoom;
    setContextMenu(null);
    setPickerState(null);
    setSpawnMenuState({ x: screenX, y: screenY, graphX, graphY });
  }, [viewport]);

  const zoomByStep = useCallback((factor: number) => {
    if (!onViewportChange) return;
    const rect = containerRef.current?.getBoundingClientRect();
    const cx = rect ? rect.width / 2 : 200;
    const cy = rect ? rect.height / 2 : 200;
    const nextZoom = Math.max(minZoom, Math.min(maxZoom, Number((viewport.zoom * factor).toFixed(3))));
    const graphX = (cx - viewport.panX) / viewport.zoom;
    const graphY = (cy - viewport.panY) / viewport.zoom;
    onViewportChange({
      zoom: nextZoom,
      panX: cx - graphX * nextZoom,
      panY: cy - graphY * nextZoom,
    });
  }, [minZoom, maxZoom, viewport, onViewportChange]);

  const fitView = useCallback(() => {
    if (!onViewportChange) return;
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) {
      onViewportChange({ zoom: 1, panX: 0, panY: 0 });
      return;
    }
    if (nodes.length === 0) {
      onViewportChange({ zoom: 1, panX: Math.round(rect.width / 2), panY: Math.round(rect.height / 2) });
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const node of nodes) {
      const w = node.width ?? 130;
      const h = node.height ?? 130;
      minX = Math.min(minX, node.position.x);
      minY = Math.min(minY, node.position.y);
      maxX = Math.max(maxX, node.position.x + w);
      maxY = Math.max(maxY, node.position.y + h);
    }
    const pad = 48;
    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);
    const fitZoom = Math.max(
      minZoom,
      Math.min(maxZoom, Math.min((rect.width - pad * 2) / contentW, (rect.height - pad * 2) / contentH, 1.25)),
    );
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    onViewportChange({
      zoom: Number(fitZoom.toFixed(3)),
      panX: Math.round(rect.width / 2 - centerX * fitZoom),
      panY: Math.round(rect.height / 2 - centerY * fitZoom),
    });
  }, [nodes, minZoom, maxZoom, onViewportChange]);

  // Keyboard Shortcuts: N (Spawn Menu), Cmd+A (Select All), Delete / Backspace (Delete Selected), Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'n' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const activeEl = document.activeElement;
        const isInput = activeEl && (
          activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.getAttribute('contenteditable') === 'true'
        );
        if (!isInput) {
          e.preventDefault();
          const rect = containerRef.current?.getBoundingClientRect();
          const screenX = lastMousePos.current.screenX || (rect ? rect.width / 2 : 250);
          const screenY = lastMousePos.current.screenY || (rect ? rect.height / 2 : 200);
          const graphX = (screenX - viewport.panX) / viewport.zoom;
          const graphY = (screenY - viewport.panY) / viewport.zoom;
          setContextMenu(null);
          setPickerState(null);
          setSpawnMenuState({ x: screenX, y: screenY, graphX, graphY });
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        onSelectionChange?.(new Set(nodes.map(n => n.id)));
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        deleteSelectedNodes();
      } else if (e.key === 'Escape') {
        setContextMenu(null);
        setPickerState(null);
        setSpawnMenuState(null);
        setConnecting(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [nodes, viewport, onSelectionChange, deleteSelectedNodes]);

  const completeConnection = useCallback((
    sourceConnecting: NonNullable<typeof connecting>,
    targetNodeId: string,
    targetSocketId: string,
    targetType: 'input' | 'output',
  ) => {
    if (sourceConnecting.nodeId === targetNodeId || sourceConnecting.type === targetType) {
      return;
    }
    const sourceNode = nodes.find(n => n.id === sourceConnecting.nodeId);
    const targetNode = nodes.find(n => n.id === targetNodeId);
    const sourceSocket = (sourceConnecting.type === 'output' ? sourceNode?.outputs : sourceNode?.inputs)?.find(s => s.id === sourceConnecting.socketId);
    const targetSocket = (targetType === 'input' ? targetNode?.inputs : targetNode?.outputs)?.find(s => s.id === targetSocketId);
    const canConnect = ConnectionRuleStore.canConnect(
      { handleCategory: 'DATA', dataType: sourceSocket?.dataType || 'ANY', direction: sourceConnecting.type === 'output' ? 'OUTPUT' : 'INPUT' },
      { handleCategory: 'DATA', dataType: targetSocket?.dataType || 'ANY', direction: targetType === 'input' ? 'INPUT' : 'OUTPUT' }
    );
    if (canConnect) {
      const isOut = sourceConnecting.type === 'output';
      const newEdge: GraphEdge = {
        id: `edge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        source: isOut ? sourceConnecting.nodeId : targetNodeId,
        sourceSocket: isOut ? sourceConnecting.socketId : targetSocketId,
        target: isOut ? targetNodeId : sourceConnecting.nodeId,
        targetSocket: isOut ? targetSocketId : sourceConnecting.socketId,
        locked: true
      };
      onEdgesChange?.([...edges, newEdge]);
    }
  }, [nodes, edges, onEdgesChange]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    if (!onViewportChange) return;
    const zoomDelta = e.deltaY * -0.001;
    const newZoom = Math.max(minZoom, Math.min(maxZoom, viewport.zoom + zoomDelta));
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const graphX = (mouseX - viewport.panX) / viewport.zoom;
    const graphY = (mouseY - viewport.panY) / viewport.zoom;
    onViewportChange({ zoom: newZoom, panX: mouseX - graphX * newZoom, panY: mouseY - graphY * newZoom });
  };

  // --- Touch & Pen Pointer Handlers ---
  const isTouchLike = (e: React.PointerEvent) => e.pointerType === 'touch' || e.pointerType === 'pen';
  const recentlyTouched = () => Date.now() - lastTouchTimeRef.current < 450;

  const beginPinchIfTwoPointers = useCallback(() => {
    if (activeTouchPointers.current.size !== 2) return false;
    const pts = Array.from(activeTouchPointers.current.values());
    const p1 = pts[0]!;
    const p2 = pts[1]!;
    const rect = containerRef.current?.getBoundingClientRect();
    const midX = ((p1.x + p2.x) / 2) - (rect?.left ?? 0);
    const midY = ((p1.y + p2.y) / 2) - (rect?.top ?? 0);
    const distance = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
    pinchStateRef.current = {
      distance,
      midX,
      midY,
      zoom: viewport.zoom,
      panX: viewport.panX,
      panY: viewport.panY,
    };
    clearLongPressTimer();
    touchPanLastRef.current = null;
    touchNodeDragRef.current = null;
    touchConnectingPointerId.current = null;
    setConnecting(null);
    return true;
  }, [viewport, clearLongPressTimer]);

  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    if (!isTouchLike(e)) return;
    lastTouchTimeRef.current = Date.now();
    activeTouchPointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { containerRef.current?.setPointerCapture(e.pointerId); } catch {}

    if (activeTouchPointers.current.size === 2) {
      beginPinchIfTwoPointers();
      return;
    }

    if (activeTouchPointers.current.size === 1) {
      setContextMenu(null);
      setSpawnMenuState(null);
      touchPanLastRef.current = {
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
      // Long-press on empty canvas opens context menu on touchscreens
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        const localX = e.clientX - rect.left;
        const localY = e.clientY - rect.top;
        clearLongPressTimer();
        longPressTimerRef.current = setTimeout(() => {
          if (touchPanLastRef.current && !touchPanLastRef.current.moved && activeTouchPointers.current.size === 1) {
            setContextMenu({
              x: localX,
              y: localY,
              graphX: (localX - viewport.panX) / viewport.zoom,
              graphY: (localY - viewport.panY) / viewport.zoom,
            });
            touchPanLastRef.current = null;
          }
        }, 450);
      }
    }
  };

  const handleNodePointerDown = (e: React.PointerEvent, nodeId: string) => {
    if (!isTouchLike(e)) return;
    e.stopPropagation();
    lastTouchTimeRef.current = Date.now();
    activeTouchPointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { containerRef.current?.setPointerCapture(e.pointerId); } catch {}

    if (activeTouchPointers.current.size === 2) {
      beginPinchIfTwoPointers();
      return;
    }

    setContextMenu(null);
    setSpawnMenuState(null);
    clearLongPressTimer();
    touchPanLastRef.current = null;
    touchNodeDragRef.current = {
      pointerId: e.pointerId,
      nodeId,
      lastX: e.clientX,
      lastY: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    if (!selectedNodeIds.has(nodeId)) {
      onSelectionChange?.(new Set([nodeId]));
    }
  };

  const handleSocketPointerDown = (e: React.PointerEvent, nodeId: string, socketId: string, type: 'input' | 'output') => {
    if (!isTouchLike(e)) return;
    e.stopPropagation();
    lastTouchTimeRef.current = Date.now();
    activeTouchPointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { containerRef.current?.setPointerCapture(e.pointerId); } catch {}

    if (activeTouchPointers.current.size === 2) {
      beginPinchIfTwoPointers();
      return;
    }

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    clearLongPressTimer();
    touchPanLastRef.current = null;
    touchNodeDragRef.current = null;
    touchConnectingPointerId.current = e.pointerId;
    const node = nodes.find(n => n.id === nodeId);
    const socket = (type === 'input' ? node?.inputs : node?.outputs)?.find(s => s.id === socketId);
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setConnecting({ nodeId, socketId, type, dataType: socket?.dataType, startX: x, startY: y, endX: x, endY: y });
  };

  const handleSocketPointerUp = (e: React.PointerEvent, targetNodeId: string, targetSocketId: string, targetType: 'input' | 'output') => {
    if (!isTouchLike(e)) return;
    e.stopPropagation();
    lastTouchTimeRef.current = Date.now();
    activeTouchPointers.current.delete(e.pointerId);
    if (connecting) {
      completeConnection(connecting, targetNodeId, targetSocketId, targetType);
      setConnecting(null);
    }
    touchConnectingPointerId.current = null;
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    if (!isTouchLike(e)) return;
    if (!activeTouchPointers.current.has(e.pointerId)) return;
    lastTouchTimeRef.current = Date.now();
    activeTouchPointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // 2-finger pinch-to-zoom + pan
    if (activeTouchPointers.current.size === 2 && pinchStateRef.current && onViewportChange) {
      const pts = Array.from(activeTouchPointers.current.values());
      const p1 = pts[0]!;
      const p2 = pts[1]!;
      const rect = containerRef.current?.getBoundingClientRect();
      const midX = ((p1.x + p2.x) / 2) - (rect?.left ?? 0);
      const midY = ((p1.y + p2.y) / 2) - (rect?.top ?? 0);
      const distance = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const initial = pinchStateRef.current;
      const nextZoom = Math.max(minZoom, Math.min(maxZoom, initial.zoom * (distance / initial.distance)));
      const graphX = (initial.midX - initial.panX) / initial.zoom;
      const graphY = (initial.midY - initial.panY) / initial.zoom;
      onViewportChange({
        zoom: Number(nextZoom.toFixed(3)),
        panX: midX - graphX * nextZoom,
        panY: midY - graphY * nextZoom,
      });
      return;
    }

    // 1-finger wire drag
    if (touchConnectingPointerId.current === e.pointerId && connecting && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setConnecting(prev => prev ? { ...prev, endX: e.clientX - rect.left, endY: e.clientY - rect.top } : null);
      return;
    }

    // 1-finger node drag
    if (touchNodeDragRef.current && touchNodeDragRef.current.pointerId === e.pointerId && onNodesChange) {
      const state = touchNodeDragRef.current;
      const dxScreen = e.clientX - state.lastX;
      const dyScreen = e.clientY - state.lastY;
      if (!state.moved && Math.hypot(e.clientX - state.startX, e.clientY - state.startY) > 6) {
        state.moved = true;
      }
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      if (state.moved) {
        const dx = dxScreen / viewport.zoom;
        const dy = dyScreen / viewport.zoom;
        const targetId = state.nodeId;
        onNodesChange(nodes.map(n => n.id === targetId ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } } : n));
      }
      return;
    }

    // 1-finger canvas pan
    if (touchPanLastRef.current && touchPanLastRef.current.pointerId === e.pointerId && onViewportChange) {
      const state = touchPanLastRef.current;
      const dx = e.clientX - state.x;
      const dy = e.clientY - state.y;
      if (!state.moved && Math.hypot(e.clientX - state.startX, e.clientY - state.startY) > 8) {
        state.moved = true;
        clearLongPressTimer();
      }
      state.x = e.clientX;
      state.y = e.clientY;
      if (state.moved) {
        onViewportChange({ ...viewport, panX: viewport.panX + dx, panY: viewport.panY + dy });
      }
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent) => {
    if (!isTouchLike(e)) return;
    lastTouchTimeRef.current = Date.now();
    activeTouchPointers.current.delete(e.pointerId);
    try { containerRef.current?.releasePointerCapture(e.pointerId); } catch {}
    clearLongPressTimer();

    if (activeTouchPointers.current.size < 2) {
      pinchStateRef.current = null;
    }

    // Finish touch wire drag using elementFromPoint so touch drops snap to target sockets
    if (touchConnectingPointerId.current === e.pointerId && connecting) {
      touchConnectingPointerId.current = null;
      const hitEl = typeof document !== 'undefined'
        ? document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-floks-socket-node]') as HTMLElement | null
        : null;
      const targetNodeId = hitEl?.getAttribute('data-floks-socket-node');
      const targetSocketId = hitEl?.getAttribute('data-floks-socket-id');
      const targetType = hitEl?.getAttribute('data-floks-socket-type') as 'input' | 'output' | null;
      if (targetNodeId && targetSocketId && (targetType === 'input' || targetType === 'output')) {
        completeConnection(connecting, targetNodeId, targetSocketId, targetType);
      } else if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const dropX = e.clientX - rect.left;
        const dropY = e.clientY - rect.top;
        if (Math.hypot(dropX - connecting.startX, dropY - connecting.startY) > 12) {
          setPickerState({
            x: dropX,
            y: dropY,
            graphX: (dropX - viewport.panX) / viewport.zoom,
            graphY: (dropY - viewport.panY) / viewport.zoom,
            sourceHandle: { nodeId: connecting.nodeId, socketId: connecting.socketId, direction: connecting.type, dataType: connecting.dataType },
          });
        }
      }
      setConnecting(null);
      return;
    }

    // Finish touch node tap / drag (including double-tap detection)
    if (touchNodeDragRef.current && touchNodeDragRef.current.pointerId === e.pointerId) {
      const state = touchNodeDragRef.current;
      touchNodeDragRef.current = null;
      if (!state.moved) {
        const now = Date.now();
        const prevTap = lastNodeTapRef.current;
        if (prevTap && prevTap.nodeId === state.nodeId && now - prevTap.time < 320 && Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) < 28) {
          lastNodeTapRef.current = null;
          onNodeDoubleClick?.(state.nodeId);
        } else {
          lastNodeTapRef.current = { nodeId: state.nodeId, time: now, x: e.clientX, y: e.clientY };
          const clickedNode = nodes.find(n => n.id === state.nodeId);
          if (clickedNode && containerRef.current && onViewportChange) {
            const rect = containerRef.current.getBoundingClientRect();
            if (!isNodeInCenterDeadZone(clickedNode, viewport, rect.width, rect.height)) {
              const targetPan = getCenterPanForNode(clickedNode, viewport, rect.width, rect.height);
              smoothPanTo(targetPan.panX, targetPan.panY);
            }
          }
        }
      }
      return;
    }

    // Finish empty-canvas tap (clear selection) or pan
    if (touchPanLastRef.current && touchPanLastRef.current.pointerId === e.pointerId) {
      const state = touchPanLastRef.current;
      touchPanLastRef.current = null;
      if (!state.moved) {
        onSelectionChange?.(new Set());
      }
    }
  };

  // --- Desktop Mouse Handlers (preserved for mouse & unit tests) ---
  const handleMouseDown = (e: React.MouseEvent) => {
    if (recentlyTouched()) return;
    setContextMenu(null);
    setSpawnMenuState(null);
    if (e.button === 1) { // Middle click: Pan canvas
      setIsPanning(true);
      return;
    }
    if (e.button === 0 && e.target === containerRef.current) { // Left click canvas: Box selection
      const rect = containerRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      setBoxSelection({ startX: x, startY: y, endX: x, endY: y });
      onSelectionChange?.(new Set());
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (recentlyTouched()) return;
    if (containerRef.current) {
      const r = containerRef.current.getBoundingClientRect();
      lastMousePos.current = { screenX: e.clientX - r.left, screenY: e.clientY - r.top };
    }
    if (isPanning && onViewportChange) {
      onViewportChange({ ...viewport, panX: viewport.panX + e.movementX, panY: viewport.panY + e.movementY });
      return;
    }
    if (boxSelection && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setBoxSelection(prev => prev ? { ...prev, endX: e.clientX - rect.left, endY: e.clientY - rect.top } : null);
      return;
    }
    if (dragNodeId && onNodesChange) {
      if (nodeMouseDownPos.current) {
        const dist = Math.hypot(e.clientX - nodeMouseDownPos.current.x, e.clientY - nodeMouseDownPos.current.y);
        if (dist > 4) {
          hasDraggedNode.current = true;
        }
      }
      const dx = e.movementX / viewport.zoom;
      const dy = e.movementY / viewport.zoom;
      onNodesChange(nodes.map(n => n.id === dragNodeId ? { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } } : n));
      return;
    }
    if (connecting && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setConnecting(prev => prev ? { ...prev, endX: e.clientX - rect.left, endY: e.clientY - rect.top } : null);
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (recentlyTouched()) return;
    setIsPanning(false);

    // Left-click node selection (without dragging): auto-pan to center IF outside dead zone
    if (nodeMouseDownPos.current && !hasDraggedNode.current) {
      const clickedId = nodeMouseDownPos.current.nodeId;
      const clickedNode = nodes.find(n => n.id === clickedId);
      if (clickedNode && containerRef.current && onViewportChange) {
        const rect = containerRef.current.getBoundingClientRect();
        if (!isNodeInCenterDeadZone(clickedNode, viewport, rect.width, rect.height)) {
          const targetPan = getCenterPanForNode(clickedNode, viewport, rect.width, rect.height);
          smoothPanTo(targetPan.panX, targetPan.panY);
        }
      }
    }
    // When dragging a node (hasDraggedNode.current is true): DO NOT auto-pan! Camera stays put.

    nodeMouseDownPos.current = null;
    hasDraggedNode.current = false;
    setDragNodeId(null);
    if (boxSelection) {
      const selected = getNodesInSelection(boxSelection.startX, boxSelection.startY, boxSelection.endX, boxSelection.endY, nodes, viewport);
      onSelectionChange?.(new Set(selected));
      setBoxSelection(null);
    }
    if (connecting && containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      const dropX = e.clientX - rect.left;
      const dropY = e.clientY - rect.top;
      const graphX = (dropX - viewport.panX) / viewport.zoom;
      const graphY = (dropY - viewport.panY) / viewport.zoom;
      // Dropped on empty canvas: open CompatibleNodePicker
      setPickerState({
        x: dropX, y: dropY, graphX, graphY,
        sourceHandle: { nodeId: connecting.nodeId, socketId: connecting.socketId, direction: connecting.type, dataType: connecting.dataType }
      });
      setConnecting(null);
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setContextMenu({ x, y, graphX: (x - viewport.panX) / viewport.zoom, graphY: (y - viewport.panY) / viewport.zoom });
  };

  const handleNodeMouseDown = (e: React.MouseEvent, nodeId: string) => {
    if (recentlyTouched()) return;
    e.stopPropagation();
    if (e.button === 0) {
      nodeMouseDownPos.current = { x: e.clientX, y: e.clientY, nodeId };
      hasDraggedNode.current = false;
      setDragNodeId(nodeId);
      if (e.metaKey || e.ctrlKey) { // Cmd+Click toggle
        const next = new Set(selectedNodeIds);
        if (next.has(nodeId)) next.delete(nodeId); else next.add(nodeId);
        onSelectionChange?.(next);
      } else if (!selectedNodeIds.has(nodeId)) {
        onSelectionChange?.(new Set([nodeId]));
      }
    }
  };

  const handleSocketMouseDown = (e: React.MouseEvent, nodeId: string, socketId: string, type: 'input' | 'output') => {
    if (recentlyTouched()) return;
    e.stopPropagation();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const node = nodes.find(n => n.id === nodeId);
    const socket = (type === 'input' ? node?.inputs : node?.outputs)?.find(s => s.id === socketId);
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    setConnecting({ nodeId, socketId, type, dataType: socket?.dataType, startX: x, startY: y, endX: x, endY: y });
  };

  const handleSocketMouseUp = (e: React.MouseEvent, targetNodeId: string, targetSocketId: string, targetType: 'input' | 'output') => {
    if (recentlyTouched()) return;
    e.stopPropagation();
    if (!connecting) return;
    completeConnection(connecting, targetNodeId, targetSocketId, targetType);
    setConnecting(null);
  };

  // Spawn node(s) and solidify connections immediately
  const handlePickerSelect = useCallback((selectedTypes: string[]) => {
    if (!pickerState || !onNodesChange) return;
    const { graphX, graphY, sourceHandle } = pickerState;
    const newNodes: GraphNode[] = [];
    const newEdges: GraphEdge[] = [];
    selectedTypes.forEach((type, idx) => {
      const id = `node-${Date.now()}-${idx}`;
      const posX = graphX + idx * 200;
      const posY = graphY + idx * 40;
      const def = availableNodeTypes?.find(d => d.type === type) || ConnectionRuleStore.getNodeType(type);
      const isSourceOut = sourceHandle.direction === 'output';
      const inputs = def?.inputs?.map(i => ({ id: i.id, label: i.label || i.id, type: 'input' as const, dataType: i.dataType })) ?? [{ id: 'in-1', label: 'In', type: 'input' as const, dataType: sourceHandle.dataType || 'ANY' }];
      const outputs = def?.outputs?.map(o => ({ id: o.id, label: o.label || o.id, type: 'output' as const, dataType: o.dataType })) ?? [{ id: 'out-1', label: 'Out', type: 'output' as const, dataType: sourceHandle.dataType || 'ANY' }];
      newNodes.push({ id, type, label: def?.label || type, position: { x: posX, y: posY }, inputs, outputs });
      const targetSocket = isSourceOut ? inputs[0] : outputs[0];
      if (targetSocket) {
        newEdges.push({
          id: `edge-${Date.now()}-${idx}`,
          source: isSourceOut ? sourceHandle.nodeId : id,
          sourceSocket: isSourceOut ? sourceHandle.socketId : targetSocket.id,
          target: isSourceOut ? id : sourceHandle.nodeId,
          targetSocket: isSourceOut ? targetSocket.id : sourceHandle.socketId,
          locked: true
        });
      }
    });
    onNodesChange([...nodes, ...newNodes]);
    if (newEdges.length > 0) onEdgesChange?.([...edges, ...newEdges]);
    setPickerState(null);
  }, [pickerState, nodes, edges, availableNodeTypes, onNodesChange, onEdgesChange]);

  const handleSocketNudgeChange = (nodeId: string, socketId: string, nudge: { x: number; y: number }) => {
    if (!onNodesChange) return;
    const updatedNodes = nodes.map(n => {
      if (n.id !== nodeId) return n;
      const updateList = (list?: Socket[]) => list?.map(s => s.id === socketId ? { ...s, offset: nudge } : s);
      return {
        ...n,
        inputs: updateList(n.inputs),
        outputs: updateList(n.outputs)
      };
    });
    onNodesChange(updatedNodes);
  };

  const nodesData = nodes.reduce((acc, node) => {
    const p = canvasToScreen(node.position.x, node.position.y, viewport);
    acc[node.id] = {
      x: p.x,
      y: p.y,
      width: (node.width ?? 150) * viewport.zoom,
      height: (node.height ?? 100) * viewport.zoom,
      inputs: node.inputs || [],
      outputs: node.outputs || [],
      zoom: viewport.zoom
    };
    return acc;
  }, {} as Record<string, any>);

  const controlBtnStyle: React.CSSProperties = {
    minWidth: 36,
    height: 36,
    padding: '0 10px',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: '1px solid var(--skipo-border, #334155)',
    backgroundColor: 'var(--skipo-surface, rgba(24, 26, 31, 0.92))',
    color: 'var(--skipo-text, #f8fafc)',
    fontSize: 12,
    fontWeight: 700,
    fontFamily: 'var(--skipo-font-mono, monospace)',
    borderRadius: 6,
    cursor: 'pointer',
    touchAction: 'manipulation',
  };

  return (
    <div
      ref={containerRef}
      style={{
        width: '100%',
        height: '100%',
        position: 'relative',
        overflow: 'hidden',
        touchAction: 'none',
        overscrollBehavior: 'contain',
        backgroundColor: 'var(--skipo-surface-dark, #181a1f)',
      }}
      onWheel={handleWheel}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerUp}
      onPointerCancel={handleCanvasPointerUp}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onContextMenu={handleContextMenu}
    >
      <WireRenderer edges={edges} nodesData={nodesData} connecting={connecting ? { startX: connecting.startX, startY: connecting.startY, endX: connecting.endX, endY: connecting.endY } : null} />
      <div style={{ position: 'absolute', top: 0, left: 0, transformOrigin: '0 0', transform: `translate(${viewport.panX}px, ${viewport.panY}px) scale(${viewport.zoom})` }}>
        {nodes.map(node => (
          <NodeCard
            key={node.id}
            node={node}
            selected={selectedNodeIds.has(node.id)}
            onMouseDown={handleNodeMouseDown}
            onPointerDown={handleNodePointerDown}
            onDoubleClick={onNodeDoubleClick}
            onSocketMouseDown={handleSocketMouseDown}
            onSocketMouseUp={handleSocketMouseUp}
            onSocketPointerDown={handleSocketPointerDown}
            onSocketPointerUp={handleSocketPointerUp}
            onSocketNudgeChange={handleSocketNudgeChange}
            getSocketTelemetry={getSocketTelemetry ? (nodeId, socketId, isOutput) => getSocketTelemetry(nodes.find(n => n.id === nodeId)!, socketId, isOutput) : undefined}
          />
        ))}
      </div>
      {boxSelection && (
        <div style={{ position: 'absolute', left: Math.min(boxSelection.startX, boxSelection.endX), top: Math.min(boxSelection.startY, boxSelection.endY), width: Math.abs(boxSelection.endX - boxSelection.startX), height: Math.abs(boxSelection.endY - boxSelection.startY), backgroundColor: 'rgba(97, 175, 239, 0.18)', border: '1px solid var(--skipo-accent, #61afef)', pointerEvents: 'none' }} />
      )}

      {/* Touch & Mobile Graph Controls (Zoom, Fit, Add Node, Delete Selected) */}
      <div
        aria-label="Graph canvas controls"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          right: 12,
          bottom: 'max(12px, env(safe-area-inset-bottom))',
          zIndex: 48,
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'flex-end',
          gap: 6,
          maxWidth: 'calc(100% - 24px)',
          pointerEvents: 'auto',
        }}
      >
        {onNodesChange && (
          <button
            type="button"
            aria-label="Add node"
            onClick={openSpawnMenuAtCenter}
            style={{ ...controlBtnStyle, borderColor: 'var(--skipo-accent, #61afef)', color: 'var(--skipo-accent, #61afef)' }}
          >
            + Node
          </button>
        )}
        {selectedNodeIds.size > 0 && onNodesChange && (
          <button
            type="button"
            aria-label="Delete selected nodes"
            onClick={deleteSelectedNodes}
            style={{ ...controlBtnStyle, borderColor: 'rgba(239, 68, 68, 0.7)', color: '#fca5a5' }}
          >
            Delete ({selectedNodeIds.size})
          </button>
        )}
        {onViewportChange && (
          <>
            <button type="button" aria-label="Zoom out" onClick={() => zoomByStep(0.8)} style={controlBtnStyle}>−</button>
            <button type="button" aria-label="Fit graph to view" onClick={fitView} style={controlBtnStyle}>
              {Math.round(viewport.zoom * 100)}%
            </button>
            <button type="button" aria-label="Zoom in" onClick={() => zoomByStep(1.25)} style={controlBtnStyle}>+</button>
          </>
        )}
      </div>

      {pickerState && (
        <CompatibleNodePicker x={pickerState.x} y={pickerState.y} sourceHandle={pickerState.sourceHandle} availableNodeTypes={availableNodeTypes} onSelect={handlePickerSelect} onClose={() => setPickerState(null)} />
      )}
      {contextMenu && (
        <CanvasContextMenu
          x={contextMenu.x} y={contextMenu.y} availableNodeTypes={availableNodeTypes} hasSelection={selectedNodeIds.size > 0}
          onSpawnNode={(type) => {
            const def = availableNodeTypes?.find(d => d.type === type) || ConnectionRuleStore.getNodeType(type);
            const id = `node-${Date.now()}`;
            const inputs = def?.inputs?.map(i => ({ id: i.id, label: i.label || i.id, type: 'input' as const, dataType: i.dataType })) ?? [{ id: 'in-1', label: 'In', type: 'input' as const }];
            const outputs = def?.outputs?.map(o => ({ id: o.id, label: o.label || o.id, type: 'output' as const, dataType: o.dataType })) ?? [{ id: 'out-1', label: 'Out', type: 'output' as const }];
            onNodesChange?.([...nodes, { id, type, label: def?.label || type, position: { x: contextMenu.graphX, y: contextMenu.graphY }, inputs, outputs }]);
          }}
          onOpenSpawnMenu={() => {
            setSpawnMenuState({
              x: contextMenu.x,
              y: contextMenu.y,
              graphX: contextMenu.graphX,
              graphY: contextMenu.graphY
            });
          }}
          onSelectAll={() => onSelectionChange?.(new Set(nodes.map(n => n.id)))}
          onDeleteSelected={deleteSelectedNodes}
          onClearSelection={() => onSelectionChange?.(new Set())}
          onClose={() => setContextMenu(null)}
        />
      )}
      {spawnMenuState && (
        <NodeSearchPalette
          x={spawnMenuState.x}
          y={spawnMenuState.y}
          availableNodeTypes={availableNodeTypes}
          onSpawnNode={(type) => {
            const def = availableNodeTypes?.find(d => d.type === type) || ConnectionRuleStore.getNodeType(type);
            const id = `node-${Date.now()}`;
            const inputs = def?.inputs?.map(i => ({ id: i.id, label: i.label || i.id, type: 'input' as const, dataType: i.dataType })) ?? [{ id: 'in-1', label: 'In', type: 'input' as const }];
            const outputs = def?.outputs?.map(o => ({ id: o.id, label: o.label || o.id, type: 'output' as const, dataType: o.dataType })) ?? [{ id: 'out-1', label: 'Out', type: 'output' as const }];
            onNodesChange?.([...nodes, { id, type, label: def?.label || type, position: { x: spawnMenuState.graphX, y: spawnMenuState.graphY }, inputs, outputs }]);
            setSpawnMenuState(null);
          }}
          onClose={() => setSpawnMenuState(null)}
        />
      )}
    </div>
  );
}
