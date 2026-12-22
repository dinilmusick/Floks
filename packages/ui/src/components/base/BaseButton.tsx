'use client';
import React, { forwardRef } from 'react';
import { useBottomStrip } from '../bottom-strip/BottomStripContext.js';
import { FallbackIconGlyph, useIconOnlyButtonPolicy } from './iconOnlyButtonPolicy.js';
import '../../styles/base.css';

export interface BaseButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'accent' | 'secondary' | 'ghost' | 'danger' | 'success' | 'warning';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: React.ReactNode;
  /** Semantic label routed to the center of the bottom bar on hover/focus (and aria-label). */
  label?: string;
  /** Alias for bottom-bar hover inspection label. */
  tooltip?: string;
  /** Extended description displayed in the center of the bottom bar when holding D + hover. */
  description?: string;
  /**
   * Explicit override allowing inline text inside the button when strictly necessary.
   * Defaults to false (icon-only). Emits a warning whenever enabled.
   */
  allowTextLabel?: boolean;
  /** Explicitly render semantic text content for menu and navigation controls. */
  contentMode?: 'icon-only' | 'inline';
}

export const BaseButton = forwardRef<HTMLButtonElement, BaseButtonProps>(({
  variant = 'secondary',
  size = 'md',
  loading,
  icon,
  label,
  tooltip,
  description,
  allowTextLabel = false,
  contentMode = 'icon-only',
  children,
  className = '',
  disabled,
  title,
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
  'aria-label': ariaLabel,
  ...props
}, ref) => {
  const { setInspectionText } = useBottomStrip();
  const policy = useIconOnlyButtonPolicy({
    componentName: 'BaseButton',
    allowTextLabel,
    contentMode,
    label,
    tooltip,
    title,
    ariaLabel,
    icon,
    children,
    loading,
  });

  const themeElementId = variant === 'accent'
    ? 'buttonPrimary'
    : variant === 'secondary'
      ? 'buttonSecondary'
      : variant === 'ghost'
        ? 'buttonGhost'
        : 'button';
  const resolvedAriaLabel = ariaLabel || policy.effectiveLabel;
  const resolvedTip = (props as Record<string, unknown>)['data-skipo-tip'] as string | undefined || policy.effectiveLabel;

  const handleMouseEnter = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (policy.effectiveLabel || description) {
      setInspectionText(policy.effectiveLabel ?? null, description ?? null);
    }
    onMouseEnter?.(e);
  };

  const handleMouseLeave = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (policy.effectiveLabel || description) {
      setInspectionText(null, null);
    }
    onMouseLeave?.(e);
  };

  const handleFocus = (e: React.FocusEvent<HTMLButtonElement>) => {
    if (policy.effectiveLabel || description) {
      setInspectionText(policy.effectiveLabel ?? null, description ?? null);
    }
    onFocus?.(e);
  };

  const handleBlur = (e: React.FocusEvent<HTMLButtonElement>) => {
    if (policy.effectiveLabel || description) {
      setInspectionText(null, null);
    }
    onBlur?.(e);
  };

  return (
    <button
      ref={ref}
      className={`skipo-btn skipo-btn--${variant} skipo-btn--${size} ${policy.renderInlineText ? '' : 'skipo-btn--icon-only'} ${className}`.trim()}
      disabled={disabled || loading}
      aria-label={resolvedAriaLabel}
      data-skipo-tip={resolvedTip}
      data-skipo-theme-element={themeElementId}
      data-skipo-icon-only={policy.renderInlineText ? undefined : 'true'}
      data-skipo-text-label-override={policy.isOverride ? 'true' : undefined}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
      {...props}
    >
      {loading ? <span className="skipo-spinner" /> : icon}
      {policy.renderInlineText
        ? (children ?? (label ? <span>{label}</span> : null))
        : (policy.strippedChildren ?? (policy.needsFallbackIcon ? <FallbackIconGlyph /> : null))}
    </button>
  );
});
BaseButton.displayName = 'BaseButton';
