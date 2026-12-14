import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { FrnlEditableNodeGraph, GraphToolbar, resetNodeGraphPolicyWarnings } from '@floks/canvas-ui';
import { checkFloksButtonContractSource, checkFloksNodeGraphControlsSource } from '../scripts/verify-floks-graph-contracts.mjs';

describe('FrnlEditableNodeGraph mandatory uncontrolled viewport panning', () => {
  it('pans on middle-mouse drag even when viewport and onViewportChange are omitted', () => {
    const { container } = render(
      <FrnlEditableNodeGraph
        nodes={[
          {
            id: 'node-1',
            type: 'oscillator',
            label: 'Osc',
            position: { x: 100, y: 100 },
            inputs: [],
            outputs: [],
          } as any,
        ]}
        edges={[]}
        selectedNodeIds={new Set()}
      />
    );

    const canvas = container.querySelector('[data-frnl-component="frnlEditableNodeGraph"] > div') as HTMLElement;
    expect(canvas).toBeTruthy();

    fireEvent.mouseDown(canvas, { button: 1, clientX: 200, clientY: 200 });
    const moveEvent = new MouseEvent('mousemove', { bubbles: true, clientX: 245, clientY: 170 });
    Object.defineProperty(moveEvent, 'movementX', { value: 45 });
    Object.defineProperty(moveEvent, 'movementY', { value: -30 });
    canvas.dispatchEvent(moveEvent);
    fireEvent.mouseUp(canvas, { button: 1 });

    const transformEl = Array.from(canvas.querySelectorAll('div')).find((el) =>
      el.style.transform.includes('translate(')
    );
    expect(transformEl?.style.transform).toContain('translate(45px, -30px)');
  });
});

describe('floks-check icon-only button contract', () => {
  it('allows icon-only BaseButton with label prop', () => {
    const res = checkFloksButtonContractSource(
      '<BaseButton size="sm" label="Add" icon={<Plus size={14} />} onClick={fn} />',
      'src/App.tsx'
    );
    expect(res.violations).toEqual([]);
    expect(res.warnings).toEqual([]);
  });

  it('rejects raw <button> and inline text on BaseButton without allowTextLabel', () => {
    const raw = checkFloksButtonContractSource('<button type="button">Save</button>', 'src/App.tsx');
    expect(raw.violations[0]?.ruleId).toBe('floks/raw-html-button');

    const inlineText = checkFloksButtonContractSource(
      '<BaseButton size="sm" label="Add" onClick={fn}>Add</BaseButton>',
      'src/App.tsx'
    );
    expect(inlineText.violations[0]?.ruleId).toBe('floks/button-inline-text-forbidden');
  });

  it('emits a non-blocking warning when allowTextLabel is enabled', () => {
    const res = checkFloksButtonContractSource(
      '<BaseButton size="sm" label="Add" allowTextLabel onClick={fn}>Add</BaseButton>',
      'src/App.tsx'
    );
    expect(res.violations).toEqual([]);
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0]?.ruleId).toBe('floks/button-text-label-override');
  });
});

describe('FrnlEditableNodeGraph interactive node details panel & floating toolbar prohibition', () => {
  it('opens an interactive details panel with editable label, delete button, and full renderNodeDetails helpers', () => {
    const onNodesChange = vi.fn();
    const onEdgesChange = vi.fn();
    const initialNodes = [
      {
        id: 'sel-1',
        type: 'selector',
        label: 'Selector',
        position: { x: 100, y: 100 },
        inputs: [],
        outputs: [{ id: 'out-0', label: 'Out 1', type: 'output', dataType: 'EXECUTION_FLOW' }],
        data: { selection: 0 },
      } as any,
    ];

    const { getByLabelText, getByTestId } = render(
      <FrnlEditableNodeGraph
        nodes={initialNodes}
        edges={[]}
        selectedNodeIds={new Set(['sel-1'])}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        renderNodeDetails={(node, helpers) => (
          <button
            type="button"
            data-testid="bump-selection"
            onClick={() => helpers.updateNodeData({ selection: Number(node.data?.selection ?? 0) + 1 })}
          >
            Bump
          </button>
        )}
      />
    );

    const labelInput = getByLabelText('Node label') as HTMLInputElement;
    expect(labelInput.value).toBe('Selector');
    fireEvent.change(labelInput, { target: { value: 'Main Selector' } });
    expect(onNodesChange).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'sel-1', label: 'Main Selector' }),
    ]);

    fireEvent.click(getByTestId('bump-selection'));
    expect(onNodesChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: 'sel-1', data: { selection: 1 } }),
    ]);

    fireEvent.click(getByLabelText('Delete node'));
    expect(onNodesChange).toHaveBeenLastCalledWith([]);
    expect(onEdgesChange).toHaveBeenLastCalledWith([]);
  });

  it('suppresses legacy floating GraphToolbar by default and warns via Floks/NodeGraphPolicy', () => {
    resetNodeGraphPolicyWarnings();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = render(
      <GraphToolbar
        settings={{ tracingEnabled: true, autoSolidify: false, attractionEnabled: true } as any}
        onUpdateSettings={() => {}}
        onRefreshTraces={() => {}}
        onLockAllConnections={() => {}}
      />
    );
    expect(container.firstChild).toBeNull();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('floks/node-graph-floating-toolbar-forbidden'));
    warnSpy.mockRestore();
  });

  it('flags floating toolbars and external node controls in floks-check', () => {
    const toolbar = checkFloksNodeGraphControlsSource('<GraphToolbar settings={s} />', 'src/Graph.tsx');
    expect(toolbar.violations[0]?.ruleId).toBe('floks/node-graph-floating-toolbar-forbidden');

    const overlay = checkFloksNodeGraphControlsSource(
      `<section><div style={{ position: 'absolute', top: 12, left: 12 }}><MidiInputControls /></div><FrnlEditableNodeGraph nodes={n} edges={e} /></section>`,
      'src/Graph.tsx'
    );
    expect(overlay.violations.some((v: any) => v.ruleId === 'floks/node-graph-floating-toolbar-forbidden')).toBe(true);
    expect(overlay.warnings.some((w: any) => w.ruleId === 'floks/node-graph-external-controls-warning')).toBe(true);

    const clean = checkFloksNodeGraphControlsSource(
      `<section><FrnlEditableNodeGraph nodes={n} edges={e} renderNodeDetails={(n, h) => <Panel node={n} helpers={h} />} /></section>`,
      'src/CleanGraph.tsx'
    );
    expect(clean.violations).toEqual([]);
    expect(clean.warnings).toEqual([]);
  });
});
