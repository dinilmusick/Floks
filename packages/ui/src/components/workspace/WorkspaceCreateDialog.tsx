import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HardDrive, Loader2 } from 'lucide-react';
import {
  GoogleDriveWorkspacePicker,
  type GoogleDriveConnection,
  type GoogleDriveFolder,
  describeGoogleDriveError,
} from './GoogleDriveWorkspacePicker.js';

export type WorkspaceStorageProvider =
  | 'local_fs'
  | 'backblaze_b2'
  | 'google_drive'
  | 'cloudflare_r2'
  | 'aws_s3'
  | 'supabase_storage'
  | (string & {});

export interface BackblazeBucket {
  id?: string;
  bucketId?: string;
  name?: string;
  bucketName?: string;
}

export interface BackblazeAccount {
  /** Opaque account/connection identifier; provider credentials remain server-side. */
  id: string;
  name: string;
  provider?: string;
}

export interface BackblazeCredentialInput {
  label?: string;
  keyId: string;
  applicationKey: string;
}

export interface BackblazeCredentialTestResult {
  success: boolean;
  accountId?: string;
  buckets: BackblazeBucket[];
  error?: string;
}

export interface WorkspaceStorageOption {
  id: string;
  provider: WorkspaceStorageProvider;
  label?: string;
  name?: string;
  role?: 'primary' | 'redundant_clone';
  enabled?: boolean;
  localFolderName?: string;
  localFolderKey?: string;
  localFolderPathHint?: string;
  bucketName?: string;
  b2BucketName?: string;
  googleEmail?: string;
  googleAccountId?: string;
  googleRootFolderId?: string;
  googleRootFolderName?: string;
}

export interface WorkspaceStorageSelection {
  provider: WorkspaceStorageProvider;
  connectionId?: string;
  localFolderName?: string;
  localFolderKey?: string;
  b2BucketName?: string;
  googleEmail?: string;
  googleRootFolderId?: string;
  googleRootFolderName?: string;
}

export interface WorkspaceCreateInput {
  name: string;
  description?: string;
  storage: WorkspaceStorageSelection;
  storageProvider: WorkspaceStorageProvider;
  storageConnectionId?: string;
  localFolderName?: string;
  localFolderKey?: string;
  b2BucketName?: string;
  googleEmail?: string;
  googleRootFolderId?: string;
  googleRootFolderName?: string;
  storageConnection?: WorkspaceStorageOption;
}

export interface StorageProviderCapability {
  id: WorkspaceStorageProvider;
  displayName: string;
  enabled: boolean;
  availabilityReason?: string;
  canSelectExistingConnection: boolean;
  canCreateConnection: boolean;
  requiredConfigurationFields: string[];
  authorizationMode: string;
  discoveryCapabilities: {
    accounts: boolean;
    buckets: boolean;
    folders: boolean;
  };
}

export interface WorkspaceStorageService {
  listStorageProviderCapabilities?: (userId: string) => Promise<StorageProviderCapability[]>;
  listStorageConnections?: (userId: string) => Promise<WorkspaceStorageOption[]>;
  testBackblazeCredentials?: (input: BackblazeCredentialInput) => Promise<BackblazeCredentialTestResult>;
  createBackblazeConnection?: (userId: string, input: BackblazeCredentialInput & { bucketName: string }) => Promise<BackblazeAccount>;
  connectGoogleDrive?: (userId: string, options?: { mode?: 'create' | 'reconnect'; workspaceId?: string }) => Promise<WorkspaceStorageOption | void>;
  testGoogleDriveConnection?: (userId: string, connectionId: string) => Promise<{ ok: boolean; error?: string; code?: string; email?: string }>;
  testBackblazeConnection?: (userId: string, connectionId: string) => Promise<{ ok: boolean; error?: string; code?: string }>;
  listGoogleDriveFolders?: (connectionId: string, parentFolderId?: string, userId?: string) => Promise<GoogleDriveFolder[]>;
  createGoogleDriveFolder?: (connectionId: string, name: string, parentFolderId?: string, userId?: string) => Promise<GoogleDriveFolder>;
  renameGoogleDriveFolder?: (connectionId: string, folderId: string, newName: string, userId?: string) => Promise<GoogleDriveFolder>;
  getGoogleDriveAccountIdentity?: (userId: string, connectionId: string) => Promise<{ accountId: string; email?: string }>;
  selectGoogleDriveRootFolder?: (userId: string, connectionId: string, folderId: string) => Promise<GoogleDriveFolder>;
}

export type WorkspaceCreateDialogHiddenField =
  | 'description'
  | 'localFolderName'
  | 'backblaze'
  | 'canonicalFolderPreview';

export interface WorkspaceStoragePolicy {
  /** Ordered allow-list declared by the consuming application. No implicit providers are enabled. */
  providers: WorkspaceStorageProvider[];
}

export interface WorkspaceCreateDialogVisibility {
  /** Canonical application-level storage policy. */
  storagePolicy?: WorkspaceStoragePolicy;
  /** Backwards-compatible explicit allow-list. Prefer storagePolicy.providers. */
  availableStorageProviders?: WorkspaceStorageProvider[];
  /** Providers hidden even when included in availableStorageProviders. */
  hiddenStorageProviders?: WorkspaceStorageProvider[];
  /** Optional generic fields/sections to hide from the shared dialog. */
  hiddenFields?: WorkspaceCreateDialogHiddenField[];
}

export interface WorkspaceCreateDialogProps {
  open: boolean;
  userId?: string;
  currentUser?: { id: string; email?: string; name?: string; username?: string } | null;
  appName?: string;
  storageOptions?: WorkspaceStorageOption[];
  storageService?: WorkspaceStorageService;
  visibility?: WorkspaceCreateDialogVisibility;
  googleDriveConnectionId?: string;
  googleDriveErrorCode?: string;
  onClose: () => void;
  onSubmit: (input: WorkspaceCreateInput) => Promise<void> | void;
}

const LOCAL_STORAGE_OPTION: WorkspaceStorageOption = {
  id: 'local_fs',
  provider: 'local_fs',
  label: 'Local Folder',
};

const NO_STORAGE_OPTION: WorkspaceStorageOption = {
  id: '',
  provider: '__none__',
  label: 'No storage provider enabled',
};

const PROVIDER_LABELS: Record<string, string> = {
  local_fs: 'Local Folder',
  backblaze_b2: 'Backblaze B2',
  google_drive: 'Google Drive',
  cloudflare_r2: 'Cloudflare R2',
  aws_s3: 'Amazon S3',
  supabase_storage: 'Supabase Storage',
};

function providerLabel(option: WorkspaceStorageOption): string {
  return PROVIDER_LABELS[option.provider] || option.provider.replace(/[_-]+/g, ' ');
}

function slug(value: string): string {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'workspace';
}

export function formatWorkspaceFolderPreview(appName: string, userName: string, workspaceName: string): string {
  return 'ultrst_' + slug(appName) + '_' + slug(userName) + '_' + slug(workspaceName);
}

export function buildWorkspaceCreateInput(
  name: string,
  description: string,
  option: WorkspaceStorageOption,
): WorkspaceCreateInput {
  const provider = option.provider || 'local_fs';
  const connectionId = option.id && option.id !== 'local_fs' ? option.id : undefined;
  const localFolderName = provider === 'local_fs'
    ? (option.localFolderName || name.trim())
    : undefined;
  const b2BucketName = option.b2BucketName || option.bucketName;
  const storage: WorkspaceStorageSelection = {
    provider,
    connectionId,
    localFolderName,
    localFolderKey: provider === 'local_fs' ? option.localFolderKey : undefined,
    b2BucketName,
    googleEmail: option.googleEmail,
    googleRootFolderId: option.googleRootFolderId,
    googleRootFolderName: option.googleRootFolderName,
  };

  // Never echo arbitrary provider objects into a workspace payload. Credentials,
  // tokens, endpoints, and provider configuration remain inside Kloks.
  const storageConnection = !connectionId
    ? undefined
    : {
        id: option.id,
        provider,
        label: option.label,
        name: option.name,
        role: option.role,
        enabled: option.enabled,
        ...(provider === 'backblaze_b2' && b2BucketName ? { b2BucketName } : {}),
        ...(provider === 'google_drive' ? {
          googleEmail: option.googleEmail,
          googleRootFolderId: option.googleRootFolderId,
          googleRootFolderName: option.googleRootFolderName,
        } : {}),
      };

  return {
    name: name.trim(),
    description: description.trim() || undefined,
    storage,
    storageProvider: provider,
    storageConnectionId: connectionId,
    localFolderName,
    localFolderKey: storage.localFolderKey,
    b2BucketName,
    googleEmail: option.googleEmail,
    googleRootFolderId: option.googleRootFolderId,
    googleRootFolderName: option.googleRootFolderName,
    storageConnection,
  };
}

/**
 * Floks is a browser UI boundary, not an application backend.
 * Consumers inject a browser-safe Kloks client/service adapter.
 * This compatibility default is intentionally inert and performs no network I/O.
 */
export const defaultWorkspaceStorageService: WorkspaceStorageService = Object.freeze({});

export interface KloksServiceInvoker {
  invoke: (serviceId: string, operation: string, input: Record<string, unknown>) => Promise<unknown>;
}

/**
 * Every storage operation, including Google OAuth and folder selection, is
 * invoked through the canonical Kloks StorageService contract. Floks never
 * exchanges OAuth codes, persists tokens, or calls provider APIs directly.
 */
export function createKloksWorkspaceStorageService(
  invoker: KloksServiceInvoker,
): WorkspaceStorageService {
  const mapStorageConnection = (connection: any): WorkspaceStorageOption | null => {
    if (!connection || typeof connection.id !== 'string' || typeof connection.provider !== 'string') return null;
    return {
      id: connection.id,
      provider: connection.provider as WorkspaceStorageProvider,
      label: String(connection.label || connection.name || connection.id),
      role: connection.role,
      enabled: connection.enabled,
      localFolderName: connection.localFolderName,
      b2BucketName: connection.b2BucketName,
      googleEmail: connection.googleEmail,
      googleAccountId: connection.googleAccountId,
      googleRootFolderId: connection.googleRootFolderId,
      googleRootFolderName: connection.googleRootFolderName,
    };
  };

  const listStorageConnections = async (userId: string): Promise<WorkspaceStorageOption[]> => {
    const result = await invoker.invoke('kloks.backend.storage', 'getConnections', { userId });
    const storedConnections = Array.isArray(result)
      ? result
      : Array.isArray((result as any)?.connections)
        ? (result as any).connections
        : [];
    return storedConnections
      .map(mapStorageConnection)
      .filter((item): item is WorkspaceStorageOption => Boolean(item));
  };

  return {
    listStorageProviderCapabilities: async (userId: string) => {
      const result = await invoker.invoke('kloks.backend.storage', 'getProviderCapabilities', { userId });
      const capabilities = Array.isArray(result)
        ? result
        : Array.isArray((result as any)?.providers)
          ? (result as any).providers
          : [];
      return capabilities.filter((item: any) =>
        item && typeof item.id === 'string' && typeof item.displayName === 'string',
      ) as StorageProviderCapability[];
    },
    listStorageConnections,
    testBackblazeCredentials: async (input) => {
      const result = await invoker.invoke('kloks.backend.storage', 'testBackblazeCredentials', { ...input });
      return result as BackblazeCredentialTestResult;
    },
    createBackblazeConnection: async (userId, input) => {
      const result = await invoker.invoke('kloks.backend.storage', 'createBackblazeConnection', {
        userId,
        ...input,
      });
      const connection = (result as any)?.connection || result;
      if (!connection || typeof connection.id !== 'string') {
        throw new Error('Kloks did not return a valid Backblaze storage connection.');
      }
      return {
        id: connection.id,
        name: String(connection.label || connection.name || connection.id),
        provider: String(connection.provider || 'backblaze_b2'),
      };
    },
    connectGoogleDrive: async (userId: string, options?: { mode?: 'create' | 'reconnect'; workspaceId?: string }) => {
      if (typeof window === 'undefined') {
        throw new Error('Google Drive authorization can only start in a browser.');
      }
      const mode = options?.mode === 'reconnect' ? 'reconnect' : 'create';
      try {
        if (mode === 'reconnect') {
          window.sessionStorage.setItem('ultrst:googleDriveOAuthMode', 'reconnect');
          if (options?.workspaceId) {
            window.sessionStorage.setItem('ultrst:googleDriveOAuthWorkspaceId', options.workspaceId);
          } else {
            window.sessionStorage.removeItem('ultrst:googleDriveOAuthWorkspaceId');
          }
        } else {
          window.sessionStorage.removeItem('ultrst:googleDriveOAuthMode');
          window.sessionStorage.removeItem('ultrst:googleDriveOAuthWorkspaceId');
        }
      } catch {
        // Ignore restricted sessionStorage environments; query parameters still carry reconnect mode.
      }
      const currentUrl = new URL(window.location.href);
      currentUrl.hash = '';
      currentUrl.searchParams.delete('googleDriveConnected');
      currentUrl.searchParams.delete('googleDriveError');
      currentUrl.searchParams.delete('googleDriveConnectionId');
      currentUrl.searchParams.delete('googleDriveErrorCode');
      currentUrl.searchParams.delete('googleDriveMode');
      currentUrl.searchParams.delete('googleDriveWorkspaceId');
      if (mode === 'reconnect') {
        currentUrl.searchParams.set('googleDriveMode', 'reconnect');
        if (options?.workspaceId) {
          currentUrl.searchParams.set('googleDriveWorkspaceId', options.workspaceId);
        }
      }
      const result = await invoker.invoke('kloks.backend.storage', 'createGoogleDriveAuthorizationRequest', {
        userId,
        returnTo: currentUrl.toString(),
      }) as { authorizationUrl?: unknown };
      const authorizationUrl = result?.authorizationUrl;
      if (typeof authorizationUrl !== 'string') {
        throw new Error('Kloks did not return a Google Drive authorization URL.');
      }
      const parsed = new URL(authorizationUrl);
      // The central broker (not the client origin) owns Google callback routing.
      // Never maintain a frontend trusted-app/broker origin registry.
      if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname))) {
        throw new Error('Kloks returned an unsafe Google Drive authorization destination.');
      }
      window.location.assign(parsed.toString());
    },
    testGoogleDriveConnection: async (userId: string, connectionId: string) => {
      try {
        const result = await invoker.invoke('kloks.backend.storage', 'testGoogleDriveConnection', {
          userId,
          connectionId,
        }) as { success?: unknown; ok?: unknown; error?: unknown; code?: unknown; email?: unknown };
        if (result && (result.success === false || result.ok === false)) {
          const code = typeof result.code === 'string' ? result.code : undefined;
          const message = typeof result.error === 'string' && result.error.trim()
            ? result.error
            : describeGoogleDriveError({ code });
          return { ok: false, error: message, ...(code ? { code } : {}) };
        }
        return {
          ok: true,
          ...(typeof result?.email === 'string' ? { email: result.email } : {}),
        };
      } catch (reason) {
        const msg = reason instanceof Error ? reason.message : '';
        if (/not available|unsupported|unknown operation/i.test(msg)) {
          try {
            const identity = await invoker.invoke('kloks.backend.storage', 'getGoogleDriveAccountIdentity', {
              userId,
              connectionId,
            }) as { accountId?: unknown; email?: unknown };
            if (typeof identity?.accountId === 'string' && identity.accountId) {
              return { ok: true, ...(typeof identity.email === 'string' ? { email: identity.email } : {}) };
            }
          } catch (fallbackReason) {
            const code = typeof (fallbackReason as any)?.code === 'string' ? (fallbackReason as any).code : undefined;
            return { ok: false, error: describeGoogleDriveError(fallbackReason), ...(code ? { code } : {}) };
          }
        }
        const code = typeof (reason as any)?.code === 'string' ? (reason as any).code : undefined;
        return { ok: false, error: describeGoogleDriveError(reason), ...(code ? { code } : {}) };
      }
    },
    testBackblazeConnection: async (userId: string, connectionId: string) => {
      try {
        await invoker.invoke('kloks.backend.storage', 'listBackblazeConnectionBuckets', {
          userId,
          connectionId,
        });
        return { ok: true };
      } catch (reason) {
        const code = typeof (reason as any)?.code === 'string' ? (reason as any).code : undefined;
        const message = reason instanceof Error && reason.message
          ? reason.message
          : 'Backblaze B2 connection check failed. Reconnect your Backblaze account.';
        return { ok: false, error: message, ...(code ? { code } : {}) };
      }
    },
    listGoogleDriveFolders: async (connectionId: string, parentFolderId?: string, userId = '') => {
      const result = await invoker.invoke('kloks.backend.storage', 'listGoogleDriveFolders', {
        userId,
        connectionId,
        parentFolderId,
      });
      return Array.isArray(result)
        ? result as GoogleDriveFolder[]
        : Array.isArray((result as any)?.folders)
          ? (result as any).folders as GoogleDriveFolder[]
          : [];
    },
    createGoogleDriveFolder: async (connectionId: string, name: string, parentFolderId?: string, userId = '') => {
      const result = await invoker.invoke('kloks.backend.storage', 'createGoogleDriveFolder', {
        userId,
        connectionId,
        name,
        parentFolderId,
      });
      const folder = (result as any)?.folder || result;
      if (!folder || typeof folder.id !== 'string' || typeof folder.name !== 'string') {
        throw new Error('Kloks did not return the created Google Drive folder.');
      }
      return folder as GoogleDriveFolder;
    },
    renameGoogleDriveFolder: async (connectionId: string, folderId: string, newName: string, userId = '') => {
      const result = await invoker.invoke('kloks.backend.storage', 'renameGoogleDriveFolder', {
        userId,
        connectionId,
        folderId,
        name: newName,
      });
      const folder = (result as any)?.folder || result;
      if (!folder || typeof folder.id !== 'string' || typeof folder.name !== 'string') {
        throw new Error('Kloks did not confirm the Google Drive folder rename.');
      }
      return folder as GoogleDriveFolder;
    },
    getGoogleDriveAccountIdentity: async (userId: string, connectionId: string) => {
      const result = await invoker.invoke('kloks.backend.storage', 'getGoogleDriveAccountIdentity', {
        userId,
        connectionId,
      }) as { accountId?: unknown; email?: unknown };
      if (typeof result?.accountId !== 'string' || !result.accountId) {
        throw new Error('Kloks did not return an authenticated Google Drive account identity.');
      }
      return {
        accountId: result.accountId,
        ...(typeof result.email === 'string' ? { email: result.email } : {}),
      };
    },
    selectGoogleDriveRootFolder: async (userId: string, connectionId: string, folderId: string) => {
      const result = await invoker.invoke('kloks.backend.storage', 'selectGoogleDriveRootFolder', {
        userId,
        connectionId,
        folderId,
      });
      const folder = (result as any)?.folder || result;
      if (!folder || typeof folder.id !== 'string' || typeof folder.name !== 'string') {
        throw new Error('Kloks did not confirm the selected Google Drive workspace root.');
      }
      return folder as GoogleDriveFolder;
    },
  };
}

export function WorkspaceCreateDialog({
  open,
  userId,
  currentUser,
  appName = 'app',
  storageOptions,
  storageService = defaultWorkspaceStorageService,
  visibility,
  googleDriveConnectionId,
  googleDriveErrorCode,
  onClose,
  onSubmit,
}: WorkspaceCreateDialogProps) {
  const [loadedOptions, setLoadedOptions] = useState<WorkspaceStorageOption[]>([]);
  const [providerCapabilities, setProviderCapabilities] = useState<StorageProviderCapability[]>([]);
  const [connectedDriveOption, setConnectedDriveOption] = useState<WorkspaceStorageOption | null>(null);
  const [loadedOwnerId, setLoadedOwnerId] = useState<string | null>(null);
  const [refreshConnectionsVersion, setRefreshConnectionsVersion] = useState(0);
  const [verifiedGoogleDrive, setVerifiedGoogleDrive] = useState<{ userId: string; connectionId: string } | null>(null);
  const storageServiceRef = useRef(storageService);
  storageServiceRef.current = storageService;
  const [connectedBackblazeOption, setConnectedBackblazeOption] = useState<WorkspaceStorageOption | null>(null);
  const [googleDriveFolder, setGoogleDriveFolder] = useState<GoogleDriveFolder | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [localFolderName, setLocalFolderName] = useState('');
  const [selectedStorageId, setSelectedStorageId] = useState('local_fs');
  const [defaultStorageApplied, setDefaultStorageApplied] = useState(false);
  const [backblazeMode, setBackblazeMode] = useState(false);
  const [newBackblazeLabel, setNewBackblazeLabel] = useState('');
  const [newBackblazeKeyId, setNewBackblazeKeyId] = useState('');
  const [newBackblazeApplicationKey, setNewBackblazeApplicationKey] = useState('');
  const [newBackblazeBuckets, setNewBackblazeBuckets] = useState<BackblazeBucket[]>([]);
  const [newBackblazeBucketName, setNewBackblazeBucketName] = useState('');
  const [backblazeCredentialsTested, setBackblazeCredentialsTested] = useState(false);
  const [testingBackblazeCredentials, setTestingBackblazeCredentials] = useState(false);
  const [savingBackblazeConnection, setSavingBackblazeConnection] = useState(false);
  const [loadingStorage, setLoadingStorage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [oauthRestoreStage, setOauthRestoreStage] = useState<'idle' | 'refreshing' | 'failed'>('idle');
  const oauthRestoreAppliedRef = useRef<string | null>(null);
  const effectiveUserId = (userId && userId !== 'system' ? userId : currentUser?.id) || userId || 'system';
  const verifiedGoogleDriveConnectionId = verifiedGoogleDrive?.userId === effectiveUserId ? verifiedGoogleDrive.connectionId : null;
  const browseGoogleDriveFolders = useCallback((connectionId: string, parentFolderId?: string) => {
    const browse = storageServiceRef.current.listGoogleDriveFolders;
    if (!browse) return Promise.reject(new Error('Google Drive folder browsing is not configured.'));
    return browse(connectionId, parentFolderId, effectiveUserId);
  }, [effectiveUserId]);
  const createGoogleDriveFolder = useMemo(() => {
    const createFn = storageServiceRef.current.createGoogleDriveFolder;
    if (!createFn) return undefined;
    return (connectionId: string, folderName: string, parentFolderId?: string) =>
      createFn(connectionId, folderName, parentFolderId, effectiveUserId);
  }, [effectiveUserId, storageService.createGoogleDriveFolder]);
  const renameGoogleDriveFolder = useMemo(() => {
    const renameFn = storageServiceRef.current.renameGoogleDriveFolder;
    if (!renameFn) return undefined;
    return (connectionId: string, folderId: string, newName: string) =>
      renameFn(connectionId, folderId, newName, effectiveUserId);
  }, [effectiveUserId, storageService.renameGoogleDriveFolder]);

  useEffect(() => {
    if (!open) return;
    setName('');
    setDescription('');
    setLocalFolderName('');
    setError(null);
    setSelectedStorageId('local_fs');
    setDefaultStorageApplied(false);
    setBackblazeMode(false);
    setNewBackblazeLabel('');
    setNewBackblazeKeyId('');
    setNewBackblazeApplicationKey('');
    setNewBackblazeBuckets([]);
    setNewBackblazeBucketName('');
    setBackblazeCredentialsTested(false);
    setConnectedDriveOption(null);
    setLoadedOptions([]);
    setLoadedOwnerId(null);
    setProviderCapabilities([]);
    setConnectedBackblazeOption(null);
    setGoogleDriveFolder(null);
    setVerifiedGoogleDrive(null);
    setOauthRestoreStage('idle');
    oauthRestoreAppliedRef.current = null;
  }, [open, effectiveUserId]);

  useEffect(() => {
    const listCapabilities = storageServiceRef.current.listStorageProviderCapabilities;
    if (!open || !listCapabilities) return;
    let active = true;
    listCapabilities(effectiveUserId)
      .then((items) => { if (active) setProviderCapabilities(Array.isArray(items) ? items : []); })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Unable to load storage provider capabilities.');
      });
    return () => { active = false; };
  }, [open, effectiveUserId]);

  useEffect(() => {
    if (!open || !googleDriveErrorCode) return;
    setError(describeGoogleDriveError({ code: googleDriveErrorCode }));
  }, [open, googleDriveErrorCode]);

  // Only an owner-scoped, freshly fetched connection can satisfy the OAuth callback.
  // Treat the returned ID as a lookup hint, never as proof of authorization. When the
  // callback lands on a stale connection snapshot, force exactly one fresh owner-scoped
  // lookup before reporting the restore as failed; the connection may have been created
  // server-side after the initial list load. The stage lives in state so the
  // post-refresh pass re-enters this effect even when the refetched list is
  // identical to the previous one.
  useEffect(() => {
    if (!open || !googleDriveConnectionId) return;
    if (storageServiceRef.current.listStorageConnections && loadedOwnerId !== effectiveUserId) return;
    const ownerScoped = Boolean(storageServiceRef.current.listStorageConnections);
    const connections = ownerScoped ? loadedOptions : (storageOptions ?? []);
    const resumed = connections.find((option) =>
      option.id === googleDriveConnectionId && option.provider === 'google_drive' && option.enabled !== false,
    );
    if (!resumed) {
      if (ownerScoped && oauthRestoreStage === 'idle') {
        setOauthRestoreStage('refreshing');
        setRefreshConnectionsVersion((version) => version + 1);
        return;
      }
      if (ownerScoped && oauthRestoreStage === 'refreshing') {
        setOauthRestoreStage('failed');
      }
      setError('Google Drive connection could not be restored for this account. Retry authorization.');
      return;
    }
    setOauthRestoreStage('idle');
    setSelectedStorageId(resumed.id);
    setBackblazeMode(false);
    setDefaultStorageApplied(true);
    setError(null);
  }, [open, googleDriveConnectionId, effectiveUserId, loadedOwnerId, loadedOptions, storageOptions, oauthRestoreStage]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const listConnections = storageServiceRef.current.listStorageConnections;
    if (!listConnections) {
      setLoadingStorage(false);
      return;
    }
    setLoadingStorage(true);
    setLoadedOwnerId(null);
    setLoadedOptions([]);
    listConnections(effectiveUserId)
      .then((options) => {
        if (!active) return;
        setLoadedOptions(Array.isArray(options) ? options : []);
        setLoadedOwnerId(effectiveUserId);
      })
      .catch((reason) => {
        if (active) setError(describeGoogleDriveError(reason));
      })
      .finally(() => { if (active) setLoadingStorage(false); });
    return () => { active = false; };
  }, [open, effectiveUserId, refreshConnectionsVersion]);

  const availableOptions = useMemo(() => {
    const supplied = storageServiceRef.current.listStorageConnections
      ? (loadedOwnerId === effectiveUserId ? loadedOptions : [])
      : (storageOptions ?? loadedOptions);
    // Existing user connections remain selectable even when new provider
    // authorization is currently unavailable (for example, an OAuth system
    // credential rotation). Capabilities control discovery/creation state;
    // they do not erase existing user-owned connections from the selector.
    const providerOrder = visibility?.storagePolicy?.providers
      ?? visibility?.availableStorageProviders
      ?? providerCapabilities.map((capability) => capability.id);
    const hidden = new Set(visibility?.hiddenStorageProviders || []);
    const enabled = supplied.filter((option) =>
      option
      && option.enabled !== false
      && typeof option.id === 'string'
      && !hidden.has(option.provider),
    );
    const forProvider = (provider: WorkspaceStorageProvider) =>
      enabled.filter((option) => option.provider === provider);

    // Provider availability is opt-in per consuming application; no shared defaults.
    return providerOrder
      .filter((provider, index) => providerOrder.indexOf(provider) === index && !hidden.has(provider))
      .flatMap((provider): WorkspaceStorageOption[] => {
        if (provider === 'local_fs') return [forProvider(provider)[0] || LOCAL_STORAGE_OPTION];
        if (provider === 'google_drive') {
          const connections = [
            ...forProvider(provider),
            ...(connectedDriveOption && connectedDriveOption.enabled !== false ? [connectedDriveOption] : []),
          ].filter((option, index, items) => items.findIndex((candidate) => candidate.id === option.id) === index);
          const capability = providerCapabilities.find((item) => item.id === provider);
          const canAuthorize = Boolean(capability?.enabled && capability.canCreateConnection);
          const label = canAuthorize
            ? 'Connect Google Drive'
            : 'Google Drive authorization unavailable';
          return [
            ...connections,
            ...(canAuthorize || connections.length === 0
              ? [{ id: 'google_drive', provider: 'google_drive' as const, label }]
              : []),
          ];
        }
        if (provider === 'backblaze_b2') {
          const connections = [
            ...forProvider(provider),
            ...(connectedBackblazeOption ? [connectedBackblazeOption] : []),
          ].filter((option, index, items) => items.findIndex((candidate) => candidate.id === option.id) === index);
          const capability = providerCapabilities.find((item) => item.id === provider);
          return [
            ...connections,
            ...(capability?.enabled && capability.canCreateConnection
              ? [{ id: 'backblaze_external', provider: 'backblaze_b2' as const, label: 'Add or choose a Backblaze account' }]
              : []),
          ];
        }
        return forProvider(provider);
      });
  }, [storageOptions, loadedOptions, loadedOwnerId, effectiveUserId, connectedDriveOption, connectedBackblazeOption, visibility, providerCapabilities]);

  const selectedGoogleProvider = availableOptions.find((option) => option.id === selectedStorageId)?.provider;
  useEffect(() => {
    setGoogleDriveFolder(null);
  }, [effectiveUserId, selectedStorageId]);

  // Verification must depend on the selected ID/owner, not on the object that
  // this effect enriches. The old connectedDriveOption dependency caused loops;
  // availableOptions is read through a ref so option-list refreshes neither rerun
  // this effect nor leak a stale snapshot into the enrichment below.
  const availableOptionsRef = useRef(availableOptions);
  availableOptionsRef.current = availableOptions;
  useEffect(() => {
    const identify = storageServiceRef.current.getGoogleDriveAccountIdentity;
    if (!open || selectedGoogleProvider !== 'google_drive' || selectedStorageId === 'google_drive' || !identify) {
      setVerifiedGoogleDrive(null);
      return;
    }
    let active = true;
    setVerifiedGoogleDrive(null);
    identify(effectiveUserId, selectedStorageId)
      .then((identity) => {
        if (!active) return;
        if (!identity || typeof identity.accountId !== 'string' || !identity.accountId) {
          throw new Error('Kloks did not confirm a Google Drive account identity.');
        }
        setVerifiedGoogleDrive({ userId: effectiveUserId, connectionId: selectedStorageId });
        setConnectedDriveOption((old) => {
          const base = availableOptionsRef.current.find((option) => option.id === selectedStorageId);
          if (!base) return old;
          return { ...base, googleAccountId: identity.accountId, googleEmail: identity.email || base.googleEmail };
        });
      })
      .catch((reason) => {
        if (active) {
          setVerifiedGoogleDrive(null);
          setError(describeGoogleDriveError(reason));
        }
      });
    return () => { active = false; };
  }, [open, selectedStorageId, selectedGoogleProvider, effectiveUserId]);

  useEffect(() => {
    if (!open || loadingStorage || defaultStorageApplied || googleDriveConnectionId ||
        (storageServiceRef.current.listStorageConnections && loadedOwnerId !== effectiveUserId)) return;
    const primary = availableOptions.find((option) => option.role === 'primary')
      || availableOptions.find((option) => option.provider !== 'local_fs' && option.id !== 'google_drive');
    const preferred = primary || availableOptions[0];
    if (preferred) setSelectedStorageId(preferred.id);
    setDefaultStorageApplied(true);
  }, [open, loadingStorage, availableOptions, defaultStorageApplied, loadedOwnerId, effectiveUserId, googleDriveConnectionId]);

  useEffect(() => {
    if (!open) return;
    // A completed OAuth callback has priority over the generic default/fallback.
    // Otherwise the pending render can overwrite the restored account.
    const restoreKey = googleDriveConnectionId ? `${effectiveUserId}:${googleDriveConnectionId}` : null;
    const restored = googleDriveConnectionId && availableOptions.find((option) =>
      option.id === googleDriveConnectionId && option.provider === 'google_drive',
    );
    if (restored && restoreKey && oauthRestoreAppliedRef.current !== restoreKey) {
      oauthRestoreAppliedRef.current = restoreKey;
      if (selectedStorageId !== restored.id) setSelectedStorageId(restored.id);
      return;
    }
    const selectedStillExists = backblazeMode || availableOptions.some((option) => option.id === selectedStorageId);
    if (!selectedStillExists) {
      const primary = availableOptions.find((option) => option.role === 'primary');
      setSelectedStorageId(primary?.id || availableOptions[0]?.id || '');
    }
  }, [open, availableOptions, selectedStorageId, backblazeMode, googleDriveConnectionId, effectiveUserId]);

  if (!open) return null;

  const selectedOption = availableOptions.find((option) => option.id === selectedStorageId)
    || availableOptions[0]
    || NO_STORAGE_OPTION;
  const googleDriveCapability = providerCapabilities.find((capability) => capability.id === 'google_drive');
  const backblazeCapability = providerCapabilities.find((capability) => capability.id === 'backblaze_b2');
  const canCreateBackblazeConnection = Boolean(backblazeCapability?.enabled && backblazeCapability.canCreateConnection);
  const canAuthorizeGoogleDrive = Boolean(googleDriveCapability?.enabled && googleDriveCapability.canCreateConnection);
  // Do not expose an account to the folder browser until Kloks has confirmed
  // the selected connection belongs to the active principal.
  const unverifiedDriveConnection = selectedOption.provider === 'google_drive' && selectedOption.id !== 'google_drive'
    ? selectedOption as WorkspaceStorageOption & GoogleDriveConnection
    : undefined;
  const googleDriveConnection = verifiedGoogleDriveConnectionId === unverifiedDriveConnection?.id
    ? unverifiedDriveConnection
    : undefined;
  const hiddenFields = new Set(visibility?.hiddenFields || []);
  const rawUsername = currentUser?.username?.trim() || '';
  const rawName = currentUser?.name?.trim() || '';
  const emailHandle = currentUser?.email?.split('@')[0]?.trim() || '';
  const userName = (rawUsername && !/^luth_/i.test(rawUsername) ? rawUsername : '')
    || (rawName && !rawName.includes('@') ? rawName : '')
    || emailHandle
    || rawUsername
    || 'user';
  const folderPreview = formatWorkspaceFolderPreview(appName, userName, name || 'workspace');

  const handleSelectBackblaze = () => {
    setBackblazeMode(true);
    setSelectedStorageId('backblaze_external');
    beginAddBackblazeAccount();
  };

  const beginAddBackblazeAccount = () => {
    setNewBackblazeLabel('');
    setNewBackblazeKeyId('');
    setNewBackblazeApplicationKey('');
    setNewBackblazeBuckets([]);
    setNewBackblazeBucketName('');
    setBackblazeCredentialsTested(false);
    setError(null);
  };

  const cancelAddBackblazeAccount = () => {
    setBackblazeMode(false);
    setSelectedStorageId('backblaze_external');
    setNewBackblazeLabel('');
    setNewBackblazeKeyId('');
    setNewBackblazeApplicationKey('');
    setNewBackblazeBuckets([]);
    setNewBackblazeBucketName('');
    setBackblazeCredentialsTested(false);
    setError(null);
  };

  const testNewBackblazeCredentials = async () => {
    if (!storageService.testBackblazeCredentials) {
      setError('Backblaze credential validation is not configured for this storage service.');
      return;
    }
    if (!newBackblazeKeyId.trim() || !newBackblazeApplicationKey.trim()) {
      setError('Enter the Backblaze Key ID and Application Key before testing.');
      return;
    }
    setTestingBackblazeCredentials(true);
    setError(null);
    setBackblazeCredentialsTested(false);
    setNewBackblazeBuckets([]);
    setNewBackblazeBucketName('');
    try {
      const result = await storageService.testBackblazeCredentials({
        keyId: newBackblazeKeyId.trim(),
        applicationKey: newBackblazeApplicationKey.trim(),
      });
      if (!result.success) {
        throw new Error(result.error || 'Backblaze credentials could not be validated.');
      }
      if (!Array.isArray(result.buckets) || result.buckets.length === 0) {
        throw new Error('The Backblaze credentials are valid but no accessible buckets were discovered.');
      }
      setNewBackblazeBuckets(result.buckets);
      setBackblazeCredentialsTested(true);
      setNewBackblazeBucketName(result.buckets.length === 1
        ? String(result.buckets[0].bucketName || result.buckets[0].name || '')
        : '');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Backblaze credential validation failed.');
    } finally {
      setTestingBackblazeCredentials(false);
    }
  };

  const saveNewBackblazeConnection = async () => {
    if (!storageService.createBackblazeConnection) {
      setError('Creating Backblaze connections is not configured for this storage service.');
      return;
    }
    if (!backblazeCredentialsTested) {
      setError('Test the Backblaze credentials before saving this connection.');
      return;
    }
    if (!newBackblazeBucketName) {
      setError('Select an accessible bucket before saving this connection.');
      return;
    }
    setSavingBackblazeConnection(true);
    setError(null);
    try {
      const saved = await storageService.createBackblazeConnection(effectiveUserId, {
        label: newBackblazeLabel.trim() || undefined,
        keyId: newBackblazeKeyId.trim(),
        applicationKey: newBackblazeApplicationKey.trim(),
        bucketName: newBackblazeBucketName,
      });
      if (!saved || !saved.id) throw new Error('Kloks did not return a saved Backblaze connection.');
      const savedOption: WorkspaceStorageOption = {
        id: saved.id,
        name: saved.name || newBackblazeLabel.trim() || 'Backblaze B2',
        label: saved.name || newBackblazeLabel.trim() || 'Backblaze B2',
        provider: saved.provider || 'backblaze_b2',
        b2BucketName: newBackblazeBucketName,
        bucketName: newBackblazeBucketName,
      };
      setConnectedBackblazeOption(savedOption);
      setSelectedStorageId(savedOption.id);
      setBackblazeMode(false);
      setNewBackblazeLabel('');
      setNewBackblazeKeyId('');
      setNewBackblazeApplicationKey('');
      setNewBackblazeBuckets([]);
      setNewBackblazeBucketName('');
      setBackblazeCredentialsTested(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save the Backblaze connection.');
    } finally {
      setSavingBackblazeConnection(false);
    }
  };



  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError('Workspace name is required.');
      return;
    }
    if (backblazeMode || selectedStorageId === 'backblaze_external') {
      setError('Save the tested Backblaze connection before creating the workspace.');
      return;
    }
    if (!backblazeMode && !availableOptions.some((option) => option.id === selectedStorageId)) {
      setError('No visible storage provider is available for this workspace.');
      return;
    }
    if (selectedOption.provider === 'google_drive' && (!googleDriveConnection || !googleDriveFolder)) {
      setError('Connect Google Drive and select a folder for this workspace.');
      return;
    }
    if (selectedOption.provider === 'google_drive' && verifiedGoogleDriveConnectionId !== googleDriveConnection?.id) {
      setError('Verify the authenticated Google Drive account before creating this workspace.');
      return;
    }
    if (loadingStorage || testingBackblazeCredentials || savingBackblazeConnection || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const option: WorkspaceStorageOption = selectedOption.provider === 'local_fs'
        ? { ...selectedOption, localFolderName: localFolderName.trim() || selectedOption.localFolderName || name.trim() }
        : selectedOption.provider === 'google_drive' && googleDriveFolder
          ? {
              ...selectedOption,
              googleRootFolderId: googleDriveFolder.id,
              googleRootFolderName: googleDriveFolder.name,
            }
          : selectedOption;
      await onSubmit(buildWorkspaceCreateInput(name, description, option));
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Workspace creation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const surface = 'var(--skipo-surface, var(--color-surface, #1e1e24))';
  const background = 'var(--skipo-bg, var(--color-bg, #121116))';
  const border = 'var(--skipo-border-color, var(--color-border, #383838))';
  const accent = 'var(--skipo-accent, var(--color-accent, #d4af37))';
  const muted = 'var(--skipo-text-muted, var(--color-text-muted, #999))';

  return (
    <div className="fixed inset-0 z-[70] box-border flex items-center justify-center overflow-y-auto overscroll-contain bg-black/75 p-2 sm:p-4 backdrop-blur-sm" role="presentation">
      <form
        onSubmit={submit}
        aria-label="Create workspace"
        className="box-border w-full max-w-xl max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] overflow-y-auto overflow-x-hidden border-2 p-3.5 sm:p-5 font-mono shadow-[4px_4px_0px_var(--skipo-border-color,var(--color-border,#383838))] sm:shadow-[7px_7px_0px_var(--skipo-border-color,var(--color-border,#383838))]"
        style={{ backgroundColor: surface, borderColor: border }}
      >
        <div className="flex items-center justify-between gap-3 border-b pb-3" style={{ borderColor: border }}>
          <div>
            <h2 className="text-sm font-black uppercase">Create Workspace</h2>
            <p className="mt-1 text-[10px]" style={{ color: muted }}>Create an isolated workspace and select its persistent storage.</p>
          </div>
          <HardDrive size={18} style={{ color: accent }} />
        </div>

        {error && <div role="alert" className="mt-3 border border-red-500 p-2 text-xs text-red-300">{error}</div>}

        <div className="mt-4 space-y-3">
          <label className="block space-y-1">
            <span className="text-[10px] font-black uppercase">Workspace Name *</span>
            <input
              aria-label="Workspace name"
              autoFocus
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Production Matrix"
              className="h-11 sm:h-9 w-full min-w-0 border px-3 text-base sm:text-xs"
              style={{ backgroundColor: background, borderColor: border }}
            />
          </label>

          {!hiddenFields.has('description') && (
            <label className="block space-y-1">
              <span className="text-[10px] font-black uppercase">Description</span>
              <textarea
                aria-label="Workspace description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="What is this workspace for?"
                rows={2}
                className="w-full min-w-0 border p-3 text-base sm:text-xs"
                style={{ backgroundColor: background, borderColor: border }}
              />
            </label>
          )}

          <div className="space-y-1">
            <label htmlFor="floks-workspace-storage" className="block text-[10px] font-black uppercase">Persistent Storage</label>
            <div className="flex gap-2">
              <select
                id="floks-workspace-storage"
                aria-label="Workspace storage"
                value={selectedStorageId}
                onChange={(event) => {
                  const nextId = event.target.value;
                  if (googleDriveConnectionId) {
                    oauthRestoreAppliedRef.current = `${effectiveUserId}:${googleDriveConnectionId}`;
                  }
                  setError(null);
                  if (nextId === 'backblaze_external') {
                    void handleSelectBackblaze();
                    return;
                  }
                  setBackblazeMode(false);
                  setSelectedStorageId(nextId);
                }}
                disabled={loadingStorage || submitting}
                className="h-11 sm:h-10 w-full min-w-0 flex-1 border px-2 text-base sm:text-xs"
                style={{ backgroundColor: background, borderColor: border }}
              >
                {availableOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {providerLabel(option) + ' — ' + (option.provider === 'google_drive' && option.googleEmail
                      ? option.googleEmail : (option.label || option.name || option.id))}
                  </option>
                ))}
              </select>

            </div>
            {!hiddenFields.has('backblaze') && backblazeMode && (
              <div className="mt-3 space-y-3 border-t pt-3" style={{ borderColor: border }}>
                <div className="space-y-2 border p-3" style={{ borderColor: border, backgroundColor: background }}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase">Add Backblaze B2 connection</span>
                    <button type="button" onClick={cancelAddBackblazeAccount} disabled={testingBackblazeCredentials || savingBackblazeConnection} className="text-[10px] underline">Cancel</button>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[10px] font-black uppercase">Account label</span>
                    <input
                      aria-label="Backblaze account label"
                      value={newBackblazeLabel}
                      onChange={(event) => setNewBackblazeLabel(event.target.value)}
                      placeholder="Production B2 account"
                      className="h-11 sm:h-9 w-full min-w-0 border px-3 text-base sm:text-xs"
                      style={{ backgroundColor: surface, borderColor: border }}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] font-black uppercase">B2 Key ID</span>
                    <input
                      aria-label="Backblaze Key ID"
                      autoComplete="off"
                      value={newBackblazeKeyId}
                      onChange={(event) => { setNewBackblazeKeyId(event.target.value); setBackblazeCredentialsTested(false); }}
                      className="h-11 sm:h-9 w-full min-w-0 border px-3 text-base sm:text-xs"
                      style={{ backgroundColor: surface, borderColor: border }}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[10px] font-black uppercase">Application Key</span>
                    <input
                      aria-label="Backblaze Application Key"
                      type="password"
                      autoComplete="new-password"
                      value={newBackblazeApplicationKey}
                      onChange={(event) => { setNewBackblazeApplicationKey(event.target.value); setBackblazeCredentialsTested(false); }}
                      className="h-11 sm:h-9 w-full min-w-0 border px-3 text-base sm:text-xs"
                      style={{ backgroundColor: surface, borderColor: border }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void testNewBackblazeCredentials()}
                    disabled={testingBackblazeCredentials || savingBackblazeConnection || !newBackblazeKeyId.trim() || !newBackblazeApplicationKey.trim()}
                    className="h-9 border px-3 text-xs font-bold disabled:opacity-50"
                    style={{ borderColor: border }}
                  >
                    {testingBackblazeCredentials ? 'Testing credentials…' : 'Test B2 credentials'}
                  </button>
                  {backblazeCredentialsTested && (
                    <>
                      <p role="status" className="text-[10px] text-emerald-400">Credentials verified. Select the bucket to associate with this account.</p>
                      <label className="block space-y-1">
                        <span className="text-[10px] font-black uppercase">Accessible bucket</span>
                        <select
                          aria-label="New Backblaze bucket"
                          value={newBackblazeBucketName}
                          onChange={(event) => setNewBackblazeBucketName(event.target.value)}
                          disabled={savingBackblazeConnection}
                          className="h-11 sm:h-9 w-full min-w-0 border px-2 text-base sm:text-xs"
                          style={{ backgroundColor: surface, borderColor: border }}
                        >
                          <option value="">Select bucket</option>
                          {newBackblazeBuckets.map((bucket) => {
                            const bucketName = bucket.bucketName || bucket.name || '';
                            return <option key={bucket.bucketId || bucket.id || bucketName} value={bucketName}>{bucketName}</option>;
                          })}
                        </select>
                      </label>
                      <button
                        type="button"
                        onClick={() => void saveNewBackblazeConnection()}
                        disabled={savingBackblazeConnection || !newBackblazeBucketName}
                        className="h-9 px-3 text-xs font-bold text-black disabled:opacity-50"
                        style={{ backgroundColor: accent }}
                      >
                        {savingBackblazeConnection ? 'Saving connection…' : 'Save account and use it'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
            {loadingStorage ? (
              <p className="flex items-center gap-2 text-[10px]" style={{ color: muted }}><Loader2 size={12} className="animate-spin" /> Loading storage connections…</p>
            ) : availableOptions.length === 0 ? (
              <p className="text-[10px]" style={{ color: muted }}>This application has not enabled a workspace storage provider.</p>
            ) : (
              <p className="text-[10px]" style={{ color: muted }}>Choose from the storage providers explicitly enabled by this application.</p>
            )}
          </div>

          {selectedOption.provider === 'google_drive' && unverifiedDriveConnection && !googleDriveConnection ? (
            <div role="status" className="space-y-2 border p-3 text-xs">
              <p>Google Drive account verification is required before browsing folders.</p>
              {canAuthorizeGoogleDrive && storageService.connectGoogleDrive && (
                <button
                  type="button"
                  onClick={() => void storageService.connectGoogleDrive?.(effectiveUserId)}
                  className="border px-3 py-1.5 text-xs font-bold"
                  style={{ borderColor: border }}
                >
                  Reconnect Google account
                </button>
              )}
            </div>
          ) : selectedOption.provider === 'google_drive' && (
            <GoogleDriveWorkspacePicker
              userId={effectiveUserId}
              connection={googleDriveConnection}
              connectGoogleDrive={canAuthorizeGoogleDrive ? storageService.connectGoogleDrive : undefined}
              {...(!canAuthorizeGoogleDrive && googleDriveCapability?.availabilityReason
                ? { availabilityReason: googleDriveCapability.availabilityReason }
                : {})}
              listGoogleDriveFolders={storageService.listGoogleDriveFolders ? browseGoogleDriveFolders : undefined}
              createGoogleDriveFolder={createGoogleDriveFolder}
              renameGoogleDriveFolder={renameGoogleDriveFolder}
              selectedFolder={googleDriveFolder}
              showAddAccountButton={false}
              onConnected={(connection) => {
                if (connection.provider !== 'google_drive') {
                  setError('The storage service returned a non-Google Drive connection.');
                  return;
                }
                if (!connection.id || connection.id === 'google_drive') {
                  setError('Kloks did not return an opaque Google Drive connection ID.');
                  return;
                }
                setConnectedDriveOption(connection as WorkspaceStorageOption);
                setSelectedStorageId(connection.id);
                if (storageServiceRef.current.listStorageConnections) {
                  setRefreshConnectionsVersion((version) => version + 1);
                }
                setGoogleDriveFolder(null);
                setError(null);
              }}
              onSelectFolder={setGoogleDriveFolder}
            />
          )}

          {selectedOption.provider === 'local_fs' && !hiddenFields.has('localFolderName') && (
            <label className="block space-y-1">
              <span className="text-[10px] font-black uppercase">Local Folder Name</span>
              <input
                aria-label="Local folder name"
                value={localFolderName}
                onChange={(event) => setLocalFolderName(event.target.value)}
                placeholder={name.trim() || 'Workspace folder'}
                className="h-11 sm:h-9 w-full min-w-0 border px-3 text-base sm:text-xs"
                style={{ backgroundColor: background, borderColor: border }}
              />
            </label>
          )}

          {!hiddenFields.has('canonicalFolderPreview') && (
          <div className="border p-3" style={{ borderColor: border, backgroundColor: background }}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase" style={{ color: accent }}>Canonical Workspace Folder</span>
              <span className="text-[9px] uppercase" style={{ color: muted }}>Ecosystem Standard</span>
            </div>
            <code className="mt-1 block truncate text-xs font-bold text-emerald-400">{folderPreview}</code>
          </div>
          )}
        </div>

        <div className="mt-4 sm:mt-5 flex flex-wrap justify-end gap-2 border-t pt-3" style={{ borderColor: border }}>
          <button type="button" onClick={onClose} disabled={submitting} className="h-10 sm:h-9 border px-3 text-xs" style={{ borderColor: border }}>Cancel</button>
          <button type="submit" disabled={submitting || loadingStorage || testingBackblazeCredentials || savingBackblazeConnection || !availableOptions.length || !name.trim()} className="h-10 sm:h-9 px-4 text-xs font-black uppercase text-black disabled:opacity-50" style={{ backgroundColor: accent }}>
            {submitting ? 'Creating…' : 'Create Workspace'}
          </button>
        </div>
      </form>
    </div>
  );
}
