'use client';
import type { GraphEdge, NodeGraphConfig } from '@floks/contracts';

interface WireRendererProps {
  edges: GraphEdge[];
  nodesData: Record<string, { x: number; y: number; width: number; height: number; rawWidth?: number; rawHeight?: number; zoom?: number; inputs: any[]; outputs: any[] }>;
  config?: NodeGraphConfig;
  onDeleteEdge?: (edgeId: string) => void;
  connecting?: {
    startX: number;
    startY: number;
    endX: number;
    endY: number;
    color?: string;
  } | null;
}

export function WireRenderer({ edges, nodesData, config: _config, onDeleteEdge, connecting }: WireRendererProps) {
  const getSocketPosition = (nodeId: string, socketId: string, type: 'input' | 'output') => {
    const node = nodesData[nodeId];
    if (!node) return { x: 0, y: 0 };

    const zoom = node.zoom ?? 1;
    const rawWidth = node.rawWidth ?? (node.width ? node.width / zoom : 130);
    const rawHeight = node.rawHeight ?? (node.height ? node.height / zoom : 130);
    const sockets = type === 'input' ? node.inputs : node.outputs;
    const socket = sockets?.find(s => s.id === socketId);
    const foundIndex = sockets && socket ? sockets.indexOf(socket) : 0;
    const socketIndex = Math.max(0, foundIndex);
    const total = sockets?.length ?? 1;

    // Exact match with NodeCard socket layout:
    // total === 1 ? height * 0.45 : (height * 0.25) + idx * 24
    const topOffset = total === 1 ? rawHeight * 0.45 : (rawHeight * 0.25) + socketIndex * 24;

    let x = type === 'input' ? node.x : node.x + rawWidth * zoom;
    let y = node.y + topOffset * zoom;

    if (socket?.offset) {
      x += socket.offset.x * zoom;
      y += socket.offset.y * zoom;
    }

    return { x, y };
  };

  const renderBezier = (startX: number, startY: number, endX: number, endY: number) => {
    const delta = Math.max(Math.abs(endX - startX) * 0.5, 50);
    return `M ${startX},${startY} C ${startX + delta},${startY} ${endX - delta},${endY} ${endX},${endY}`;
  };

  return (
    <svg style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', pointerEvents: 'none', overflow: 'visible' }}>
      {edges.map(edge => {
        const start = getSocketPosition(edge.source, edge.sourceSocket, 'output');
        const end = getSocketPosition(edge.target, edge.targetSocket, 'input');
        
        const path = renderBezier(start.x, start.y, end.x, end.y);
        const midX = (start.x + end.x) / 2;
        const midY = (start.y + end.y) / 2;
        const color = edge.color || '#61afef';

        return (
          <g key={edge.id} style={{ pointerEvents: 'auto' }}>
            {/* Hit area for easier selection/hover if needed */}
            <path
              d={path}
              fill="none"
              stroke="transparent"
              strokeWidth={15}
            />
            {/* Actual visual wire */}
            <path
              d={path}
              fill="none"
              stroke={color}
              strokeWidth={3}
              opacity={0.8}
            />
            {onDeleteEdge && (
              <g
                role="button"
                aria-label={`Delete connection ${edge.id}`}
                transform={`translate(${midX}, ${midY})`}
                onMouseDown={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteEdge(edge.id);
                }}
                style={{ cursor: 'pointer', touchAction: 'manipulation' }}
              >
                {/* Invisible expanded touch hit target */}
                <circle r={16} fill="transparent" />
                <circle r={9} fill="#ef4444" stroke="#0b0e17" strokeWidth={1.5} />
                <text x={0} y={0} fontSize={10} fontWeight={700} fill="white" textAnchor="middle" dominantBaseline="central" style={{ pointerEvents: 'none', userSelect: 'none' }}>✕</text>
              </g>
            )}
          </g>
        );
      })}
      
      {connecting && (
        <path
          d={renderBezier(connecting.startX, connecting.startY, connecting.endX, connecting.endY)}
          fill="none"
          stroke={connecting.color || '#61afef'}
          strokeWidth={3}
          strokeDasharray="5,5"
          opacity={0.8}
        />
      )}
    </svg>
  );
}
