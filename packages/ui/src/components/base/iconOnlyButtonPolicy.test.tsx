// @vitest-environment happy-dom
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Play } from 'lucide-react';
import { BaseButton } from './BaseButton.js';
import { frnlButton } from '../../frnl/frnlButton.js';
import { BottomStrip, BottomStripProvider } from '../bottom-strip/index.js';
import { TopToolbar } from '../layout/TopToolbar.js';

function renderWithBottomStrip(ui: React.ReactElement) {
  return render(
    <BottomStripProvider>
      {ui}
      <BottomStrip />
    </BottomStripProvider>,
  );
}

describe('Floks icon-only button constraint', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders BaseButton icon-only by default without warning and routes label to bottom bar center', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = renderWithBottomStrip(
      <BaseButton icon={<Play size={14} />} label="Play transport" description="Start playback" />,
    );

    const btn = screen.getByRole('button', { name: 'Play transport' });
    expect(btn.textContent?.trim()).toBe('');
    expect(btn.getAttribute('data-skipo-icon-only')).toBe('true');
    expect(btn.getAttribute('data-skipo-text-label-override')).toBeNull();
    expect(warn).not.toHaveBeenCalled();

    fireEvent.mouseEnter(btn);
    const center = container.querySelector('.skipo-inspection-text');
    expect(center?.textContent).toBe('Play transport');

    fireEvent.mouseLeave(btn);
    expect(center?.textContent).toBe('');
  });

  it('suppresses inline text children on BaseButton by default, warns, renders fallback icon, and routes text to bottom bar', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = renderWithBottomStrip(
      <BaseButton>Save changes</BaseButton>,
    );

    const btn = screen.getByRole('button', { name: 'Save changes' });
    expect(btn.textContent?.trim()).toBe('');
    expect(btn.querySelector('[data-skipo-fallback-icon="true"]')).not.toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('Icon-only button constraint enforced');

    fireEvent.mouseEnter(btn);
    const center = container.querySelector('.skipo-inspection-text');
    expect(center?.textContent).toBe('Save changes');
  });

  it('allows inline text override on BaseButton with allowTextLabel={true} and emits a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderWithBottomStrip(
      <BaseButton allowTextLabel icon={<Play size={14} />}>Reconnect</BaseButton>,
    );

    const btn = screen.getByRole('button', { name: 'Reconnect' });
    expect(btn.textContent).toContain('Reconnect');
    expect(btn.getAttribute('data-skipo-text-label-override')).toBe('true');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('Text-label override active');
  });

  it('enforces icon-only default on frnlButton and warns on allowTextLabel override', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { rerender, container } = renderWithBottomStrip(
      React.createElement(frnlButton, { icon: <Play size={14} />, label: 'Trigger' }),
    );

    const iconOnlyBtn = screen.getByRole('button', { name: 'Trigger' });
    expect(iconOnlyBtn.textContent?.trim()).toBe('');
    expect(iconOnlyBtn.getAttribute('data-skipo-icon-only')).toBe('true');
    expect(warn).not.toHaveBeenCalled();

    fireEvent.mouseEnter(iconOnlyBtn);
    expect(container.querySelector('.skipo-inspection-text')?.textContent).toBe('Trigger');

    rerender(
      <BottomStripProvider>
        {React.createElement(frnlButton, { icon: <Play size={14} />, label: 'Trigger', allowTextLabel: true })}
        <BottomStrip />
      </BottomStripProvider>,
    );

    const overrideBtn = screen.getByRole('button', { name: 'Trigger' });
    expect(overrideBtn.textContent).toContain('Trigger');
    expect(overrideBtn.getAttribute('data-skipo-text-label-override')).toBe('true');
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('defaults TopToolbar tabs to icon-only with bottom-bar hover labels', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = renderWithBottomStrip(
      <TopToolbar
        activeTabId="a"
        tabs={[{ id: 'a', label: 'Performances', icon: <Play size={14} /> }]}
      />,
    );

    const tab = screen.getByRole('tab', { name: 'Performances' });
    expect(tab.textContent?.trim()).toBe('');
    expect(warn).not.toHaveBeenCalled();

    fireEvent.mouseEnter(tab);
    expect(container.querySelector('.skipo-inspection-text')?.textContent).toBe('SWITCH VIEW: PERFORMANCES');
  });
});
