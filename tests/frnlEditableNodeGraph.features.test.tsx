import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { FrnlEditableNodeGraph } from '../packages/canvas-ui/src/frnl-editable-node-graph/FrnlEditableNodeGraph.js';
import type { GraphNode, GraphEdge, NodeDefinition } from '@floks/contracts';

const availableNodeTypes: NodeDefinition[] = [
  {
    type: 'source-node',
    label: 'Source Node',
    inputs: [],
    outputs: [{ id: 'out-1', label: 'Out', dataType: 'STRING' }],
  },
  {
    type: 'transform-node',
    label: 'Transform Node',
    inputs: [{ id: 'in-1', label: 'Text In', dataType: 'STRING' }],
    outputs: [{ id: 'out-1', label: 'Text Out', dataType: 'STRING' }],
  },
  {
    type: 'sink-node',
    label: 'Sink Node',
    inputs: [{ id: 'in-1', label: 'Sink In', dataType: 'STRING' }],
    outputs: [],
  },
];

const sampleNodes: GraphNode[] = [
  {
    id: 'node-a',
    type: 'source-node',
    label: 'Source A',
    position: { x: 100, y: 100 },
    inputs: [],
    outputs: [{ id: 'out-1', label: 'Payload', type: 'output', dataType: 'STRING' }],
    data: { signalValues: { 'out-1': 'hello' } },
  },
  {
    id: 'node-b',
    type: 'sink-node',
    label: 'Sink B',
    position: { x: 260, y: 100 },
    inputs: [{ id: 'in-1', label: 'Target', type: 'input', dataType: 'STRING' }],
    outputs: [],
  },
];

describe('FrnlEditableNodeGraph features', () => {
  it('renders a solidify button in the middle of ghost/magnetic wires and solidifies on click', () => {
    const onSolidify = vi.fn();
    render(
      <FrnlEditableNodeGraph
        nodes={sampleNodes}
        edges={[]}
        magneticEnabled
        onMagneticTraceSolidify={onSolidify}
      />
    );

    const solidifyBtn = screen.getByRole('button', { name: /solidify connection out-1 to in-1/i });
    expect(solidifyBtn).toBeInTheDocument();
    fireEvent.click(solidifyBtn);
    expect(onSolidify).toHaveBeenCalledTimes(1);
    expect(onSolidify.mock.calls[0]![0]).toMatchObject({
      sourceNodeId: 'node-a',
      targetNodeId: 'node-b',
      sourceHandleId: 'out-1',
      targetHandleId: 'in-1',
    });
  });

  it('suggests connectable nodes on Tab and cycles through candidates instead of showing selected node name', () => {
    const onPredictiveSolidify = vi.fn();
    render(
      <FrnlEditableNodeGraph
        nodes={[sampleNodes[0]!]}
        edges={[]}
        selectedNodeIds={new Set(['node-a'])}
        availableNodeTypes={availableNodeTypes}
        onPredictiveSolidify={onPredictiveSolidify}
      />
    );

    fireEvent.keyDown(window, { key: 'Tab' });
    const firstGhost = screen.getByRole('button', { name: 'Transform Node' });
    expect(firstGhost).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Source A' })).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Sink Node' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Sink Node' }));
    expect(onPredictiveSolidify).toHaveBeenCalledTimes(1);
    expect(onPredictiveSolidify.mock.calls[0]![1]).toMatchObject({
      label: 'Sink Node',
      spawnType: 'sink-node',
    });
  });

  it('routes socket labels and live signal readings to BottomStrip inspection attributes instead of permanent pills', () => {
    render(
      <FrnlEditableNodeGraph
        nodes={sampleNodes}
        edges={[]}
        signalTelemetryEnabled
      />
    );

    const handle = screen.getByLabelText('Output: Payload (STRING) [hello]');
    expect(handle).toHaveAttribute('data-skipo-tip', 'Output: Payload (STRING) [hello]');
    expect(handle).toHaveAttribute('data-label', 'Output: Payload (STRING) [hello]');
    expect(handle).toHaveAttribute('data-description', 'Payload — Output socket (STRING) • Live: hello');
    expect(screen.queryByLabelText('Live signal on Payload')).not.toBeInTheDocument();
  });

  it('opens a details panel on single-click, supports pinning, and dismisses on canvas click when unpinned', () => {
    const TestHost = () => {
      const [selected, setSelected] = React.useState<Set<string>>(new Set(['node-a']));
      return (
        <div>
          <button type="button" onClick={() => setSelected(new Set())}>Clear selection</button>
          <FrnlEditableNodeGraph
            nodes={sampleNodes}
            edges={[] as GraphEdge[]}
            selectedNodeIds={selected}
            onSelectionChange={setSelected}
          />
        </div>
      );
    };

    render(<TestHost />);
    expect(screen.getByLabelText('Node details panel')).toBeInTheDocument();
    expect(screen.getByLabelText('Node details panel')).toHaveTextContent('Source A');

    // Pin the panel, then clear selection -> panel stays open
    const pinBtn = screen.getByRole('button', { name: /pin details panel/i });
    fireEvent.click(pinBtn);
    expect(pinBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByText('Clear selection'));
    expect(screen.getByLabelText('Node details panel')).toBeInTheDocument();

    // Unpin -> panel dismisses because selection is empty
    fireEvent.click(screen.getByRole('button', { name: /unpin details panel/i }));
    expect(screen.queryByLabelText('Node details panel')).not.toBeInTheDocument();
  });
});
