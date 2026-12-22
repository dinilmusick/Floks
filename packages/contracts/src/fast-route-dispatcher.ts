export interface RouteMatch<T = unknown> {
  handler: T;
  params: Record<string, string>;
  tier: 'static' | 'cache' | 'radix' | 'segment';
}

interface RadixEntry<T> {
  prefix: string;
  len: number;
  param: string;
  handler: T;
}

interface SegmentEntry<T> {
  segments: string[];
  params: Map<number, string>;
  handler: T;
}

/**
 * Three-tier zero-regex HTTP route dispatcher for Skipo TS/JS apps:
 * 1) Null-prototype static hash table  2) Bounded hot-path cache  3) Zero-alloc radix prefix / segment fallback.
 */
export class FastRouteDispatcher<T = unknown> {
  private staticRoutes: Record<string, Record<string, T>> = Object.create(null);
  private hotCache: Record<string, Record<string, RouteMatch<T>>> = Object.create(null);
  private hotCacheSize: Record<string, number> = Object.create(null);
  private radixRoutes: Record<string, RadixEntry<T>[]> = Object.create(null);
  private segmentRoutes: Record<string, Record<number, SegmentEntry<T>[]>> = Object.create(null);
  private readonly maxHotCacheEntries: number;

  constructor(maxHotCacheEntries = 512) {
    this.maxHotCacheEntries = Math.max(1, maxHotCacheEntries);
  }

  addRoute(method: string, pattern: string, handler: T): this {
    const m = method.toUpperCase();
    const norm = this.normalize(pattern);

    if (!norm.includes(':') && !norm.includes('{')) {
      (this.staticRoutes[m] ??= Object.create(null))[norm] = handler;
      return this;
    }

    const segments = norm === '/' ? [] : norm.slice(1).split('/');
    const params = new Map<number, string>();
    for (let i = 0; i < segments.length; i++) {
      const s = segments[i]!;
      if (s.startsWith(':')) params.set(i, s.slice(1));
      else if (s.startsWith('{') && s.endsWith('}')) params.set(i, s.slice(1, -1));
    }

    const last = segments.length - 1;
    if (params.size === 1 && params.has(last)) {
      const prefix = last === 0 ? '/' : '/' + segments.slice(0, last).join('/') + '/';
      (this.radixRoutes[m] ??= []).push({ prefix, len: prefix.length, param: params.get(last)!, handler });
      return this;
    }

    const bucket = (this.segmentRoutes[m] ??= Object.create(null));
    (bucket[segments.length] ??= []).push({ segments, params, handler });
    return this;
  }

  dispatch(method: string, path: string): RouteMatch<T> | null {
    const m = method.toUpperCase();
    const norm = this.normalize(path);

    const staticTable = this.staticRoutes[m];
    if (staticTable) {
      const hit = staticTable[norm];
      if (hit !== undefined) return { handler: hit, params: Object.create(null), tier: 'static' };
    }

    const cacheTable = this.hotCache[m];
    if (cacheTable) {
      const cached = cacheTable[norm];
      if (cached !== undefined) return cached;
    }

    const radixList = this.radixRoutes[m];
    if (radixList) {
      for (let i = 0; i < radixList.length; i++) {
        const r = radixList[i]!;
        if (norm.startsWith(r.prefix)) {
          const rest = norm.slice(r.len);
          if (rest.length > 0 && rest.indexOf('/') === -1) {
            const params: Record<string, string> = Object.create(null);
            params[r.param] = rest;
            const match: RouteMatch<T> = { handler: r.handler, params, tier: 'radix' };
            this.remember(m, norm, match);
            return match;
          }
        }
      }
    }

    const segs = norm === '/' ? [] : norm.slice(1).split('/');
    const entries = this.segmentRoutes[m]?.[segs.length];
    if (entries) {
      for (let i = 0; i < entries.length; i++) {
        const r = entries[i]!;
        const params: Record<string, string> = Object.create(null);
        let ok = true;
        for (let j = 0; j < r.segments.length; j++) {
          const paramName = r.params.get(j);
          if (paramName !== undefined) params[paramName] = segs[j]!;
          else if (r.segments[j] !== segs[j]) {
            ok = false;
            break;
          }
        }
        if (ok) {
          const match: RouteMatch<T> = { handler: r.handler, params, tier: 'segment' };
          this.remember(m, norm, match);
          return match;
        }
      }
    }

    return null;
  }

  clearHotCache(): void {
    this.hotCache = Object.create(null);
    this.hotCacheSize = Object.create(null);
  }

  private remember(method: string, path: string, match: RouteMatch<T>): void {
    let size = this.hotCacheSize[method] ?? 0;
    if (size >= this.maxHotCacheEntries) {
      this.hotCache[method] = Object.create(null);
      size = 0;
    }
    (this.hotCache[method] ??= Object.create(null))[path] = {
      handler: match.handler,
      params: match.params,
      tier: 'cache',
    };
    this.hotCacheSize[method] = size + 1;
  }

  private normalize(path: string): string {
    const q = path.indexOf('?');
    let p = q === -1 ? path : path.slice(0, q);
    if (!p || p === '/') return '/';
    if (p.charCodeAt(0) !== 47) p = '/' + p;
    return p.length > 1 && p.charCodeAt(p.length - 1) === 47 ? p.slice(0, -1) : p;
  }
}
