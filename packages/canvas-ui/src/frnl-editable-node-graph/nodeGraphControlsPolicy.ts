import type { GraphNode } from '@floks/contracts';

export const NODE_GRAPH_FLOATING_TOOLBAR_RULE_ID = 'floks/node-graph-floating-toolbar-forbidden';
export const NODE_GRAPH_EXTERNAL_CONTROLS_RULE_ID = 'floks/node-graph-external-controls-warning';
export const NODE_GRAPH_VIEWPORT_PERSISTENCE_RULE_ID = 'floks/node-graph-viewport-persistence-override';

export interface NodeDetailsRenderHelpers {
  /** Update the currently inspected node via FrnlEditableNodeGraph's onNodesChange flow. */
  updateNode: (patch: Partial<GraphNode> | ((current: GraphNode) => GraphNode)) => void;
  /** Shallow-merge fields into the currently inspected node's `data` object. */
  updateNodeData: (dataPatch: Record<string, unknown>) => void;
  /** Delete the currently inspected node and prune any edges connected to it. */
  deleteNode: () => void;
  /** Close the node details panel. */
  closePanel: () => void;
}

const warnedKeys = new Set<string>();

export function resetNodeGraphPolicyWarnings(): void {
  warnedKeys.clear();
}

export function warnFloatingToolbarForbidden(source: string, detail?: string): void {
  const key = `${source}:${detail ?? ''}`;
  if (warnedKeys.has(key)) return;
  warnedKeys.add(key);
  const suffix = detail ? ` ${detail}` : '';
  console.warn(
    `[Floks/NodeGraphPolicy] (${NODE_GRAPH_FLOATING_TOOLBAR_RULE_ID}) Floating toolbars and external node controls are forbidden on node graphs (${source}). Move all individual node controls into FrnlEditableNodeGraph's Node Details Panel via renderNodeDetails.${suffix}`
  );
}

export function warnNodeGraphViewportPersistenceOverride(source: string, detail?: string): void {
  const key = `viewport-persistence:${source}:${detail ?? ''}`;
  if (warnedKeys.has(key)) return;
  warnedKeys.add(key);
  const suffix = detail ? ` ${detail}` : '';
  console.warn(
    `[Floks/NodeGraphPolicy] (${NODE_GRAPH_VIEWPORT_PERSISTENCE_RULE_ID}) Viewport persistence was explicitly disabled on ${source} (persistViewport={false}). Node graphs must preserve zoom and pan across tab switches and nested graph traversal by default.${suffix}`
  );
}

export function assertNoNodeGraphChildren(children: unknown, componentName = 'FrnlEditableNodeGraph'): boolean {
  if (children === undefined || children === null || children === false) {
    return true;
  }
  warnFloatingToolbarForbidden(
    componentName,
    'Children overlays passed to FrnlEditableNodeGraph are suppressed. Use renderNodeDetails for node controls.'
  );
  return false;
}

/**
 * Inspects siblings of a rendered FrnlEditableNodeGraph element inside its parent wrapper
 * and warns if any floating overlay toolbar (position: absolute/fixed anchored at top) is mounted
 * over the node graph.
 */
export function detectSiblingFloatingOverlays(rootEl: HTMLElement | null): HTMLElement[] {
  if (!rootEl || !rootEl.parentElement) return [];
  const offending: HTMLElement[] = [];
  const siblings = Array.from(rootEl.parentElement.children);
  for (const child of siblings) {
    if (child === rootEl) continue;
    const tag = child.tagName.toLowerCase();
    if (tag === 'style' || tag === 'script') continue;
    const el = child as HTMLElement;
    const inlinePos = el.style?.position;
    const isFloatingPos = inlinePos === 'absolute' || inlinePos === 'fixed';
    const hasTopAnchor = Boolean(el.style?.top && el.style.top !== 'auto');
    if (isFloatingPos && hasTopAnchor) {
      offending.push(el);
    }
  }
  if (offending.length > 0) {
    warnFloatingToolbarForbidden(
      'FrnlEditableNodeGraph',
      `Detected ${offending.length} floating top overlay sibling(s) over the node graph canvas. Remove floating toolbars and place node controls inside renderNodeDetails.`
    );
  }
  return offending;
}
