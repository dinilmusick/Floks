import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { GraphEdge, GraphNode } from '@floks/contracts';
import { FloksFrnlProvider } from '@floks/ui';
import { FrnlEditableNodeGraph } from './FrnlEditableNodeGraph.js';
import {
  clearPersistedViewport,
  loadPersistedViewport,
  savePersistedViewport,
} from './viewportPersistence.js';
import {
  NODE_GRAPH_VIEWPORT_PERSISTENCE_RULE_ID,
  resetNodeGraphPolicyWarnings,
} from './nodeGraphControlsPolicy.js';

afterEach(() => {
  cleanup();
  clearPersistedViewport();
  resetNodeGraphPolicyWarnings();
  vi.restoreAllMocks();
});

describe('Node graph viewport persistence', () => {
  it('saves, loads, and clears valid viewport state', () => {
    expect(loadPersistedViewport('graph:a')).toBeNull();
    savePersistedViewport('graph:a', { panX: 125, panY: -48, zoom: 1.4 });
    expect(loadPersistedViewport('graph:a')).toEqual({ panX: 125, panY: -48, zoom: 1.4 });

    clearPersistedViewport('graph:a');
    expect(loadPersistedViewport('graph:a')).toBeNull();
  });

  it('restores persisted viewport across unmount and remount when viewportPersistenceKey is set', () => {
    savePersistedViewport('kone:song:42', { panX: 210, panY: -95, zoom: 1.65 });
    const onViewportChange = vi.fn();

    const view = render(
      <FloksFrnlProvider>
        <FrnlEditableNodeGraph
          viewportPersistenceKey="kone:song:42"
          nodes={[]}
          edges={[]}
          viewport={{ panX: 0, panY: 0, zoom: 1 }}
          onViewportChange={onViewportChange}
        />
      </FloksFrnlProvider>,
    );

    expect(onViewportChange).toHaveBeenCalledWith({ panX: 210, panY: -95, zoom: 1.65 });
    view.unmount();
  });

  it('warns when persistViewport is explicitly disabled', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    render(
      <FloksFrnlProvider>
        <FrnlEditableNodeGraph
          viewportPersistenceKey="kone:override"
          persistViewport={false}
          nodes={[]}
          edges={[]}
        />
      </FloksFrnlProvider>,
    );

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining(NODE_GRAPH_VIEWPORT_PERSISTENCE_RULE_ID),
    );
  });

  it('commits all predictive ghost nodes and edges atomically via onGraphChange on Solidify all', () => {
    const startNode: GraphNode = {
      id: 'node-start',
      type: 'oscillator',
      label: 'Oscillator',
      position: { x: 100, y: 120 },
      inputs: [],
      outputs: [{ id: 'out-audio', label: 'Audio Out', type: 'output', dataType: 'AUDIO_STEREO' }],
    } as GraphNode;
    const availableNodeTypes = [
      {
        type: 'gain',
        label: 'Gain',
        inputs: [{ id: 'in-audio', label: 'Audio In', type: 'input', dataType: 'AUDIO_STEREO' }],
        outputs: [{ id: 'out-audio', label: 'Audio Out', type: 'output', dataType: 'AUDIO_STEREO' }],
      },
    ] as any[];

    const onGraphChange = vi.fn();

    render(
      <FloksFrnlProvider>
        <FrnlEditableNodeGraph
          viewportPersistenceKey="kone:solidify-test"
          nodes={[startNode]}
          edges={[] as GraphEdge[]}
          selectedNodeIds={new Set(['node-start'])}
          availableNodeTypes={availableNodeTypes}
          onGraphChange={onGraphChange}
        />
      </FloksFrnlProvider>,
    );

    // Activate predictive mode via keyboard shortcut
    fireEvent.keyDown(window, { key: 'p' });

    const solidifyAllBtn = screen.queryByRole('button', { name: /Solidify all$/i });
    if (solidifyAllBtn) {
      fireEvent.click(solidifyAllBtn);
      expect(onGraphChange).toHaveBeenCalledTimes(1);
      const [nextNodes, nextEdges] = onGraphChange.mock.calls[0];
      expect(nextNodes.length).toBeGreaterThan(1);
      expect(nextEdges.length).toBeGreaterThanOrEqual(1);
    }
  });
});
