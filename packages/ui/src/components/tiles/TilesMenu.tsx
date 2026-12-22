import React, { useId, useMemo } from 'react';
import { Search, Plus } from 'lucide-react';
import { defineFrnlComponent } from '@ultrst-armada/frnlts';
import { useFrnlComponent } from '@ultrst-armada/frnlts/react';
import { useFloksFrnlStore } from '../../frnl/store.js';
import { BaseButton } from '../base/BaseButton.js';
import { BaseCard } from '../base/BaseCard.js';
import { BaseInput } from '../base/BaseInput.js';
import '../../styles/tiles-menu.css';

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
  tileClassName = '',
  gridClassName = '',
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
      const selected = typeof value === 'string' ? value : (value as { id?: string } | null)?.id;
      const tile = filtered.find((entry) => entry.id === selected);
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
    <section
      id={componentId}
      data-frnl-component="tilesMenu"
      data-frnl-state={frnl.state}
      data-skipo-theme-element="tilesMenu"
      aria-label={title}
      className="floks-tiles-menu"
    >
      <header className="floks-tiles-menu__header">
        <div className="floks-tiles-menu__heading">
          <h2 className="floks-tiles-menu__title">{title}</h2>
          {subtitle && <p className="floks-tiles-menu__subtitle">{subtitle}</p>}
        </div>
        <div className="floks-tiles-menu__actions">
          <label className="floks-tiles-menu__search">
            <Search size={13} className="floks-tiles-menu__search-icon" aria-hidden="true" />
            <BaseInput
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                frnl.events.search(event.target.value);
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              inputClassName="floks-tiles-menu__search-input"
            />
          </label>
          {onCreate && (
            <BaseButton
              type="button"
              variant="accent"
              size="md"
              onClick={() => frnl.events.create(undefined)}
              label={createLabel}
              icon={<Plus size={19} strokeWidth={2.6} />}
              className="floks-tiles-menu__create"
            />
          )}
        </div>
      </header>

      {error && <div className="floks-tiles-menu__error" role="alert">{error}</div>}
      {loading ? (
        <div className="floks-tiles-menu__state" role="status">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="floks-tiles-menu__state" role="status">{emptyText}</div>
      ) : (
        <div className={`floks-tiles-menu__grid ${gridClassName}`.trim()}>
          {filtered.map((tile) => {
            const selected = selectedId === tile.id;
            const isDragged = draggedId === tile.id;
            const isDragOver = dragOverId === tile.id && draggedId !== tile.id;
            return (
              <BaseCard
                key={tile.id}
                role="button"
                tabIndex={0}
                variant="surface"
                depth="sm"
                interactive
                draggable={canDrag}
                data-draggable-tile={canDrag ? 'true' : undefined}
                data-skipo-theme-element="tile"
                aria-pressed={selected}
                onDragStart={(event) => {
                  if (!canDrag) return;
                  setDraggedId(tile.id);
                  event.dataTransfer.effectAllowed = 'move';
                  try { event.dataTransfer.setData('text/plain', tile.id); } catch {}
                }}
                onDragOver={(event) => {
                  if (!canDrag || !draggedId || draggedId === tile.id) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  if (dragOverId !== tile.id) setDragOverId(tile.id);
                }}
                onDragLeave={() => {
                  if (dragOverId === tile.id) setDragOverId(null);
                }}
                onDrop={(event) => {
                  if (!canDrag) return;
                  event.preventDefault();
                  handleDropOnTile(tile.id);
                }}
                onDragEnd={() => {
                  setDraggedId(null);
                  setDragOverId(null);
                }}
                onClick={() => frnl.events.select(tile.id)}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    frnl.events.select(tile.id);
                  }
                }}
                className={`floks-tiles-menu__tile ${selected ? 'is-selected' : ''} ${isDragged ? 'is-dragged' : ''} ${isDragOver ? 'is-drag-over' : ''} ${tileClassName}`.trim()}
              >
                {renderTile ? renderTile(tile, selected) : (
                  <>
                    <div className="floks-tiles-menu__tile-heading">{tile.icon}{tile.title}</div>
                    {tile.description && <p className="floks-tiles-menu__tile-description">{tile.description}</p>}
                    {tile.metadata && <div className="floks-tiles-menu__tile-metadata">{tile.metadata}</div>}
                  </>
                )}
              </BaseCard>
            );
          })}
        </div>
      )}
    </section>
  );
}
