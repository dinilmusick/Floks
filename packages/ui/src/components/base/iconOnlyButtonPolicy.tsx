'use client';
import React, { useRef } from 'react';

/**
 * Extracts visible text labels from React children while ignoring icon/SVG elements.
 */
export function extractButtonLabelText(node: React.ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node).trim();
  }
  if (Array.isArray(node)) {
    return node
      .map((child) => extractButtonLabelText(child))
      .filter(Boolean)
      .join(' ')
      .trim();
  }
  if (React.isValidElement(node)) {
    const tag = node.type;
    if (tag === 'svg' || tag === 'img') {
      return '';
    }
    if (typeof tag === 'string') {
      const props = node.props as { children?: React.ReactNode; 'aria-hidden'?: boolean };
      if (props['aria-hidden']) return '';
      return extractButtonLabelText(props.children);
    }
    if (tag === React.Fragment) {
      const props = node.props as { children?: React.ReactNode };
      return extractButtonLabelText(props.children);
    }
    // Custom React components (e.g., lucide-react icons) are treated as visual icon elements.
    return '';
  }
  return '';
}

function hasVisualElement(node: React.ReactNode): boolean {
  if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') {
    return false;
  }
  if (Array.isArray(node)) {
    return node.some((child) => hasVisualElement(child));
  }
  if (React.isValidElement(node)) {
    const tag = node.type;
    if (tag === 'svg' || tag === 'img') return true;
    if (tag === React.Fragment) {
      const props = node.props as { children?: React.ReactNode };
      return hasVisualElement(props.children);
    }
    if (typeof tag === 'string') {
      const props = node.props as { children?: React.ReactNode; className?: string };
      if (typeof props.className === 'string' && /spinner|animate-spin|rounded-full/.test(props.className)) {
        return true;
      }
      return hasVisualElement(props.children);
    }
    // Custom component (such as a Lucide icon) counts as a visual element.
    return true;
  }
  return false;
}

/**
 * Strips inline text nodes and text-only wrapper elements from React children,
 * preserving icons, SVGs, spinners, and other visual elements.
 */
export function stripButtonLabelText(node: React.ReactNode): React.ReactNode {
  if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') {
    return null;
  }
  if (Array.isArray(node)) {
    const kept = node
      .map((child) => stripButtonLabelText(child))
      .filter((child) => child !== null && child !== undefined && child !== false);
    if (kept.length === 0) return null;
    return kept.length === 1 ? kept[0] : kept;
  }
  if (React.isValidElement(node)) {
    const tag = node.type;
    if (tag === 'svg' || tag === 'img') return node;
    if (tag === React.Fragment) {
      const props = node.props as { children?: React.ReactNode };
      const kept = stripButtonLabelText(props.children);
      return kept ? React.createElement(React.Fragment, { key: node.key }, kept) : null;
    }
    if (typeof tag === 'string') {
      const props = node.props as { children?: React.ReactNode; className?: string };
      if (!hasVisualElement(node)) {
        return null;
      }
      if (props.children !== undefined) {
        const keptChildren = stripButtonLabelText(props.children);
        return React.cloneElement(node as React.ReactElement<any>, undefined, keptChildren);
      }
      return node;
    }
    return node;
  }
  return null;
}

export const FallbackIconGlyph: React.FC = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.75"
    aria-hidden="true"
    data-skipo-fallback-icon="true"
  >
    <circle cx="6" cy="6" r="3.25" />
  </svg>
);

export interface IconOnlyButtonPolicyInput {
  componentName: string;
  allowTextLabel?: boolean;
  contentMode?: 'icon-only' | 'inline';
  label?: string;
  tooltip?: string;
  title?: string;
  ariaLabel?: string;
  icon?: React.ReactNode;
  children?: React.ReactNode;
  loading?: boolean;
}

export interface IconOnlyButtonPolicyResult {
  renderInlineText: boolean;
  isOverride: boolean;
  effectiveLabel: string | undefined;
  strippedChildren: React.ReactNode;
  needsFallbackIcon: boolean;
}

/**
 * Enforces the Floks/Skipo icon-only button constraint:
 * - Buttons are icon-only by default; labels are routed to the bottom bar center.
 * - Inline text children passed without `allowTextLabel` are suppressed to the bottom bar with a warning.
 * - Explicit `allowTextLabel={true}` permits inline text rendering while emitting a warning.
 */
export function useIconOnlyButtonPolicy({
  componentName,
  allowTextLabel = false,
  contentMode = 'icon-only',
  label,
  tooltip,
  title,
  ariaLabel,
  icon,
  children,
  loading = false,
}: IconOnlyButtonPolicyInput): IconOnlyButtonPolicyResult {
  const warnedKeyRef = useRef<string | null>(null);
  const extractedText = extractButtonLabelText(children);
  const effectiveLabel = (label || tooltip || title || ariaLabel || extractedText || '').trim() || undefined;
  const hasInlineText = Boolean(extractedText);

  if (contentMode === 'inline') {
    return {
      renderInlineText: true,
      isOverride: false,
      effectiveLabel,
      strippedChildren: children,
      needsFallbackIcon: false,
    };
  }

  if (allowTextLabel) {
    const warnKey = `override:${componentName}:${effectiveLabel ?? ''}`;
    if (warnedKeyRef.current !== warnKey) {
      warnedKeyRef.current = warnKey;
      console.warn(
        `[Floks] Text-label override active on ${componentName} ("${effectiveLabel ?? 'unlabeled'}"). ` +
        'Default Floks/Skipo buttons must be icon-only with labels displayed in the center of the bottom bar.',
      );
    }
    return {
      renderInlineText: true,
      isOverride: true,
      effectiveLabel,
      strippedChildren: children,
      needsFallbackIcon: false,
    };
  }

  const strippedChildren = stripButtonLabelText(children);
  const hasVisual = Boolean(icon) || hasVisualElement(strippedChildren);

  if (hasInlineText) {
    const warnKey = `suppressed:${componentName}:${extractedText}`;
    if (warnedKeyRef.current !== warnKey) {
      warnedKeyRef.current = warnKey;
      console.warn(
        `[Floks] Icon-only button constraint enforced on ${componentName}: inline text "${extractedText}" ` +
        'was routed to the bottom bar center. Provide an icon + label prop, or set allowTextLabel={true} if inline text is strictly required.',
      );
    }
  }

  return {
    renderInlineText: false,
    isOverride: false,
    effectiveLabel,
    strippedChildren,
    needsFallbackIcon: !loading && !hasVisual,
  };
}
