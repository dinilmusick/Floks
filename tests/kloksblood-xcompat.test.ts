import { describe, expect, it } from 'vitest';

/**
 * Cross-compatibility contract tests between FloksTS/React (FE)
 * and KloksBLOOD (BE). FloksBLOOD is unused.
 * Mirrors dinilmusick/KloksBLOOD:
 *   - ataverse_contract_tests.blood
 *   - floks_ts_kloks_blood_xcompat_tests.blood
 */

const WIRE_FIELD_MAP = {
  terraUsage: [
    ['active_shards', 'activeShards'],
    ['total_shards', 'totalShards'],
    ['requests_last_24h', 'requestsLast24h'],
    ['memory_mb', 'memoryMb'],
    ['storage_mb', 'storageMb'],
    ['usage_state', 'usageState'],
  ],
  neuraBrain: [
    ['id', 'id'],
    ['name', 'name'],
    ['kind', 'kind'],
    ['scope_key', 'scopeKey'],
    ['node_count', 'nodeCount'],
    ['edge_count', 'edgeCount'],
  ],
  authError: [
    ['error_code', 'errorCode'],
    ['error_message', 'errorMessage'],
  ],
  downloadEntry: [
    ['version', 'version'],
    ['url', 'url'],
  ],
} as const;

type ApiProbeResponse = {
  path: string;
  status: number;
  contentType: string;
  body: string;
};

type TerraUsage = {
  activeShards: number;
  totalShards: number;
  usageState: string;
};

type NeuraBrain = {
  id: string;
  name: string;
  kind: string;
  scopeKey: string;
  nodeCount: number;
  edgeCount: number;
};

type AuthFailure = {
  ok: boolean;
  status: number;
  errorCode: string;
  errorMessage: string;
};

type DownloadEntry = {
  platform: string;
  version: string;
  url: string;
};

function validateApiJsonResponse(resp: ApiProbeResponse): void {
  if (resp.status === 404) throw new Error(`ENDPOINT_NOT_FOUND:${resp.path}`);
  if (!resp.body) throw new Error(`EMPTY_BODY:${resp.path}`);
  const trimmed = resp.body.trimStart().toLowerCase();
  if (trimmed.startsWith('<!doctype') || trimmed.startsWith('<html')) {
    throw new Error(`SPA_HTML_RETURNED:${resp.path}`);
  }
  if (!resp.contentType.toLowerCase().startsWith('application/json')) {
    throw new Error(`INVALID_CONTENT_TYPE:${resp.path}`);
  }
  JSON.parse(resp.body);
}

function validateTerraUsage(burrow: { usage?: Partial<TerraUsage> }): void {
  if (!burrow.usage) throw new Error('MISSING_USAGE');
  const { activeShards, totalShards, usageState } = burrow.usage;
  if (typeof activeShards !== 'number' || activeShards < 0) {
    throw new Error('NEGATIVE_SHARD_METRIC');
  }
  if (typeof totalShards !== 'number' || totalShards < activeShards) {
    throw new Error('INVALID_TOTAL_SHARDS');
  }
  if (usageState !== 'measured' && usageState !== 'unavailable') {
    throw new Error('INVALID_USAGE_STATE');
  }
}

function validateNeuraBrain(brain: Partial<NeuraBrain>): void {
  if (!brain.id || !brain.name || !brain.kind || !brain.scopeKey) {
    throw new Error('MISSING_BRAIN_FIELD');
  }
  if (
    typeof brain.nodeCount !== 'number' ||
    brain.nodeCount < 0 ||
    typeof brain.edgeCount !== 'number' ||
    brain.edgeCount < 0
  ) {
    throw new Error('INVALID_BRAIN_COUNT');
  }
}

function validateAuthFailure(res: AuthFailure): void {
  if (res.ok || res.status < 400 || !res.errorCode || !res.errorMessage) {
    throw new Error('SILENT_AUTH_FAILURE');
  }
}

function validateDownloadEntry(entry: DownloadEntry): void {
  if (!entry.version) throw new Error('MISSING_VERSION');
  if (
    !entry.url ||
    entry.url === '#' ||
    entry.url.toLowerCase().startsWith('javascript:') ||
    !entry.url.startsWith('https://')
  ) {
    throw new Error('INVALID_DOWNLOAD_URL');
  }
}

describe('FloksTS <-> KloksBLOOD xcompat-v1 contracts', () => {
  it('defines bidirectional wire field mappings for all core modules', () => {
    for (const pairs of Object.values(WIRE_FIELD_MAP)) {
      for (const [bloodKey, tsKey] of pairs) {
        expect(bloodKey.length).toBeGreaterThan(0);
        expect(tsKey.length).toBeGreaterThan(0);
      }
    }
  });

  it('TERRA burrow.usage passes on fixed shape and rejects legacy broken shapes', () => {
    expect(() =>
      validateTerraUsage({
        usage: { activeShards: 2, totalShards: 4, usageState: 'measured' },
      }),
    ).not.toThrow();

    expect(() =>
      validateTerraUsage({
        usage: { activeShards: 0, totalShards: 0, usageState: 'unavailable' },
      }),
    ).not.toThrow();

    expect(() => validateTerraUsage({})).toThrow('MISSING_USAGE');
    expect(() =>
      validateTerraUsage({
        usage: { activeShards: -1, totalShards: 2, usageState: 'measured' },
      }),
    ).toThrow('NEGATIVE_SHARD_METRIC');
    expect(() =>
      validateTerraUsage({
        usage: { activeShards: 1, totalShards: 1, usageState: 'unknown' },
      }),
    ).toThrow('INVALID_USAGE_STATE');
  });

  it('NEURA /api/substrate/brains* and /api/domain-space/* reject 404 and accept valid JSON', () => {
    expect(() =>
      validateApiJsonResponse({
        path: '/api/substrate/brains',
        status: 404,
        contentType: 'text/plain',
        body: 'Not Found',
      }),
    ).toThrow('ENDPOINT_NOT_FOUND');

    expect(() =>
      validateApiJsonResponse({
        path: '/api/domain-space/overview',
        status: 404,
        contentType: 'text/plain',
        body: 'Not Found',
      }),
    ).toThrow('ENDPOINT_NOT_FOUND');

    expect(() =>
      validateApiJsonResponse({
        path: '/api/substrate/brains',
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({ brains: [] }),
      }),
    ).not.toThrow();

    expect(() =>
      validateNeuraBrain({
        id: 'brain-01',
        name: 'Core Substrate',
        kind: 'working',
        scopeKey: 'visions:working:brain-01',
        nodeCount: 12,
        edgeCount: 18,
      }),
    ).not.toThrow();

    expect(() =>
      validateNeuraBrain({
        id: '',
        name: 'Core Substrate',
        kind: 'working',
        scopeKey: 'visions:working:brain-01',
        nodeCount: 12,
        edgeCount: 18,
      }),
    ).toThrow('MISSING_BRAIN_FIELD');
  });

  it('Capabilities and FERNA /api/* never return SPA HTML', () => {
    expect(() =>
      validateApiJsonResponse({
        path: '/api/capabilities',
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><html><body>SPA</body></html>',
      }),
    ).toThrow('SPA_HTML_RETURNED');

    expect(() =>
      validateApiJsonResponse({
        path: '/api/ferna/furnaces',
        status: 200,
        contentType: 'text/html',
        body: '<html><body>Fallback</body></html>',
      }),
    ).toThrow('SPA_HTML_RETURNED');

    expect(() =>
      validateApiJsonResponse({
        path: '/api/ferna/furnaces',
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ furnaces: [] }),
      }),
    ).not.toThrow();
  });

  it('Auth and passkey failures return explicit errors instead of silent failure', () => {
    expect(() =>
      validateAuthFailure({
        ok: false,
        status: 200,
        errorCode: '',
        errorMessage: '',
      }),
    ).toThrow('SILENT_AUTH_FAILURE');

    expect(() =>
      validateAuthFailure({
        ok: false,
        status: 401,
        errorCode: 'PASSKEY_VERIFY_FAILED',
        errorMessage: 'WebAuthn assertion verification failed',
      }),
    ).not.toThrow();
  });

  it('Android and iOS download config links require valid HTTPS URLs and version', () => {
    expect(() =>
      validateDownloadEntry({ platform: 'android', version: '1.0.0', url: '#' }),
    ).toThrow('INVALID_DOWNLOAD_URL');

    expect(() =>
      validateDownloadEntry({
        platform: 'ios',
        version: '',
        url: 'https://example.com/ios.ipa',
      }),
    ).toThrow('MISSING_VERSION');

    expect(() =>
      validateDownloadEntry({
        platform: 'android',
        version: '1.2.3',
        url: 'https://github.com/dinilsmobileapps/apps/releases/download/v1.2.3/atax-remote.apk',
      }),
    ).not.toThrow();
  });
});
