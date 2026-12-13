import { useCallback, useState } from 'react';

export type FloksGraphComponentName = 'FrnlEditableNodeGraph' | 'NodeGraphCanvas';

/**
 * Runtime contract guard for Floks graph selection state.
 * Fails fast with a clear, actionable TypeError if a downstream app passes
 * a non-Set value (such as a string[] produced by Array.from(ids)) at runtime.
 */
export function assertFloksSelectedNodeIds(
  value: unknown,
  componentName: FloksGraphComponentName = 'FrnlEditableNodeGraph'
): ReadonlySet<string> {
  if (value === undefined) {
    return new Set<string>();
  }
  if (!(value instanceof Set)) {
    const received = Array.isArray(value)
      ? 'Array'
      : value === null
        ? 'null'
        : typeof value;
    throw new TypeError(
      `[Floks/${componentName}] Invalid "selectedNodeIds" prop: expected Set<string>, received ${received}. Pass the Set<string> emitted by onSelectionChange directly (do not convert with Array.from() or [...ids]).`
    );
  }
  return value as ReadonlySet<string>;
}

/**
 * Canonical React hook for managing Floks graph selection state as a Set<string>.
 * Prevents downstream apps from accidentally converting selection state into arrays.
 */
export function useFloksSelection(initial?: Iterable<string>) {
  const [selectedNodeIds, setSelectedNodeIdsState] = useState<ReadonlySet<string>>(
    () => (initial ? new Set(initial) : new Set<string>())
  );

  const setSelectedNodeIds = useCallback((next: ReadonlySet<string>) => {
    const validated = assertFloksSelectedNodeIds(next, 'FrnlEditableNodeGraph');
    setSelectedNodeIdsState(new Set(validated));
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedNodeIdsState(new Set<string>());
  }, []);

  return {
    selectedNodeIds,
    setSelectedNodeIds,
    onSelectionChange: setSelectedNodeIds,
    clearSelection,
  };
}
