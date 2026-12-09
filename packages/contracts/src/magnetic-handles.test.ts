import { describe, it, expect } from 'vitest';
import { GraphNodeParent, MagneticGraphManager } from './graph.js';
import {
  GraphNodeParent as StateGraphNodeParent,
  MagneticGraphManager as StateMagneticGraphManager,
  SpaceNode,
} from './state-graph.js';

describe('Handle-to-handle ghost wiring and movable socket offsets', () => {
  it('computes traces using handle-to-handle distance instead of node-to-node distance (graph.ts)', () => {
    const manager = new MagneticGraphManager(100);
    // Nodes are 400px apart (beyond 100px cutoff), but movable handles bring out_1 and in_1 within 60px
    const nodeA = {
      id: 'node-a',
      type: 'effect',
      position: { x: 0, y: 0 },
      width: 150,
      height: 100,
      socketOffsets: {
        out_1: { x: 80, y: 0 }, // baseX = 75 + 14 = 89 -> 169
        out_2: { x: 0, y: 200 }, // moved far away vertically
      },
      outputs: [
        { id: 'out_1', label: 'Out 1', type: 'output', dataType: 'AUDIO' },
        { id: 'out_2', label: 'Out 2', type: 'output', dataType: 'AUDIO' },
      ],
    };
    const nodeB = {
      id: 'node-b',
      type: 'effect',
      position: { x: 400, y: 0 },
      width: 150,
      height: 100,
      socketOffsets: {
        in_1: { x: -100, y: 0 }, // baseX = -89 -> -189 => world x = 211 (dist to 169 = 42px)
      },
      inputs: [
        { id: 'in_1', label: 'In 1', type: 'input', dataType: 'AUDIO' },
      ],
    };

    const traces = manager.computeTraces([nodeA as any, nodeB as any]);
    expect(traces).toHaveLength(1);
    expect(traces[0].sourceHandleId).toBe('out_1');
    expect(traces[0].targetHandleId).toBe('in_1');
    expect(traces[0].spatialScore).toBeLessThan(100);

    // Now move out_1 away via socketOffsets so it leaves the 100px threshold without moving nodeA
    nodeA.socketOffsets.out_1 = { x: 0, y: 300 };
    const clearedTraces = manager.computeTraces([nodeA as any, nodeB as any]);
    expect(clearedTraces).toHaveLength(0);
  });

  it('respects socket.offset and enforces non-penetration in GraphNodeParent', () => {
    const node = {
      id: 'n1',
      type: 'effect',
      position: { x: 0, y: 0 },
      width: 150,
      height: 100,
      outputs: [{ id: 'out_1', label: 'Out', type: 'output', offset: { x: 45, y: 12 } }],
    };
    const off = GraphNodeParent.calculateConstrainedSocketOffset(node, 'out_1', true, 0, 1, 14);
    expect(off.x).toBe(75 + 14 + 45);
    expect(off.y).toBe(12);

    // Pushing inside node body is clamped outside
    const insideNode = {
      id: 'n2',
      type: 'effect',
      position: { x: 0, y: 0 },
      width: 150,
      height: 100,
      socketOffsets: { out_1: { x: -80, y: 0 } },
      outputs: [{ id: 'out_1', label: 'Out', type: 'output' }],
    };
    const clamped = GraphNodeParent.calculateConstrainedSocketOffset(insideNode, 'out_1', true, 0, 1, 14);
    expect(clamped.x).toBeGreaterThan(75);
  });

  it('resolves auto-solidification per handle pair on the same node pair', () => {
    const manager = new MagneticGraphManager(100);
    const traces = [
      { id: 't1', sourceNodeId: 'a', targetNodeId: 'b', sourceHandleId: 'out_1', targetHandleId: 'in_1', wireType: 'AUDIO', spatialScore: 20 },
      { id: 't2', sourceNodeId: 'a', targetNodeId: 'b', sourceHandleId: 'out_2', targetHandleId: 'in_2', wireType: 'AUDIO', spatialScore: 25 },
    ];
    const connections = [
      { fromNodeId: 'a', toNodeId: 'b', fromSocketId: 'out_1', toSocketId: 'in_1' },
    ];
    const remaining = manager.resolveAutoSolidification([], traces, connections);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].sourceHandleId).toBe('out_2');
  });

  it('computes traces using handle-to-handle distance in state-graph.ts', () => {
    const manager = new StateMagneticGraphManager(100);
    const a = new SpaceNode({
      id: 'sa',
      type: 'effect',
      position: [0, 0, 0],
      width: 180,
      height: 120,
      socketOffsets: { out_1: { x: 100, y: 0 } },
      outputs: [{ id: 'out_1', label: 'Out 1', type: 'output', dataType: 'AUDIO' }],
    });
    const b = new SpaceNode({
      id: 'sb',
      type: 'effect',
      position: [12, 0, 0], // 480px away
      width: 180,
      height: 120,
      socketOffsets: { in_1: { x: -120, y: 0 } }, // 480 - 90 - 14 - 120 = 256; a = 90 + 14 + 100 = 204 => dist = 52px
      inputs: [{ id: 'in_1', label: 'In 1', type: 'input', dataType: 'AUDIO' }],
    });
    expect(StateGraphNodeParent.calculateConstrainedSocketOffset(a, 'out_1', true, 0, 1, 14).x).toBe(204);
    const traces = manager.computeTraces([a, b]);
    expect(traces).toHaveLength(1);
    expect(traces[0].spatialScore).toBeCloseTo(52, 5);
  });
});
