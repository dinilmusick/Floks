'use client';

import React from 'react';
import '../../styles/constellation-menu.css';
import { BaseButton } from '../base/BaseButton.js';

export interface ConstellationStar {
  id: string;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  metadata?: React.ReactNode;
}

export interface ConstellationGroup {
  id: string;
  label: string;
  description?: string;
  stars: ConstellationStar[];
}

export interface ConstellationMenuProps {
  id?: string;
  title?: string;
  description?: string;
  constellations: ConstellationGroup[];
  selectedStarId?: string | null;
  onSelect: (star: ConstellationStar, constellation: ConstellationGroup) => void;
  onSelectEvent?: (star: ConstellationStar, constellation: ConstellationGroup, event: React.MouseEvent<HTMLButtonElement>) => void;
  onDoubleClick?: (star: ConstellationStar, constellation: ConstellationGroup, event: React.MouseEvent<HTMLButtonElement>) => void;
  onReorder?: (orderedStarIds: string[]) => void;
  onSelectConstellation?: (constellation: ConstellationGroup) => void;
  emptyText?: string;
  className?: string;
  constellationClassName?: string;
  starClassName?: string;
  renderStar?: (star: ConstellationStar, selected: boolean) => React.ReactNode;
}

/**
 * Grouped navigation surface. The data model is deliberately independent of
 * the eventual visual treatment: each constellation contains selectable stars.
 * Theme overrides are scoped through data-skipo-theme-element markers.
 */
export function ConstellationMenu({
  id,
  title,
  description,
  constellations,
  selectedStarId = null,
  onSelect,
  onSelectEvent,
  onDoubleClick,
  onReorder,
  onSelectConstellation,
  emptyText = 'No destinations available.',
  className = '',
  constellationClassName = '',
  starClassName = '',
  renderStar,
}: ConstellationMenuProps) {
  const generatedId = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const componentId = id ?? `floks-constellation-menu-${generatedId}`;
  const headingId = `${componentId}-title`;
  const [draggedStarId, setDraggedStarId] = React.useState<string | null>(null);

  return (
    <nav
      id={componentId}
      className={`floks-constellation-menu ${className}`.trim()}
      aria-label={title || 'Constellation menu'}
      data-skipo-theme-element="constellationMenu"
    >
      {(title || description) && (
        <header className="floks-constellation-menu__header">
          {title && <h2 id={headingId} className="floks-constellation-menu__title">{title}</h2>}
          {description && <p className="floks-constellation-menu__description">{description}</p>}
        </header>
      )}

      {constellations.length === 0 ? (
        <p className="floks-constellation-menu__empty" role="status">{emptyText}</p>
      ) : (
        <div className="floks-constellation-menu__groups">
          {constellations.map((constellation) => {
            const groupHeadingId = `${componentId}-group-${constellation.id}`;
            return (
              <section
                key={constellation.id}
                className={`floks-constellation-menu__group ${constellationClassName}`.trim()}
                aria-labelledby={groupHeadingId}
                data-skipo-theme-element="constellationGroup"
              >
                <header className="floks-constellation-menu__group-header">
                  <div>
                    <h3 id={groupHeadingId} className="floks-constellation-menu__group-title">
                      {constellation.label}
                    </h3>
                    {constellation.description && (
                      <p className="floks-constellation-menu__group-description">{constellation.description}</p>
                    )}
                  </div>
                  {onSelectConstellation && (
                    <BaseButton
                      type="button"
                      variant="ghost"
                      size="sm"
                      contentMode="inline"
                      className="floks-constellation-menu__group-action"
                      onClick={() => onSelectConstellation(constellation)}
                      aria-label={`Open ${constellation.label}`}
                    >
                      Open group
                    </BaseButton>
                  )}
                </header>

                <ul className="floks-constellation-menu__stars" aria-label={`${constellation.label} destinations`}>
                  {constellation.stars.map((star) => {
                    const selected = star.id === selectedStarId;
                    return (
                      <li key={star.id} className="floks-constellation-menu__star-item">
                        <BaseButton
                          type="button"
                          variant="secondary"
                          size="lg"
                          contentMode="inline"
                          className={`floks-constellation-menu__star ${selected ? 'is-selected' : ''} ${starClassName}`.trim()}
                          disabled={star.disabled}
                          aria-pressed={selected}
                          aria-label={star.description ? `${star.label}: ${star.description}` : star.label}
                          draggable={Boolean(onReorder)}
                          onDragStart={onReorder ? (event) => {
                            setDraggedStarId(star.id);
                            event.dataTransfer.effectAllowed = 'move';
                            event.dataTransfer.setData('text/plain', star.id);
                          } : undefined}
                          onDragOver={onReorder ? (event) => event.preventDefault() : undefined}
                          onDrop={onReorder ? (event) => {
                            event.preventDefault();
                            const sourceId = draggedStarId || event.dataTransfer.getData('text/plain');
                            if (!sourceId || sourceId === star.id) return;
                            const orderedIds = constellations.flatMap((group) => group.stars.map((entry) => entry.id));
                            const from = orderedIds.indexOf(sourceId);
                            const to = orderedIds.indexOf(star.id);
                            if (from < 0 || to < 0) return;
                            const next = [...orderedIds];
                            next.splice(to, 0, next.splice(from, 1)[0]);
                            onReorder(next);
                            setDraggedStarId(null);
                          } : undefined}
                          onDragEnd={onReorder ? () => setDraggedStarId(null) : undefined}
                          onClick={(event) => {
                            onSelect(star, constellation);
                            onSelectEvent?.(star, constellation, event);
                          }}
                          onDoubleClick={onDoubleClick ? (event) => onDoubleClick(star, constellation, event) : undefined}
                          data-skipo-theme-element="constellationStar"
                        >
                          {renderStar ? renderStar(star, selected) : (
                            <>
                              {star.icon && <span className="floks-constellation-menu__star-icon" aria-hidden="true">{star.icon}</span>}
                              <span className="floks-constellation-menu__star-label">{star.label}</span>
                              {star.description && <span className="floks-constellation-menu__star-description">{star.description}</span>}
                              {star.metadata && <span className="floks-constellation-menu__star-metadata">{star.metadata}</span>}
                            </>
                          )}
                        </BaseButton>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </nav>
  );
}
