'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { GraphEdge, GraphNode, NodeDefinition, Trace, ViewportState, SolidConnection, SpaceNode, NodeConnection } from '@floks/contracts';
import { ConnectionRuleStore, MagneticGraphManager } from '@floks/contracts';
import { defineFrnlComponent } from '@ultrst-armada/frnlts';
import { useFrnlComponent } from '@ultrst-armada/frnlts/react';
import { useFloksFrnlStore } from '@floks/ui';
import { NodeGraphCanvas } from '../NodeGraphCanvas.js';
import { usePredictiveGraph2D } from '../predictive/usePredictiveGraph2D.js';
import { assertFloksSelectedNodeIds } from './selectionContract.js';
import {
  assertNoNodeGraphChildren,
  detectSiblingFloatingOverlays,
  warnNodeGraphViewportPersistenceOverride,
  type NodeDetailsRenderHelpers,
} from './nodeGraphControlsPolicy.js';
import { loadPersistedViewport, savePersistedViewport } from './viewportPersistence.js';

export interface FrnlEditableNodeGraphProps {
  id?: string;
  parentId?: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  viewport?: ViewportState;
  /** Persist zoom and pan across tab switches and nested graph traversal (default: true). Setting false emits a policy warning. */
  persistViewport?: boolean;
  /** Stable key used to persist zoom and pan per graph instance (defaults to `id`). */
  viewportPersistenceKey?: string;
  selectedNodeIds?: ReadonlySet<string>;
  availableNodeTypes?: NodeDefinition[];
  magneticEnabled?: boolean;
  autoSolidifyEnabled?: boolean;
  magneticCutoff?: number;
  signalTelemetryEnabled?: boolean;
  getSocketTelemetry?: (node: GraphNode, socketId: string, isOutput: boolean) => unknown;
  renderNodeDetails?: (node: GraphNode, helpers: NodeDetailsRenderHelpers) => React.ReactNode;
  /** Floating child overlays on FrnlEditableNodeGraph are forbidden; put node controls in renderNodeDetails. */
  children?: never;
  className?: string;
  style?: React.CSSProperties;
  onNodesChange?: (nodes: GraphNode[]) => void;
  onEdgesChange?: (edges: GraphEdge[]) => void;
  /** Atomic callback invoked when both nodes and edges change together (e.g. Solidify All or node deletion). */
  onGraphChange?: (nodes: GraphNode[], edges: GraphEdge[]) => void;
  onViewportChange?: (viewport: ViewportState) => void;
  onSelectionChange?: (selectedIds: Set<string>) => void;
  onNodeDoubleClick?: (nodeId: string) => void;
  onMagneticTracesChange?: (traces: Trace[]) => void;
  onMagneticTraceSolidify?: (trace: Trace | SolidConnection) => void;
  onPredictiveSolidify?: (ghostId: string, ghost?: any) => void;
  onPredictiveSolidifyAllForNode?: (nodeId: string, ghosts?: any[]) => void;
  onPredictiveSolidifyAll?: (ghosts?: any[]) => void;
}

export const frnlEditableNodeGraphDefinition = defineFrnlComponent({
  name: 'frnlEditableNodeGraph',
  states: {
    idle: {
      name: 'idle',
      events: {
        nodesChange: { functionId: 'frnlEditableNodeGraph.idle.nodesChange' },
        edgesChange: { functionId: 'frnlEditableNodeGraph.idle.edgesChange' },
        selectionChange: { functionId: 'frnlEditableNodeGraph.idle.selectionChange' },
        viewportChange: { functionId: 'frnlEditableNodeGraph.idle.viewportChange' },
        magneticTraceSolidify: { functionId: 'frnlEditableNodeGraph.idle.magneticTraceSolidify' },
        predictiveSolidify: { functionId: 'frnlEditableNodeGraph.idle.predictiveSolidify' },
        predictiveSolidifyAll: { functionId: 'frnlEditableNodeGraph.idle.predictiveSolidifyAll' },
      },
      visualParameters: {
        canvasBackground: 'var(--frnl-editable-node-graph-background, var(--skipo-surface-dark, #181a1f))',
        magneticColor: 'var(--frnl-editable-node-graph-magnetic, #38bdf8)',
      },
      phases: { sustainPhase: { visualDefinition: { parameters: {} } } },
    },
    disabled: {
      name: 'disabled',
      events: {
        nodesChange: { functionId: 'frnlEditableNodeGraph.disabled.nodesChange' },
        edgesChange: { functionId: 'frnlEditableNodeGraph.disabled.edgesChange' },
        selectionChange: { functionId: 'frnlEditableNodeGraph.disabled.selectionChange' },
        viewportChange: { functionId: 'frnlEditableNodeGraph.disabled.viewportChange' },
        magneticTraceSolidify: { functionId: 'frnlEditableNodeGraph.disabled.magneticTraceSolidify' },
        predictiveSolidify: { functionId: 'frnlEditableNodeGraph.disabled.predictiveSolidify' },
        predictiveSolidifyAll: { functionId: 'frnlEditableNodeGraph.disabled.predictiveSolidifyAll' },
      },
      visualParameters: { opacity: 0.6 },
      phases: { sustainPhase: { visualDefinition: { parameters: {} } } },
    },
  },
});

function socketPoint(node: GraphNode, socketId: string, output: boolean, viewport: ViewportState) {
  const sockets = output ? node.outputs ?? [] : node.inputs ?? [];
  const foundIndex = sockets.findIndex((socket) => socket.id === socketId);
  const index = foundIndex >= 0 ? foundIndex : 0;
  const socket = sockets[index];
  const total = sockets.length || 1;
  const width = node.width ?? 130;
  const height = node.height ?? 130;
  const topOffset = total === 1 ? height * 0.45 : (height * 0.25) + index * 24;
  const x = (output ? width : 0) + (socket?.offset?.x ?? 0);
  const y = topOffset + (socket?.offset?.y ?? 0);
  return {
    x: node.position.x * viewport.zoom + viewport.panX + x * viewport.zoom,
    y: node.position.y * viewport.zoom + viewport.panY + y * viewport.zoom,
  };
}

function materializePredictiveGhostBatch(
  ghosts: any[],
  existingNodes: GraphNode[],
  existingEdges: GraphEdge[],
): { nodes: GraphNode[]; edges: GraphEdge[]; addedNodes: GraphNode[]; addedEdges: GraphEdge[] } {
  const nextNodes = [...existingNodes];
  const nextEdges = [...existingEdges];
  const nodeIds = new Set(existingNodes.map((n) => n.id));
  const edgeKeys = new Set(
    existingEdges.map((e) => `${e.source}:${e.sourceSocket ?? ''}->${e.target}:${e.targetSocket ?? ''}`)
  );
  const addedNodes: GraphNode[] = [];
  const addedEdges: GraphEdge[] = [];

  for (let idx = 0; idx < ghosts.length; idx += 1) {
    const ghost = ghosts[idx];
    if (!ghost) continue;
    const rawProto = ghost.prototypeNode as GraphNode | undefined;
    const position = rawProto?.position ?? {
      x: Number(ghost.worldPosition?.[0] ?? 0),
      y: Number(ghost.worldPosition?.[2] ?? ghost.worldPosition?.[1] ?? 0),
    };
    const proto: GraphNode = rawProto
      ? { ...rawProto, position: { x: Number(rawProto.position?.x ?? position.x), y: Number(rawProto.position?.y ?? position.y) } }
      : {
          id: String(ghost.id || `node-${Date.now()}-${idx}`),
          type: String(ghost.spawnType || 'node'),
          label: String(ghost.label || ghost.spawnType || 'Node'),
          position,
          inputs: [],
          outputs: [],
        } as GraphNode;

    if (!nodeIds.has(proto.id)) {
      nodeIds.add(proto.id);
      nextNodes.push(proto);
      addedNodes.push(proto);
    }

    if (ghost.parentNodeId && ghost.matchingSocketId && ghost.parentSocketId) {
      const isGhostToParent = ghost.parentSocketPolarity === 'input';
      const source = isGhostToParent ? proto.id : String(ghost.parentNodeId);
      const sourceSocket = isGhostToParent ? String(ghost.matchingSocketId) : String(ghost.parentSocketId);
      const target = isGhostToParent ? String(ghost.parentNodeId) : proto.id;
      const targetSocket = isGhostToParent ? String(ghost.parentSocketId) : String(ghost.matchingSocketId);
      const key = `${source}:${sourceSocket}->${target}:${targetSocket}`;
      if (!edgeKeys.has(key)) {
        edgeKeys.add(key);
        const newEdge: GraphEdge = {
          id: `edge-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          source,
          sourceSocket,
          target,
          targetSocket,
          locked: true,
        };
        nextEdges.push(newEdge);
        addedEdges.push(newEdge);
      }
    }
  }

  return { nodes: nextNodes, edges: nextEdges, addedNodes, addedEdges };
}

export const FrnlEditableNodeGraph: React.FC<FrnlEditableNodeGraphProps> = ({
  id = 'frnlEditableNodeGraph',
  parentId,
  nodes,
  edges,
  viewport,
  persistViewport = true,
  viewportPersistenceKey,
  selectedNodeIds: rawSelectedNodeIds,
  availableNodeTypes,
  magneticEnabled = true,
  autoSolidifyEnabled = false,
  magneticCutoff = 320,
  signalTelemetryEnabled = true,
  getSocketTelemetry,
  renderNodeDetails,
  className,
  style,
  onNodesChange,
  onEdgesChange,
  onGraphChange,
  onViewportChange,
  onSelectionChange,
  onNodeDoubleClick,
  onMagneticTracesChange,
  onMagneticTraceSolidify,
  onPredictiveSolidify,
  onPredictiveSolidifyAllForNode,
  onPredictiveSolidifyAll,
  children,
}) => {
  assertNoNodeGraphChildren(children, 'FrnlEditableNodeGraph');
  if (persistViewport === false) {
    warnNodeGraphViewportPersistenceOverride('FrnlEditableNodeGraph');
  }
  const effectiveViewportKey = viewportPersistenceKey || id;
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    detectSiblingFloatingOverlays(rootRef.current);
  }, []);
  const selectedNodeIds = useMemo(
    () => assertFloksSelectedNodeIds(rawSelectedNodeIds, 'FrnlEditableNodeGraph'),
    [rawSelectedNodeIds]
  );
  const store = useFloksFrnlStore();
  const [uncontrolledViewport, setUncontrolledViewport] = useState<ViewportState>(() => {
    if (persistViewport) {
      const persisted = loadPersistedViewport(effectiveViewportKey);
      if (persisted) return persisted;
    }
    return viewport ?? { panX: 0, panY: 0, zoom: 1 };
  });
  const isViewportControlled = viewport !== undefined && onViewportChange !== undefined;
  const effectiveViewport = isViewportControlled ? viewport : uncontrolledViewport;

  useEffect(() => {
    if (!persistViewport) return;
    const persisted = loadPersistedViewport(effectiveViewportKey);
    if (!persisted) return;
    if (isViewportControlled) {
      if (
        persisted.panX !== viewport.panX ||
        persisted.panY !== viewport.panY ||
        persisted.zoom !== viewport.zoom
      ) {
        onViewportChange(persisted);
      }
    } else {
      setUncontrolledViewport(persisted);
    }
  }, [effectiveViewportKey, persistViewport]);

  const [traces, setTraces] = useState<Trace[]>([]);
  const [inspectedNodeId, setInspectedNodeId] = useState<string | null>(null);
  const [isDetailsPinned, setIsDetailsPinned] = useState(false);
  const manager = useMemo(() => new MagneticGraphManager(magneticCutoff), [magneticCutoff]);

  const commitGraphUpdate = (nextNodes: GraphNode[], nextEdges: GraphEdge[]) => {
    if (onGraphChange) {
      onGraphChange(nextNodes, nextEdges);
      return;
    }
    onNodesChange?.(nextNodes);
    onEdgesChange?.(nextEdges);
  };

  const handleSolidifyPredictiveBatch = (ghosts: any[]) => {
    if (!ghosts || ghosts.length === 0) return;
    if (onPredictiveSolidify) {
      for (const ghost of ghosts) onPredictiveSolidify(ghost.id, ghost);
      return;
    }
    if (!onGraphChange && !onNodesChange) return;
    const materialized = materializePredictiveGhostBatch(ghosts, nodes, edges);
    if (materialized.addedNodes.length > 0 || materialized.addedEdges.length > 0) {
      commitGraphUpdate(materialized.nodes, materialized.edges);
    }
  };

  const predictive = usePredictiveGraph2D({
    nodes: nodes as any,
    connections: edges as any,
    selectedNodeId: selectedNodeIds.size === 1 ? Array.from(selectedNodeIds)[0] : null,
    selectedNodeIds: Array.from(selectedNodeIds),
    availableNodeTypes,
    onSolidifyPredictiveNodes: handleSolidifyPredictiveBatch,
  });

  useEffect(() => {
    if (selectedNodeIds.size === 1) {
      const onlyId = Array.from(selectedNodeIds)[0] ?? null;
      if (!isDetailsPinned || !inspectedNodeId) {
        setInspectedNodeId(onlyId);
      }
    } else if (selectedNodeIds.size === 0 && !isDetailsPinned) {
      setInspectedNodeId(null);
    }
  }, [selectedNodeIds, isDetailsPinned, inspectedNodeId]);

  useEffect(() => {
    if (!ConnectionRuleStore.isInitialized()) ConnectionRuleStore.initializeDefaults();
  }, []);

  const handlers = useMemo(() => ({
    'frnlEditableNodeGraph.idle.nodesChange': (value: unknown) => onNodesChange?.(value as GraphNode[]),
    'frnlEditableNodeGraph.idle.edgesChange': (value: unknown) => onEdgesChange?.(value as GraphEdge[]),
    'frnlEditableNodeGraph.idle.selectionChange': (value: unknown) => onSelectionChange?.(value as Set<string>),
    'frnlEditableNodeGraph.idle.viewportChange': (value: unknown) => {
      const next = value as ViewportState;
      if (persistViewport) {
        savePersistedViewport(effectiveViewportKey, next);
      }
      if (!isViewportControlled) {
        setUncontrolledViewport(next);
      }
      onViewportChange?.(next);
    },
    'frnlEditableNodeGraph.idle.magneticTraceSolidify': (value: unknown) => onMagneticTraceSolidify?.(value as Trace | SolidConnection),
    'frnlEditableNodeGraph.idle.predictiveSolidify': (value: unknown) => onPredictiveSolidify?.(String(value)),
    'frnlEditableNodeGraph.idle.predictiveSolidifyAll': () => onPredictiveSolidifyAll?.(),
    'frnlEditableNodeGraph.disabled.nodesChange': () => {},
    'frnlEditableNodeGraph.disabled.edgesChange': () => {},
    'frnlEditableNodeGraph.disabled.selectionChange': () => {},
    'frnlEditableNodeGraph.disabled.viewportChange': () => {},
    'frnlEditableNodeGraph.disabled.magneticTraceSolidify': () => {},
    'frnlEditableNodeGraph.disabled.predictiveSolidify': () => {},
    'frnlEditableNodeGraph.disabled.predictiveSolidifyAll': () => {},
  }), [
    effectiveViewportKey, isViewportControlled, onEdgesChange, onMagneticTraceSolidify, onNodesChange,
    onSelectionChange, onViewportChange, onPredictiveSolidify, onPredictiveSolidifyAll, persistViewport
  ]);

  const frnl = useFrnlComponent({
    id,
    parentId,
    definition: frnlEditableNodeGraphDefinition,
    store,
    state: 'idle',
    properties: { nodeCount: nodes.length, edgeCount: edges.length },
    handlers,
  });

  useEffect(() => {
    if (!magneticEnabled) {
      setTraces([]);
      onMagneticTracesChange?.([]);
      return;
    }

    const next = manager.computeTraces(nodes as unknown as SpaceNode[]);
    setTraces(next);
    onMagneticTracesChange?.(next);

    if (autoSolidifyEnabled && next.length > 0) {
      const resolved = manager.resolveAutoSolidification(nodes as unknown as SpaceNode[], next, edges as unknown as NodeConnection[]);
      for (const trace of resolved) {
        onMagneticTraceSolidify?.(trace);
      }
    }
  }, [autoSolidifyEnabled, edges, magneticEnabled, manager, nodes, onMagneticTracesChange, onMagneticTraceSolidify]);

  const nodeMap = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);

  const visibleTraces = useMemo(() => {
    if (traces.length === 0) return [];
    const connectedPairs = new Set<string>();
    for (const edge of edges) {
      connectedPairs.add(`${edge.source}:${edge.sourceSocket}->${edge.target}:${edge.targetSocket}`);
      connectedPairs.add(`${edge.source}->${edge.target}`);
    }
    const seen = new Set<string>();
    return traces.filter((trace) => {
      const pairKey = `${trace.sourceNodeId}:${trace.sourceHandleId}->${trace.targetNodeId}:${trace.targetHandleId}`;
      const nodeKey = `${trace.sourceNodeId}->${trace.targetNodeId}`;
      if (connectedPairs.has(pairKey) || connectedPairs.has(nodeKey)) return false;
      const uid = trace.id || pairKey;
      if (seen.has(uid)) return false;
      seen.add(uid);
      return true;
    });
  }, [traces, edges]);

  const handleSolidifyTrace = (trace: Trace) => {
    if (onMagneticTraceSolidify) {
      frnl.events.magneticTraceSolidify(trace);
      return;
    }
    if (!onEdgesChange) return;
    const exists = edges.some(
      (e) =>
        e.source === trace.sourceNodeId &&
        e.target === trace.targetNodeId &&
        e.sourceSocket === trace.sourceHandleId &&
        e.targetSocket === trace.targetHandleId
    );
    if (!exists) {
      frnl.events.edgesChange([
        ...edges,
        {
          id: `edge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          source: trace.sourceNodeId,
          sourceSocket: trace.sourceHandleId,
          target: trace.targetNodeId,
          targetSocket: trace.targetHandleId,
          wireType: trace.wireType,
          locked: true,
        },
      ]);
    }
  };

  const handleSolidifyPredictiveGhost = (ghost: any) => {
    handleSolidifyPredictiveBatch([ghost]);
  };

  const effectiveGetSocketTelemetry = useMemo(() => {
    if (!signalTelemetryEnabled) return undefined;
    if (getSocketTelemetry) {
      return (node: GraphNode, socketId: string, isOutput: boolean) => getSocketTelemetry(node, socketId, isOutput);
    }
    return (node: GraphNode, socketId: string, isOutput: boolean) => {
      const socketList = isOutput ? node.outputs : node.inputs;
      const socket = socketList?.find((s) => s.id === socketId);
      const data = (node as any).data as Record<string, any> | undefined;
      const directVal = isOutput
        ? (data?.signalValues?.[socketId] ?? data?.outputs?.[socketId] ?? data?.lastOutput)
        : (data?.configuredInputs?.[socketId] ?? data?.signalValues?.[socketId] ?? data?.inputs?.[socketId]);
      const connectedEdge = edges.find((ed) =>
        isOutput ? (ed.source === node.id && ed.sourceSocket === socketId) : (ed.target === node.id && ed.targetSocket === socketId)
      ) as any;
      const edgeVal = connectedEdge?.lastSignalPayload ?? connectedEdge?.value;
      const value = directVal !== undefined ? directVal : edgeVal;
      const signalType = String(socket?.dataType || socket?.signalType || connectedEdge?.wireType || 'ANY');
      return {
        signalType,
        value,
        active: value !== undefined || Boolean(connectedEdge),
      };
    };
  }, [signalTelemetryEnabled, getSocketTelemetry, edges]);

  const inspectedNode = inspectedNodeId ? nodeMap.get(inspectedNodeId) ?? null : null;

  const detailsHelpers: NodeDetailsRenderHelpers | null = useMemo(() => {
    if (!inspectedNode) return null;
    const updateNode: NodeDetailsRenderHelpers['updateNode'] = (patch) => {
      const nextNodes = nodes.map((candidate) => {
        if (candidate.id !== inspectedNode.id) return candidate;
        return typeof patch === 'function' ? patch(candidate) : { ...candidate, ...patch };
      });
      frnl.events.nodesChange(nextNodes);
    };
    const updateNodeData: NodeDetailsRenderHelpers['updateNodeData'] = (dataPatch) => {
      updateNode((current) => ({
        ...current,
        data: { ...((current.data as Record<string, unknown> | undefined) ?? {}), ...dataPatch },
      }));
    };
    const deleteNode: NodeDetailsRenderHelpers['deleteNode'] = () => {
      const nextNodes = nodes.filter((candidate) => candidate.id !== inspectedNode.id);
      const nextEdges = edges.filter(
        (edge) => edge.source !== inspectedNode.id && edge.target !== inspectedNode.id
      );
      commitGraphUpdate(nextNodes, nextEdges);
      const nextSelected = new Set(selectedNodeIds);
      nextSelected.delete(inspectedNode.id);
      frnl.events.selectionChange(nextSelected);
      setIsDetailsPinned(false);
      setInspectedNodeId(null);
    };
    const closePanel: NodeDetailsRenderHelpers['closePanel'] = () => {
      setIsDetailsPinned(false);
      setInspectedNodeId(null);
    };
    return { updateNode, updateNodeData, deleteNode, closePanel };
  }, [inspectedNode, nodes, edges, selectedNodeIds, frnl.events]);

  return (
    <div
      ref={rootRef}
      id={id}
      data-frnl-component="frnlEditableNodeGraph"
      data-frnl-state={frnl.state}
      className={className}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        touchAction: 'none',
        overscrollBehavior: 'contain',
        background: frnl.visualParameters.canvasBackground as string,
        opacity: frnl.visualParameters.opacity as number | undefined,
        ...style
      }}
    >
      <NodeGraphCanvas
        nodes={nodes}
        edges={edges}
        viewport={effectiveViewport}
        selectedNodeIds={selectedNodeIds}
        availableNodeTypes={availableNodeTypes}
        onNodesChange={(next) => frnl.events.nodesChange(next)}
        onEdgesChange={(next) => frnl.events.edgesChange(next)}
        onViewportChange={(next) => frnl.events.viewportChange(next)}
        onSelectionChange={(next) => frnl.events.selectionChange(next)}
        onNodeDoubleClick={onNodeDoubleClick}
        getSocketTelemetry={effectiveGetSocketTelemetry}
      />

      {visibleTraces.length > 0 && (
        <>
          <svg aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 40 }}>
            {visibleTraces.map((trace) => {
              const source = nodeMap.get(trace.sourceNodeId);
              const target = nodeMap.get(trace.targetNodeId);
              if (!source || !target) return null;
              const a = socketPoint(source, trace.sourceHandleId, true, effectiveViewport);
              const b = socketPoint(target, trace.targetHandleId, false, effectiveViewport);
              return (
                <line
                  key={trace.id}
                  x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                  stroke={String(frnl.visualParameters.magneticColor ?? '#38bdf8')}
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  opacity={0.4}
                />
              );
            })}
          </svg>
          <div aria-label="Ghost wire solidify controls" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 42 }}>
            {visibleTraces.map((trace) => {
              const source = nodeMap.get(trace.sourceNodeId);
              const target = nodeMap.get(trace.targetNodeId);
              if (!source || !target) return null;
              const a = socketPoint(source, trace.sourceHandleId, true, effectiveViewport);
              const b = socketPoint(target, trace.targetHandleId, false, effectiveViewport);
              const midX = (a.x + b.x) / 2;
              const midY = (a.y + b.y) / 2;
              return (
                <button
                  key={`solidify-${trace.id}`}
                  type="button"
                  aria-label={`Solidify connection ${trace.sourceHandleId} to ${trace.targetHandleId}`}
                  title={`Solidify connection: ${trace.sourceHandleId} → ${trace.targetHandleId}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSolidifyTrace(trace);
                  }}
                  style={{
                    position: 'absolute',
                    left: midX,
                    top: midY,
                    transform: 'translate(-50%, -50%)',
                    pointerEvents: 'auto',
                    width: 26,
                    height: 26,
                    borderRadius: '50%',
                    border: '2px solid #38bdf8',
                    backgroundColor: 'rgba(15, 23, 42, 0.94)',
                    color: '#38bdf8',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    boxShadow: '0 0 12px rgba(56, 189, 248, 0.55)',
                    touchAction: 'manipulation',
                  }}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                  </svg>
                </button>
              );
            })}
          </div>
        </>
      )}

      {predictive.isActive && predictive.traces.length > 0 && (
        <svg aria-label="Predictive connection traces" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 44 }}>
          {predictive.traces.map((trace: any) => {
            const ghost = predictive.ghostNodes.find((candidate: any) => candidate.id === trace.ghostNodeId) as any;
            if (!ghost) return null;
            const parentId = trace.isFromGhostToParent ? trace.targetNodeId : trace.sourceNodeId;
            const parent = nodeMap.get(parentId);
            if (!parent) return null;
            const ghostNode = ghost.prototypeNode as GraphNode;
            const a = trace.isFromGhostToParent
              ? socketPoint(ghostNode, trace.sourceHandleId, true, effectiveViewport)
              : socketPoint(parent, trace.sourceHandleId, true, effectiveViewport);
            const b = trace.isFromGhostToParent
              ? socketPoint(parent, trace.targetHandleId, false, effectiveViewport)
              : socketPoint(ghostNode, trace.targetHandleId, false, effectiveViewport);
            return <line key={trace.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={trace.color ?? 'var(--skipo-accent, #61afef)'} strokeWidth={2} strokeDasharray="4 4" opacity={0.32} />;
          })}
        </svg>
      )}

      {predictive.isActive && predictive.ghostNodes.length > 0 && (
        <>
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            style={{ position: 'absolute', top: 10, right: 10, zIndex: 60, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, maxWidth: 'calc(100% - 20px)', pointerEvents: 'auto' }}
          >
            <button type="button" onClick={predictive.prevScenario} style={{ minWidth: 34, minHeight: 34, padding: '4px 8px', touchAction: 'manipulation' }}>←</button>
            <span style={{ padding: '4px 8px', fontSize: 11 }}>Scenario {predictive.scenarioIndex + 1}</span>
            <button type="button" onClick={predictive.nextScenario} style={{ minWidth: 34, minHeight: 34, padding: '4px 8px', touchAction: 'manipulation' }}>→</button>
            <button type="button" onClick={() => { const ghosts = predictive.ghostNodes as any[]; predictive.solidifyAll(); onPredictiveSolidifyAll?.(ghosts); predictive.close(); }} style={{ minHeight: 34, padding: '4px 10px', touchAction: 'manipulation' }}>Solidify all</button>
          </div>
          <div aria-label="Predictive nodes" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 45 }}>
            {predictive.ghostNodes.map((ghost: any) => {
              const position = ghost.worldPosition ?? [ghost.prototypeNode?.position?.x ?? 0, 0, ghost.prototypeNode?.position?.y ?? 0];
              const x = Number(position[0]) * effectiveViewport.zoom + effectiveViewport.panX;
              const y = Number(position[2] ?? position[1] ?? 0) * effectiveViewport.zoom + effectiveViewport.panY;
              return (
                <button
                  key={ghost.id}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  style={{ position: 'absolute', left: x, top: y, transform: 'translate(-50%, -50%)', pointerEvents: 'auto', opacity: 0.78, border: '1px dashed var(--skipo-accent, #61afef)', background: 'var(--skipo-surface, #20242b)', color: 'var(--skipo-text, #fff)', padding: '8px 12px', minHeight: 36, borderRadius: 6, touchAction: 'manipulation' }}
                  onClick={() => handleSolidifyPredictiveGhost(ghost)}
                >
                  {ghost.prototypeNode?.label ?? ghost.label ?? ghost.id}
                </button>
              );
            })}
          </div>
        </>
      )}
      {inspectedNode && (
        <aside
          aria-label="Node details panel"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            top: 12,
            left: 12,
            width: 'min(290px, calc(100% - 24px))',
            maxHeight: 'calc(100% - 24px)',
            overflowY: 'auto',
            zIndex: 65,
            pointerEvents: 'auto',
            backgroundColor: 'var(--skipo-surface, rgba(17, 24, 39, 0.94))',
            border: '1px solid var(--skipo-border, rgba(148, 163, 184, 0.25))',
            borderRadius: 8,
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
            color: 'var(--skipo-text, #f8fafc)',
            padding: 12,
            fontSize: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8, borderBottom: '1px solid rgba(148, 163, 184, 0.2)', paddingBottom: 6 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {inspectedNode.label || inspectedNode.name || inspectedNode.type}
              </div>
              <div style={{ fontSize: 10, opacity: 0.7, fontFamily: 'monospace' }}>{inspectedNode.type}</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
              {onNodesChange && detailsHelpers && (
                <button
                  type="button"
                  aria-label="Delete node"
                  title="Delete node"
                  onClick={() => detailsHelpers.deleteNode()}
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 5,
                    border: '1px solid rgba(239, 68, 68, 0.45)',
                    backgroundColor: 'transparent',
                    color: 'var(--skipo-danger, #ef4444)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 6h18" />
                    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                  </svg>
                </button>
              )}
              <button
                type="button"
                aria-label={isDetailsPinned ? 'Unpin details panel' : 'Pin details panel'}
                aria-pressed={isDetailsPinned}
                title={isDetailsPinned ? 'Unpin details panel' : 'Pin details panel'}
                onClick={() => setIsDetailsPinned((p) => !p)}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 5,
                  border: `1px solid ${isDetailsPinned ? 'var(--skipo-accent, #38bdf8)' : 'rgba(148, 163, 184, 0.3)'}`,
                  backgroundColor: isDetailsPinned ? 'rgba(56, 189, 248, 0.2)' : 'transparent',
                  color: isDetailsPinned ? 'var(--skipo-accent, #38bdf8)' : 'inherit',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill={isDetailsPinned ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="12" y1="17" x2="12" y2="22" />
                  <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
                </svg>
              </button>
              <button
                type="button"
                aria-label="Close details panel"
                title="Close details panel"
                onClick={() => {
                  setIsDetailsPinned(false);
                  setInspectedNodeId(null);
                }}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 5,
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  backgroundColor: 'transparent',
                  color: 'inherit',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                ✕
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {onNodesChange && detailsHelpers && (
              <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', opacity: 0.7 }}>Label</span>
                <input
                  type="text"
                  aria-label="Node label"
                  value={inspectedNode.label ?? inspectedNode.name ?? ''}
                  onChange={(e) => detailsHelpers.updateNode({ label: e.target.value })}
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '4px 8px',
                    borderRadius: 5,
                    border: '1px solid var(--skipo-border, rgba(148, 163, 184, 0.35))',
                    backgroundColor: 'var(--skipo-bg, rgba(15, 23, 42, 0.7))',
                    color: 'var(--skipo-text, #f8fafc)',
                    fontSize: 12,
                  }}
                />
              </label>
            )}
            {renderNodeDetails && detailsHelpers && (
              <div data-floks-node-controls="true" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {renderNodeDetails(inspectedNode, detailsHelpers)}
              </div>
            )}
            <div style={{ fontSize: 10, opacity: 0.75, fontFamily: 'monospace' }}>
              ID: {inspectedNode.id} • ({Math.round(inspectedNode.position.x)}, {Math.round(inspectedNode.position.y)})
            </div>
            {typeof (inspectedNode as any).data?.description === 'string' && (
              <div style={{ fontSize: 11, opacity: 0.9 }}>{(inspectedNode as any).data.description}</div>
            )}
            {(inspectedNode.inputs?.length ?? 0) > 0 && (
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', opacity: 0.7, marginBottom: 3 }}>Inputs</div>
                {inspectedNode.inputs!.map((sock) => {
                  const tel = effectiveGetSocketTelemetry?.(inspectedNode, sock.id, false) as any;
                  return (
                    <div key={sock.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontFamily: 'monospace', padding: '2px 0' }}>
                      <span>{sock.label || sock.id}</span>
                      <span style={{ opacity: 0.8 }}>
                        {sock.dataType || 'ANY'}{tel?.value !== undefined ? ` = ${typeof tel.value === 'object' ? JSON.stringify(tel.value) : String(tel.value)}` : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {(inspectedNode.outputs?.length ?? 0) > 0 && (
              <div>
                <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', opacity: 0.7, marginBottom: 3 }}>Outputs</div>
                {inspectedNode.outputs!.map((sock) => {
                  const tel = effectiveGetSocketTelemetry?.(inspectedNode, sock.id, true) as any;
                  return (
                    <div key={sock.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontFamily: 'monospace', padding: '2px 0' }}>
                      <span>{sock.label || sock.id}</span>
                      <span style={{ opacity: 0.8 }}>
                        {sock.dataType || 'ANY'}{tel?.value !== undefined ? ` = ${typeof tel.value === 'object' ? JSON.stringify(tel.value) : String(tel.value)}` : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      )}
      {predictive.isActive && predictive.selectedNodesWithGhosts.size > 0 && (
        <div
          aria-label="Predictive node actions"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          style={{ position: 'absolute', left: 10, bottom: 'max(60px, calc(env(safe-area-inset-bottom) + 52px))', zIndex: 60, display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 'calc(100% - 20px)', pointerEvents: 'auto' }}
        >
          {Array.from(predictive.selectedNodesWithGhosts.entries()).map(([nodeId, ghosts]) => (
            <button key={nodeId} type="button" style={{ minHeight: 36, padding: '6px 10px', touchAction: 'manipulation' }} onClick={() => { predictive.solidifyAllForNode(nodeId); onPredictiveSolidifyAllForNode?.(nodeId, ghosts as any[]); predictive.close(); }}>
              Solidify all for {nodeId} ({ghosts.length})
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

FrnlEditableNodeGraph.displayName = 'FrnlEditableNodeGraph';
