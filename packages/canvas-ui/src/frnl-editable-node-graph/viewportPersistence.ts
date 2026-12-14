import type { ViewportState } from '@floks/contracts';

const STORAGE_PREFIX = 'floks:node-graph:viewport:';
const memoryViewportStore = new Map<string, ViewportState>();

function isValidViewport(candidate: unknown): candidate is ViewportState {
  if (!candidate || typeof candidate !== 'object') return false;
  const value = candidate as Record<string, unknown>;
  return (
    typeof value.panX === 'number' &&
    Number.isFinite(value.panX) &&
    typeof value.panY === 'number' &&
    Number.isFinite(value.panY) &&
    typeof value.zoom === 'number' &&
    Number.isFinite(value.zoom) &&
    value.zoom > 0
  );
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Ignore restricted storage environments.
  }
  return null;
}

export function loadPersistedViewport(key: string): ViewportState | null {
  if (!key) return null;
  const cached = memoryViewportStore.get(key);
  if (cached && isValidViewport(cached)) {
    return { ...cached };
  }
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (isValidViewport(parsed)) {
      const normalized: ViewportState = {
        panX: parsed.panX,
        panY: parsed.panY,
        zoom: parsed.zoom,
      };
      memoryViewportStore.set(key, normalized);
      return { ...normalized };
    }
  } catch {
    // Ignore malformed storage entries.
  }
  return null;
}

export function savePersistedViewport(key: string, viewport: ViewportState): void {
  if (!key || !isValidViewport(viewport)) return;
  const normalized: ViewportState = {
    panX: viewport.panX,
    panY: viewport.panY,
    zoom: viewport.zoom,
  };
  memoryViewportStore.set(key, normalized);
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(normalized));
  } catch {
    // Ignore quota or privacy mode errors.
  }
}

export function clearPersistedViewport(key?: string): void {
  const storage = getStorage();
  if (!key) {
    memoryViewportStore.clear();
    if (storage) {
      try {
        const toRemove: string[] = [];
        for (let i = 0; i < storage.length; i += 1) {
          const itemKey = storage.key(i);
          if (itemKey && itemKey.startsWith(STORAGE_PREFIX)) {
            toRemove.push(itemKey);
          }
        }
        for (const itemKey of toRemove) {
          storage.removeItem(itemKey);
        }
      } catch {
        // Ignore storage errors.
      }
    }
    return;
  }
  memoryViewportStore.delete(key);
  if (storage) {
    try {
      storage.removeItem(`${STORAGE_PREFIX}${key}`);
    } catch {
      // Ignore storage errors.
    }
  }
}
