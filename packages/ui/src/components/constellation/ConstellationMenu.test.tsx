import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ConstellationMenu } from './ConstellationMenu.js';

const groups = [{
  id: 'workspace',
  label: 'Workspace',
  description: 'Workspaces and projects',
  stars: [
    { id: 'hydra', label: 'Hydra', description: 'Storage and backups' },
    { id: 'terra', label: 'Terra', disabled: true },
  ],
}];

describe('ConstellationMenu', () => {
  it('renders grouped destinations and selects a star with its constellation', () => {
    const onSelect = vi.fn();
    render(<ConstellationMenu title="Explore" constellations={groups} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hydra: Storage and backups' }));
    expect(onSelect).toHaveBeenCalledWith(groups[0].stars[0], groups[0]);
  });

  it('keeps single-click selection separate from the double-click detail action', () => {
    const onSelect = vi.fn();
    const onSelectEvent = vi.fn();
    const onDoubleClick = vi.fn();
    render(<ConstellationMenu constellations={groups} onSelect={onSelect} onSelectEvent={onSelectEvent} onDoubleClick={onDoubleClick} />);
    const star = screen.getByRole('button', { name: 'Hydra: Storage and backups' });
    fireEvent.click(star);
    fireEvent.doubleClick(star);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(groups[0].stars[0], groups[0]);
    expect(onSelectEvent).toHaveBeenCalledWith(groups[0].stars[0], groups[0], expect.anything());
    expect(onDoubleClick).toHaveBeenCalledWith(groups[0].stars[0], groups[0], expect.anything());
  });

  it('exposes selection state and prevents disabled destinations from activating', () => {
    const onSelect = vi.fn();
    render(<ConstellationMenu constellations={groups} selectedStarId="hydra" onSelect={onSelect} />);
    expect(screen.getByRole('button', { name: 'Hydra: Storage and backups' })).toHaveAttribute('aria-pressed', 'true');
    const disabled = screen.getByRole('button', { name: 'Terra' });
    expect(disabled).toBeDisabled();
    fireEvent.click(disabled);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('renders an accessible empty state', () => {
    render(<ConstellationMenu title="Explore" constellations={[]} onSelect={vi.fn()} emptyText="Nothing here yet." />);
    expect(screen.getByRole('status')).toHaveTextContent('Nothing here yet.');
  });

  it('can open a constellation independently of selecting a star', () => {
    const onSelect = vi.fn();
    const onSelectConstellation = vi.fn();
    render(<ConstellationMenu constellations={groups} onSelect={onSelect} onSelectConstellation={onSelectConstellation} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open Workspace' }));
    expect(onSelectConstellation).toHaveBeenCalledWith(groups[0]);
    expect(onSelect).not.toHaveBeenCalled();
  });
});
