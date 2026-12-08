import React, { useId, useMemo } from 'react';
import { Search, Plus } from 'lucide-react';
import { defineFrnlComponent } from '@ultrst-armada/frnlts';
import { useFrnlComponent } from '@ultrst-armada/frnlts/react';
import { useFloksFrnlStore } from '../../frnl/store.js';
import { BaseButton } from '../base/BaseButton.js';

export interface FrnlTileRecord {
  id: string;
  title: string;
  description?: string;
  icon?: React.ReactNode;
  metadata?: React.ReactNode;
}

export interface TilesMenuProps<T extends FrnlTileRecord = FrnlTileRecord> {
  id?: string;
  title: string;
  subtitle?: string;
  tiles: T[];
  searchPlaceholder?: string;
  emptyText?: string;
  loading?: boolean;
  error?: string | null;
  createLabel?: string;
  onSelect: (tile: T) => void;
  onCreate?: () => void;
  renderTile?: (tile: T, selected: boolean) => React.ReactNode;
  tileClassName?: string;
  gridClassName?: string;
  draggable?: boolean;
  onReorder?: (tiles: T[]) => void;
}

export const tilesMenuDefinition = defineFrnlComponent({
  name: 'tilesMenu',
  states: {
    idle: { name: 'idle', events: { search: { functionId: 'tilesMenu.idle.search' }, select: { functionId: 'tilesMenu.idle.select' }, create: { functionId: 'tilesMenu.idle.create' } }, visualParameters: {}, phases: { sustainPhase: { visualDefinition: { parameters: {} } } } },
    loading: { name: 'loading', events: {}, visualParameters: { opacity: 0.7 }, phases: { sustainPhase: { visualDefinition: { parameters: {} } } } },
    error: { name: 'error', events: { dismiss: { functionId: 'tilesMenu.error.dismiss' } }, visualParameters: {}, phases: { sustainPhase: { visualDefinition: { parameters: {} } } } },
  },
});

export function TilesMenu<T extends FrnlTileRecord>({
  id,
  title,
  subtitle,
  tiles,
  searchPlaceholder = 'Search...',
  emptyText = 'No tiles found.',
  loading = false,
  error = null,
  createLabel = 'NEW',
  onSelect,
  onCreate,
  renderTile,
  tileClassName,
  gridClassName,
  draggable = false,
  onReorder,
}: TilesMenuProps<T>) {
  const store = useFloksFrnlStore();
  const generated = useId().replace(/[:/]/g, '');
  const componentId = id ?? `tilesMenu.${generated}`;
  const [query, setQuery] = React.useState('');
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [draggedId, setDraggedId] = React.useState<string | null>(null);
  const [dragOverId, setDragOverId] = React.useState<string | null>(null);
  const canDrag = draggable && Boolean(onReorder) && !query.trim();
  const handleDropOnTile = (targetId: string) => {
    if (!canDrag || !draggedId || draggedId === targetId || !onReorder) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const sourceIndex = tiles.findIndex((item) => item.id === draggedId);
    const targetIndex = tiles.findIndex((item) => item.id === targetId);
    if (sourceIndex >= 0 && targetIndex >= 0 && sourceIndex !== targetIndex) {
      const next = [...tiles];
      const [moved] = next.splice(sourceIndex, 1);
      if (moved) {
        next.splice(targetIndex, 0, moved);
        onReorder(next);
      }
    }
    setDraggedId(null);
    setDragOverId(null);
  };
  const state = error ? 'error' : loading ? 'loading' : 'idle';
  const filtered = useMemo(() => {
    if (loading) return [];
    const search = query.trim().toLowerCase();
    return tiles.filter((tile) => !search ||
      tile.title.toLowerCase().includes(search) ||
      (tile.description ?? '').toLowerCase().includes(search));
  }, [loading, query, tiles]);
  const properties = useMemo(() => ({
    role: 'region',
    label: title,
    title,
    tileCount: tiles.length,
    query,
    selectedId,
    visibleTiles: filtered.map(({ id, title }) => ({ id, title })),
  }), [filtered, query, selectedId, tiles.length, title]);
  const handlers = useMemo(() => ({
    'tilesMenu.idle.search': (value: unknown) => setQuery(String(value ?? '')),
    'tilesMenu.idle.select': (value: unknown) => {
      const id = typeof value === 'string' ? value : (value as { id?: string } | null)?.id;
      const tile = filtered.find((entry) => entry.id === id);
      if (!tile) throw new Error('The requested tile is not visible in this menu.');
      setSelectedId(tile.id);
      onSelect(tile);
    },
    'tilesMenu.idle.create': () => onCreate?.(),
    'tilesMenu.error.dismiss': () => {},
  }), [filtered, onCreate, onSelect]);
  const frnl = useFrnlComponent({
    id: componentId,
    definition: tilesMenuDefinition,
    store,
    state,
    properties,
    handlers,
  });

  return (
    <section id={componentId} data-frnl-component="tilesMenu" data-frnl-state={frnl.state} aria-label={title} className="w-full font-mono text-[var(--skipo-text)]">
      <header className="flex flex-wrap items-center gap-3 mb-4">
        <div className="flex-1 min-w-[220px]">
          <h2 className="text-sm font-black uppercase tracking-wider">{title}</h2>
          {subtitle && <p className="text-[10px] text-[var(--skipo-text-muted)] mt-1">{subtitle}</p>}
        </div>
        <div className="flex gap-2">
          <label className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--skipo-text-muted)]" />
            <input value={query} onChange={(e) => { setQuery(e.target.value); frnl.events.search(e.target.value); }} placeholder={searchPlaceholder} className="h-8 w-48 bg-[var(--skipo-bg)] border border-[var(--skipo-border-color)] pl-8 pr-2 text-xs outline-none" />
          </label>
          {onCreate && (
            <BaseButton
              type="button"
              variant="accent"
              size="md"
              onClick={() => frnl.events.create(undefined)}
              label={createLabel}
              icon={<Plus size={19} strokeWidth={2.6} />}
              className="h-9 w-9 p-0 flex items-center justify-center"
            />
          )}
        </div>
      </header>
      {error && <div className="mb-3 border border-red-500/70 bg-red-500/10 p-3 text-xs text-red-300">{error}</div>}
      {loading ? <div className="border border-dashed border-[var(--skipo-border-color)] p-8 text-center text-xs text-[var(--skipo-text-muted)]">LOADING...</div> :
        filtered.length === 0 ? <div className="border border-dashed border-[var(--skipo-border-color)] p-8 text-center text-xs text-[var(--skipo-text-muted)]">{emptyText}</div> :
        <div className={gridClassName ?? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'}>
          {filtered.map((tile) => {
            const selected = selectedId === tile.id;
            const isDragged = draggedId === tile.id;
            const isDragOver = dragOverId === tile.id && draggedId !== tile.id;
            return (
              <div
                key={tile.id}
                role="button"
                tabIndex={0}
                draggable={canDrag}
                data-draggable-tile={canDrag ? 'true' : undefined}
                onDragStart={(e) => {
                  if (!canDrag) return;
                  setDraggedId(tile.id);
                  e.dataTransfer.effectAllowed = 'move';
                  try { e.dataTransfer.setData('text/plain', tile.id); } catch {}
                }}
                onDragOver={(e) => {
                  if (!canDrag || !draggedId || draggedId === tile.id) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverId !== tile.id) setDragOverId(tile.id);
                }}
                onDragLeave={() => {
                  if (dragOverId === tile.id) setDragOverId(null);
                }}
                onDrop={(e) => {
                  if (!canDrag) return;
                  e.preventDefault();
                  handleDropOnTile(tile.id);
                }}
                onDragEnd={() => {
                  setDraggedId(null);
                  setDragOverId(null);
                }}
                onClick={() => frnl.events.select(tile.id)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    frnl.events.select(tile.id);
                  }
                }}
                className={`${tileClassName ?? 'p-4'} text-left border-2 bg-[var(--skipo-surface)] transition-colors cursor-pointer min-w-0 ${isDragged ? 'opacity-60' : ''} ${isDragOver ? 'border-[var(--skipo-accent)] ring-1 ring-[var(--skipo-accent)]' : selected ? 'border-[var(--skipo-accent)]' : 'border-[var(--skipo-border-color)] hover:border-[var(--skipo-accent)]'}`}
              >
                {renderTile ? renderTile(tile, selected) : <><div className="flex items-center gap-2 text-xs font-black uppercase">{tile.icon}{tile.title}</div><p className="mt-2 text-[11px] text-[var(--skipo-text-muted)]">{tile.description}</p>{tile.metadata && <div className="mt-2 text-[10px]">{tile.metadata}</div>}</>}
              </div>
            );
          })}
        </div>}
    </section>
  );
}
