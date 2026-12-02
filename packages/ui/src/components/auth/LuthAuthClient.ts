import {
  ApplicationAuthClient as GuttsApplicationAuthClient,
  createApplicationAuthClient as createGuttsApplicationAuthClient,
  resolveClientOrigin,
  resolveClientEnvironment,
  type ApplicationAuthClientConfig,
} from '@dinilmusick/gutts/auth';

export {
  DEFAULT_LUTH_URL,
  LuthAuthClient,
  createLuthAuthClient,
} from '@dinilmusick/gutts/auth';

/** Bind globalThis as `this` for fetch so browsers never throw Illegal invocation. */
const boundFetch: typeof fetch = (input, init) => globalThis.fetch(input, init);

export class ApplicationAuthClient extends GuttsApplicationAuthClient {
  constructor(config: ApplicationAuthClientConfig = {}) {
    super({ ...config, fetcher: config.fetcher ?? boundFetch });
  }
}

export function createApplicationAuthClient(config: ApplicationAuthClientConfig = {}) {
  return createGuttsApplicationAuthClient({ ...config, fetcher: config.fetcher ?? boundFetch });
}

export type {
  ApplicationAuthClientConfig,
  DeploymentEnvironment,
  EmailSignInCredentials,
  EmailSignUpData,
  GoogleSignInOptions,
  LuthAuthClientConfig,
  LuthAuthTokenStore,
  LuthSession,
  LuthUser,
  LuthSessionResult,
  RegisterApplicationResult,
} from '@dinilmusick/gutts/auth';

export { LuthAuthError } from '@dinilmusick/gutts/auth';

export const resolveLuthOrigin = resolveClientOrigin;
export const resolveLuthEnvironment = resolveClientEnvironment;
