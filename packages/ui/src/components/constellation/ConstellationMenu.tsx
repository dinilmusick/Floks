'use client';

import React from 'react';
import '../../styles/constellation-menu.css';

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
  onSelectConstellation?: (constellation: ConstellationGroup) => void;
  emptyText?: string;
  className?: string;
  constellationClassName?: string;
  starClassName?: string;
  renderStar?: (star: ConstellationStar, selected: boolean) => React.ReactNode;
}

/**
 * A semantic, theme-token-driven grouped navigation surface.
 * Layout and decorative treatment are intentionally left to CSS/theme packs.
 */
export function ConstellationMenu({
  id,
  title,
  description,
  constellations,
  selectedStarId = null,
  onSelect,
  onSelectConstellation,
  emptyText = 'No destinations available.',
  className = '',
  constellationClassName = '',
  starClassName = '',
  renderStar,
}: ConstellationMenuProps) {
  const generatedId = React.useId().replace(/[:]/g, '');
  const headingId = id ? `${id}-title` : `constellation-menu-${generatedId}-title`;

  if (constellations.length === 0) {
    return (
      <section className={`floks-constellation-menu ${className}`.trim()} aria-labelledby={title ? headingId : undefined}>
        {title && <h2 id={headingId} className="floks-constellation-menu__title">{title}</h2>}
        {description && <p className="floks-constellation-menu__description">{description}</p>}
        <p className="floks-constellation-menu__empty" role="status">{emptyText}</p>
      </section>
    );
  }

  return (
    <nav
      id={id}
      className={`floks-constellation-menu ${className}`.trim()}
      aria-label={title || 'Constellation menu'}
    >
      {(title || description) && (
        <header className="floks-constellation-menu__header">
          {title && <h2 id={headingId} className="floks-constellation-menu__title">{title}</h2>}
          {description && <p className="floks-constellation-menu__description">{description}</p>}
        </header>
      )}
      <div className="floks-constellation-menu__groups">
        {constellations.map((constellation) => (
          <section
            key={constellation.id}
            className={`floks-constellation-menu__group ${constellationClassName}`.trim()}
            aria-labelledby={`${headingId}-${constellation.id}`}
          >
            <header className="floks-constellation-menu__group-header">
              <div>
                <h3 id={`${headingId}-${constellation.id}`} className="floks-constellation-menu__group-title">
                  {constellation.label}
                </h3>
                {constellation.description && (
                  <p className="floks-constellation-menu__group-description">{constellation.description}</p>
                )}
              </div>
              {onSelectConstellation && (
                <button
                  type="button"
                  className="floks-constellation-menu__group-action"
                  onClick={() => onSelectConstellation(constellation)}
                  aria-label={`Open ${constellation.label}`}
                >
                  Open group
                </button>
              )}
            </header>
            <div className="floks-constellation-menu__stars" role="list">
              {constellation.stars.map((star) => {
                const selected = star.id === selectedStarId;
                return (
                  <button
                    key={star.id}
                    type="button"
                    role="listitem"
                    className={`floks-constellation-menu__star ${selected ? 'is-selected' : ''} ${starClassName}`.trim()}
                    disabled={star.disabled}
                    aria-pressed={selected}
                    aria-label={star.description ? `${star.label}: ${star.description}` : star.label}
                    onClick={() => onSelect(star, constellation)}
                  >
                    {renderStar ? renderStar(star, selected) : (
                      <>
                        {star.icon && <span className="floks-constellation-menu__star-icon" aria-hidden="true">{star.icon}</span>}
                        <span className="floks-constellation-menu__star-label">{star.label}</span>
                        {star.description && <span className="floks-constellation-menu__star-description">{star.description}</span>}
                        {star.metadata && <span className="floks-constellation-menu__star-metadata">{star.metadata}</span>}
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </nav>
  );
}
