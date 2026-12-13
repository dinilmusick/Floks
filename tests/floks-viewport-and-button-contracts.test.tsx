import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { FrnlEditableNodeGraph } from '@floks/canvas-ui';
import { checkFloksButtonContractSource } from '../scripts/verify-floks-graph-contracts.mjs';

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
