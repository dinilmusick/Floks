import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Cloud,
  FolderOpen,
  HardDrive,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { defineFrnlComponent } from '@ultrst-armada/frnlts';
import { useFrnlComponent } from '@ultrst-armada/frnlts/react';
import { useFloksFrnlStore } from '../../frnl/store.js';
import { BaseButton } from '../base/BaseButton.js';
import { TilesMenu } from '../tiles/TilesMenu.js';
import { describeGoogleDriveError } from './GoogleDriveWorkspacePicker.js';
import {
  WorkspaceCreateDialog,
  type BackblazeBucket,
  type WorkspaceCreateInput,
  type WorkspaceStorageService,
  type WorkspaceCreateDialogVisibility,
  defaultWorkspaceStorageService,
  type WorkspaceStorageOption,
} from './WorkspaceCreateDialog.js';

export const WORKSPACE_TILES_MENU_REQUIRED_SERVICES = ['auth', 'workspace', 'storage'] as const;

export interface WorkspaceRecord {
  id: string;
  title: string;
  name?: string;
  description?: string;
  workspacePath?: string;
  storageProvider?: string;
  storageConnectionId?: string;
  b2BucketName?: string;
  localFolderName?: string;
  createdAt?: string | number;
  updatedAt?: string | number;
  metadata?: React.ReactNode;
}

export interface WorkspaceTilesMenuProps {
  workspaces: WorkspaceRecord[];
  userId?: string;
  currentUser?: { id: string; email: string; name?: string; username?: string } | null;
  storageOptions?: WorkspaceStorageOption[];
  visibility?: WorkspaceCreateDialogVisibility;
  activeWorkspaceId?: string | null;
  appName?: string;
  storageService?: WorkspaceStorageService;
  onSelectWorkspace: (workspace: WorkspaceRecord) => void;
  onCreateWorkspace: (input: WorkspaceCreateInput | any) => Promise<void> | void;
  onUpdateWorkspace?: (workspaceId: string, patch: { name: string; description?: string }) => Promise<void> | void;
  onDeleteWorkspace?: (workspaceId: string) => Promise<void> | void;
  onReconnectStorage?: (workspace: WorkspaceRecord) => Promise<void> | void;
  onLogout?: () => void;
  contained?: boolean;
  loading?: boolean;
  error?: string | null;
}

interface ConnectionHealth {
  status: 'checking' | 'ok' | 'error';
  error?: string;
}

const GOOGLE_DRIVE_OAUTH_MODE_KEY = 'ultrst:googleDriveOAuthMode';
const GOOGLE_DRIVE_OAUTH_WORKSPACE_KEY = 'ultrst:googleDriveOAuthWorkspaceId';

function readSessionValue(key: string): string | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function clearSessionValue(key: string): void {
  try {
    if (typeof window !== 'undefined') window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage restrictions.
  }
}

function formatWorkspaceCreatedDate(value?: string | number): string | null {
  if (value === undefined || value === null || value === '') return null;
  const date = typeof value === 'number' ? new Date(value) : new Date(String(value));
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function connectionKey(provider: string, connectionId?: string): string {
  return `${provider}:${connectionId || '__missing__'}`;
}

function providerShortLabel(provider?: string): string {
  if (provider === 'google_drive') return 'Google Drive';
  if (provider === 'backblaze_b2') return 'Backblaze B2';
  if (provider === 'local_fs' || !provider) return 'Local';
  return provider.replace(/[_-]+/g, ' ');
}

export const workspaceTilesMenuDefinition = defineFrnlComponent({
  name: 'workspaceTilesMenu',
  states: {
    idle: { name: 'idle', events: { select: { functionId: 'workspaceTilesMenu.idle.select' }, create: { functionId: 'workspaceTilesMenu.idle.create' }, logout: { functionId: 'workspaceTilesMenu.idle.logout' } }, visualParameters: {}, phases: { sustainPhase: { visualDefinition: { parameters: {} } } } },
    loading: { name: 'loading', events: {}, visualParameters: { opacity: 0.7 }, phases: { sustainPhase: { visualDefinition: { parameters: {} } } } },
    error: { name: 'error', events: {}, visualParameters: {}, phases: { sustainPhase: { visualDefinition: { parameters: {} } } } },
  },
});

export function WorkspaceTilesMenu({
  workspaces,
  userId,
  currentUser,
  storageOptions,
  visibility,
  activeWorkspaceId = null,
  appName = 'Workspaces',
  storageService = defaultWorkspaceStorageService,
  onSelectWorkspace,
  onCreateWorkspace,
  onUpdateWorkspace: _onUpdateWorkspace,
  onDeleteWorkspace,
  onReconnectStorage,
  onLogout,
  contained = true,
  loading = false,
  error = null,
}: WorkspaceTilesMenuProps) {
  const store = useFloksFrnlStore();
  const effectiveUserId = (userId && userId !== 'system' ? userId : currentUser?.id) || userId || 'system';
  const generated = useId().replace(/[:/]/g, '');
  const componentId = `workspaceTilesMenu.${generated}`;
  const storageServiceRef = useRef(storageService);
  storageServiceRef.current = storageService;

  const [creating, setCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [googleDriveConnectionId, setGoogleDriveConnectionId] = useState<string | undefined>();
  const [googleDriveErrorCode, setGoogleDriveErrorCode] = useState<string | undefined>();
  const [reconnectNotice, setReconnectNotice] = useState<string | null>(null);
  const [reconnectError, setReconnectError] = useState<string | null>(null);
  const [reconnectingWorkspaceId, setReconnectingWorkspaceId] = useState<string | null>(null);
  const [healthByConnection, setHealthByConnection] = useState<Record<string, ConnectionHealth>>({});
  const [healthCheckVersion, setHealthCheckVersion] = useState(0);

  // Backblaze inline reconnect dialog state
  const [b2ReconnectTarget, setB2ReconnectTarget] = useState<WorkspaceRecord | null>(null);
  const [b2KeyId, setB2KeyId] = useState('');
  const [b2ApplicationKey, setB2ApplicationKey] = useState('');
  const [b2Buckets, setB2Buckets] = useState<BackblazeBucket[]>([]);
  const [b2BucketName, setB2BucketName] = useState('');
  const [b2Tested, setB2Tested] = useState(false);
  const [b2Testing, setB2Testing] = useState(false);
  const [b2Saving, setB2Saving] = useState(false);
  const [b2ModalError, setB2ModalError] = useState<string | null>(null);

  // Local tile ordering persisted per app + user
  const orderStorageKey = `ultrst:workspaceOrder:${appName}:${effectiveUserId}`;
  const [orderedIds, setOrderedIds] = useState<string[]>(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem(orderStorageKey) : null;
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem(orderStorageKey) : null;
      const parsed = raw ? JSON.parse(raw) : [];
      setOrderedIds(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []);
    } catch {
      setOrderedIds([]);
    }
  }, [orderStorageKey]);

  const orderedWorkspaces = useMemo(() => {
    if (!orderedIds.length) return workspaces;
    const rank = new Map(orderedIds.map((id, index) => [id, index]));
    return [...workspaces].sort((a, b) => {
      const ra = rank.get(a.id);
      const rb = rank.get(b.id);
      if (ra !== undefined && rb !== undefined) return ra - rb;
      if (ra !== undefined) return -1;
      if (rb !== undefined) return 1;
      return 0;
    });
  }, [workspaces, orderedIds]);

  const handleReorderWorkspaces = useCallback((nextTiles: WorkspaceRecord[]) => {
    const nextIds = nextTiles.map((tile) => tile.id);
    setOrderedIds(nextIds);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(orderStorageKey, JSON.stringify(nextIds));
      }
    } catch {
      // Ignore storage restrictions.
    }
  }, [orderStorageKey]);

  // Handle Google Drive OAuth callback without reopening Create Workspace dialog on reconnect.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const connected = url.searchParams.get('googleDriveConnected') === '1';
    const failed = url.searchParams.get('googleDriveError') === '1';
    const connectionId = url.searchParams.get('googleDriveConnectionId') || undefined;
    const rawErrorCode = url.searchParams.get('googleDriveErrorCode');
    const urlMode = url.searchParams.get('googleDriveMode');
    const sessionMode = readSessionValue(GOOGLE_DRIVE_OAUTH_MODE_KEY);
    const isReconnect = urlMode === 'reconnect' || sessionMode === 'reconnect';
    const errorCode = rawErrorCode && /^[A-Za-z0-9_:-]{1,80}$/.test(rawErrorCode)
      ? rawErrorCode
      : 'GOOGLE_DRIVE_AUTH_FAILED';

    if (connected || failed) {
      clearSessionValue(GOOGLE_DRIVE_OAUTH_MODE_KEY);
      clearSessionValue(GOOGLE_DRIVE_OAUTH_WORKSPACE_KEY);
      url.searchParams.delete('googleDriveConnected');
      url.searchParams.delete('googleDriveError');
      url.searchParams.delete('googleDriveConnectionId');
      url.searchParams.delete('googleDriveErrorCode');
      url.searchParams.delete('googleDriveMode');
      url.searchParams.delete('googleDriveWorkspaceId');
      window.history.replaceState(window.history.state, '', url.toString());

      if (isReconnect) {
        setCreating(false);
        setGoogleDriveConnectionId(undefined);
        setGoogleDriveErrorCode(undefined);
        if (connected) {
          setReconnectError(null);
          setReconnectNotice('Google Drive reconnected.');
          setHealthCheckVersion((v) => v + 1);
        } else {
          setReconnectNotice(null);
          setReconnectError(describeGoogleDriveError({ code: errorCode }));
        }
      } else {
        setCreating(true);
        setGoogleDriveConnectionId(connected ? connectionId : undefined);
        setGoogleDriveErrorCode(
          failed
            ? errorCode
            : connected && !connectionId
              ? 'GOOGLE_DRIVE_MISSING_CONNECTION'
              : undefined,
        );
      }
    }
  }, []);

  // A callback ID must not survive a principal switch or a later dialog session.
  const [callbackOwner, setCallbackOwner] = useState(effectiveUserId);
  useEffect(() => {
    if (callbackOwner === effectiveUserId) return;
    setCallbackOwner(effectiveUserId);
    setGoogleDriveConnectionId(undefined);
    setGoogleDriveErrorCode(undefined);
    setCreating(false);
    setConfirmDeleteId(null);
    setDeletingId(null);
    setDeleteError(null);
    setReconnectNotice(null);
    setReconnectError(null);
    setHealthByConnection({});
  }, [callbackOwner, effectiveUserId]);

  // Probe cloud storage connections for visible workspaces so OAuth expiration
  // or credential errors surface directly on each affected workspace tile.
  const cloudTargets = useMemo(() => {
    const seen = new Map<string, { provider: string; connectionId?: string }>();
    for (const ws of workspaces) {
      const provider = String(ws.storageProvider || '').toLowerCase();
      if (provider !== 'google_drive' && provider !== 'backblaze_b2') continue;
      const key = connectionKey(provider, ws.storageConnectionId);
      if (!seen.has(key)) {
        seen.set(key, { provider, connectionId: ws.storageConnectionId });
      }
    }
    return [...seen.entries()].map(([key, value]) => ({ key, ...value }));
  }, [workspaces]);

  const cloudTargetsSignature = useMemo(
    () => cloudTargets.map((item) => item.key).sort().join('|'),
    [cloudTargets],
  );

  useEffect(() => {
    if (loading || cloudTargets.length === 0) return;
    const svc = storageServiceRef.current;
    const canCheckGoogle = Boolean(svc.testGoogleDriveConnection || svc.getGoogleDriveAccountIdentity);
    const canCheckBackblaze = Boolean(svc.testBackblazeConnection);
    if (!canCheckGoogle && !canCheckBackblaze) return;

    let active = true;
    const initial: Record<string, ConnectionHealth> = {};
    for (const target of cloudTargets) {
      if (target.provider === 'google_drive' && !canCheckGoogle) continue;
      if (target.provider === 'backblaze_b2' && !canCheckBackblaze) continue;
      if (!target.connectionId) {
        initial[target.key] = {
          status: 'error',
          error: target.provider === 'google_drive'
            ? 'Google Drive connection is missing. Reconnect your Google account.'
            : 'Backblaze B2 connection is missing. Reconnect your Backblaze account.',
        };
      } else {
        initial[target.key] = { status: 'checking' };
      }
    }
    if (Object.keys(initial).length === 0) return;
    setHealthByConnection((prev) => ({ ...prev, ...initial }));

    const runChecks = async () => {
      await Promise.all(cloudTargets.map(async (target) => {
        if (!target.connectionId) return;
        if (target.provider === 'google_drive') {
          if (!canCheckGoogle) return;
          try {
            if (svc.testGoogleDriveConnection) {
              const res = await svc.testGoogleDriveConnection(effectiveUserId, target.connectionId);
              if (!active) return;
              setHealthByConnection((prev) => ({
                ...prev,
                [target.key]: res.ok
                  ? { status: 'ok' }
                  : { status: 'error', error: res.error || 'Your Google Drive authorization has expired. Reconnect your Google account.' },
              }));
            } else if (svc.getGoogleDriveAccountIdentity) {
              await svc.getGoogleDriveAccountIdentity(effectiveUserId, target.connectionId);
              if (!active) return;
              setHealthByConnection((prev) => ({ ...prev, [target.key]: { status: 'ok' } }));
            }
          } catch (reason) {
            if (!active) return;
            setHealthByConnection((prev) => ({
              ...prev,
              [target.key]: { status: 'error', error: describeGoogleDriveError(reason) },
            }));
          }
        } else if (target.provider === 'backblaze_b2') {
          if (!canCheckBackblaze || !svc.testBackblazeConnection) return;
          try {
            const res = await svc.testBackblazeConnection(effectiveUserId, target.connectionId);
            if (!active) return;
            setHealthByConnection((prev) => ({
              ...prev,
              [target.key]: res.ok
                ? { status: 'ok' }
                : { status: 'error', error: res.error || 'Backblaze B2 connection failed. Reconnect your Backblaze account.' },
            }));
          } catch (reason) {
            if (!active) return;
            setHealthByConnection((prev) => ({
              ...prev,
              [target.key]: {
                status: 'error',
                error: reason instanceof Error && reason.message
                  ? reason.message
                  : 'Backblaze B2 connection failed. Reconnect your Backblaze account.',
              },
            }));
          }
        }
      }));
    };

    void runChecks();
    return () => { active = false; };
  }, [loading, cloudTargetsSignature, effectiveUserId, healthCheckVersion]);

  const handleReconnectWorkspace = async (ws: WorkspaceRecord) => {
    setReconnectError(null);
    setReconnectNotice(null);
    if (onReconnectStorage) {
      setReconnectingWorkspaceId(ws.id);
      try {
        await onReconnectStorage(ws);
        setHealthCheckVersion((v) => v + 1);
      } catch (reason) {
        setReconnectError(reason instanceof Error ? reason.message : 'Unable to reconnect workspace storage.');
      } finally {
        setReconnectingWorkspaceId(null);
      }
      return;
    }

    if (ws.storageProvider === 'google_drive') {
      if (!storageService.connectGoogleDrive) {
        setReconnectError('Google Drive reconnection is not configured for this application.');
        return;
      }
      setReconnectingWorkspaceId(ws.id);
      try {
        await storageService.connectGoogleDrive(effectiveUserId, { mode: 'reconnect', workspaceId: ws.id });
      } catch (reason) {
        setReconnectError(describeGoogleDriveError(reason));
        setReconnectingWorkspaceId(null);
      }
      return;
    }

    if (ws.storageProvider === 'backblaze_b2') {
      setB2ReconnectTarget(ws);
      setB2KeyId('');
      setB2ApplicationKey('');
      setB2Buckets([]);
      setB2BucketName(ws.b2BucketName || '');
      setB2Tested(false);
      setB2ModalError(null);
    }
  };

  const handleTestBackblazeReconnect = async () => {
    if (!storageService.testBackblazeCredentials) {
      setB2ModalError('Backblaze credential validation is not configured.');
      return;
    }
    if (!b2KeyId.trim() || !b2ApplicationKey.trim()) {
      setB2ModalError('Enter both Backblaze Key ID and Application Key.');
      return;
    }
    setB2Testing(true);
    setB2ModalError(null);
    setB2Tested(false);
    try {
      const result = await storageService.testBackblazeCredentials({
        keyId: b2KeyId.trim(),
        applicationKey: b2ApplicationKey.trim(),
      });
      if (!result.success) {
        throw new Error(result.error || 'Backblaze credentials could not be validated.');
      }
      const buckets = Array.isArray(result.buckets) ? result.buckets : [];
      if (buckets.length === 0) {
        throw new Error('Credentials are valid, but no accessible buckets were found.');
      }
      setB2Buckets(buckets);
      setB2Tested(true);
      const preferred = b2ReconnectTarget?.b2BucketName;
      const matching = preferred
        ? buckets.find((b) => (b.bucketName || b.name) === preferred)
        : undefined;
      setB2BucketName(
        matching
          ? String(matching.bucketName || matching.name)
          : buckets.length === 1
            ? String(buckets[0].bucketName || buckets[0].name || '')
            : '',
      );
    } catch (reason) {
      setB2ModalError(reason instanceof Error ? reason.message : 'Backblaze credential validation failed.');
    } finally {
      setB2Testing(false);
    }
  };

  const handleSaveBackblazeReconnect = async () => {
    if (!storageService.createBackblazeConnection || !b2ReconnectTarget) {
      setB2ModalError('Backblaze reconnection is not configured.');
      return;
    }
    if (!b2Tested || !b2BucketName) {
      setB2ModalError('Test credentials and select a bucket before saving.');
      return;
    }
    setB2Saving(true);
    setB2ModalError(null);
    try {
      await storageService.createBackblazeConnection(effectiveUserId, {
        label: `Backblaze B2 — ${b2BucketName}`,
        keyId: b2KeyId.trim(),
        applicationKey: b2ApplicationKey.trim(),
        bucketName: b2BucketName,
      });
      setB2ReconnectTarget(null);
      setReconnectNotice('Backblaze B2 reconnected.');
      setHealthCheckVersion((v) => v + 1);
    } catch (reason) {
      setB2ModalError(reason instanceof Error ? reason.message : 'Failed to save Backblaze connection.');
    } finally {
      setB2Saving(false);
    }
  };

  const handleDeleteWorkspace = async (workspaceId: string) => {
    if (!onDeleteWorkspace || deletingId) return;
    setDeletingId(workspaceId);
    setDeleteError(null);
    try {
      await onDeleteWorkspace(workspaceId);
      setConfirmDeleteId(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Failed to delete workspace.');
    } finally {
      setDeletingId(null);
    }
  };

  const combinedError = error ?? deleteError ?? reconnectError;
  const handlers = useMemo(() => ({
    'workspaceTilesMenu.idle.select': (value: unknown) => onSelectWorkspace(value as WorkspaceRecord),
    'workspaceTilesMenu.idle.create': () => setCreating(true),
    'workspaceTilesMenu.idle.logout': () => onLogout?.(),
  }), [onLogout, onSelectWorkspace]);
  const frnl = useFrnlComponent({
    id: componentId,
    definition: workspaceTilesMenuDefinition,
    store,
    state: combinedError ? 'error' : loading ? 'loading' : 'idle',
    properties: { activeWorkspaceId, workspaceCount: workspaces.length },
    handlers,
  });

  const surface = 'var(--skipo-surface, var(--color-surface, #1e1e24))';
  const background = 'var(--skipo-bg, var(--color-bg, #121116))';
  const border = 'var(--skipo-border-color, var(--color-border, #383838))';
  const accent = 'var(--skipo-accent, var(--color-accent, #d4af37))';

  return (
    <section
      id={componentId}
      data-frnl-component="workspaceTilesMenu"
      data-frnl-state={frnl.state}
      className={
        contained
          ? 'w-full max-w-5xl mx-auto px-3 py-4 sm:px-6 sm:py-6 md:px-8 md:py-8 box-border space-y-4 overflow-x-hidden'
          : 'w-full space-y-4 overflow-x-hidden'
      }
    >
      {onLogout && (
        <div className="flex justify-end gap-2">
          <BaseButton
            type="button"
            variant="danger"
            size="md"
            onClick={() => frnl.events.logout(undefined)}
            label="Logout"
            icon={<LogOut size={18} strokeWidth={2.4} />}
          />
        </div>
      )}

      {reconnectNotice && (
        <div role="status" className="border border-emerald-500/60 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300 flex items-center justify-between gap-2">
          <span>{reconnectNotice}</span>
          <BaseButton
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setReconnectNotice(null)}
            label="Dismiss"
            icon={<X size={16} strokeWidth={2.4} />}
          />
        </div>
      )}

      <TilesMenu
        id={componentId + '.tiles'}
        title="Workspaces"
        subtitle="Workspace isolation and storage selection."
        tiles={orderedWorkspaces}
        loading={loading}
        error={combinedError}
        createLabel="NEW WORKSPACE"
        draggable
        onReorder={handleReorderWorkspaces}
        gridClassName="grid grid-cols-1 md:grid-cols-2 gap-4"
        tileClassName="p-0 overflow-hidden"
        onSelect={(ws) => frnl.events.select(ws)}
        onCreate={() => frnl.events.create(undefined)}
        renderTile={(ws, selected) => {
          const isConfirming = confirmDeleteId === ws.id;
          const isDeleting = deletingId === ws.id;
          const displayName = ws.title || ws.name || 'Workspace';
          const provider = String(ws.storageProvider || 'local_fs').toLowerCase();
          const health = (provider === 'google_drive' || provider === 'backblaze_b2')
            ? healthByConnection[connectionKey(provider, ws.storageConnectionId)]
            : undefined;
          const hasError = health?.status === 'error';
          const isChecking = health?.status === 'checking';
          const isReconnecting = reconnectingWorkspaceId === ws.id;
          const createdDate = formatWorkspaceCreatedDate(ws.createdAt);
          const isSelected = selected || ws.id === activeWorkspaceId;

          return (
            <div className="flex flex-row items-stretch min-h-[128px] w-full">
              {/* Left icon pane (~1/3 width) */}
              <div
                className={`w-1/3 min-w-[80px] sm:min-w-[96px] max-w-[140px] shrink-0 flex flex-col items-center justify-center gap-2 p-3 border-r transition-colors ${
                  hasError
                    ? 'bg-red-500/10 border-red-500/40 text-red-300'
                    : isSelected
                      ? 'bg-[var(--skipo-accent)]/10 border-[var(--skipo-border-color)] text-[var(--skipo-accent)]'
                      : 'bg-[var(--skipo-bg,#0b0e17)]/60 border-[var(--skipo-border-color)] text-[var(--skipo-text-muted)]'
                }`}
              >
                <div className="relative flex items-center justify-center">
                  {provider === 'google_drive' || provider === 'backblaze_b2'
                    ? <Cloud size={34} strokeWidth={1.75} />
                    : <HardDrive size={34} strokeWidth={1.75} />}
                  {hasError && (
                    <AlertTriangle
                      size={14}
                      className="absolute -top-1 -right-2 text-red-400"
                      aria-hidden="true"
                    />
                  )}
                </div>
                <span className="text-[9px] font-bold uppercase tracking-wider text-center leading-tight opacity-85 truncate max-w-full">
                  {providerShortLabel(provider)}
                </span>
              </div>

              {/* Right details & reconnect pane */}
              <div className="flex-1 min-w-0 p-3.5 flex flex-col justify-between gap-2">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-black uppercase tracking-wide truncate" title={displayName}>
                      {displayName}
                    </span>
                    {onDeleteWorkspace && (
                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        {isConfirming ? (
                          <>
                            <BaseButton
                              type="button"
                              variant="danger"
                              size="sm"
                              disabled={isDeleting}
                              loading={isDeleting}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteWorkspace(ws.id);
                              }}
                              label={isDeleting ? 'Deleting workspace...' : `Confirm delete ${displayName}`}
                              icon={<Check size={16} strokeWidth={2.5} />}
                            />
                            <BaseButton
                              type="button"
                              variant="secondary"
                              size="sm"
                              disabled={isDeleting}
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteId(null);
                              }}
                              label="Cancel delete"
                              icon={<X size={16} strokeWidth={2.5} />}
                            />
                          </>
                        ) : (
                          <BaseButton
                            type="button"
                            variant="ghost"
                            size="sm"
                            label={`Delete workspace ${displayName}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteError(null);
                              setConfirmDeleteId(ws.id);
                            }}
                            icon={<Trash2 size={16} strokeWidth={2.3} />}
                            className="text-[var(--skipo-text-muted)] hover:text-red-400"
                          />
                        )}
                      </div>
                    )}
                  </div>

                  {createdDate && (
                    <div className="mt-1 flex items-center gap-1.5 text-[10px] text-[var(--skipo-text-muted)]">
                      <Calendar size={11} className="shrink-0 opacity-75" />
                      <span className="truncate">Created {createdDate}</span>
                    </div>
                  )}

                  {!hasError && ws.description && (
                    <p className="mt-1.5 text-[11px] text-[var(--skipo-text-muted)] line-clamp-2 break-words">
                      {ws.description}
                    </p>
                  )}
                </div>

                {hasError ? (
                  <div
                    className="mt-1 space-y-2 border-t border-red-500/30 pt-2"
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <p role="alert" className="text-[10px] leading-snug text-red-300 break-words">
                      {health?.error || 'Storage connection requires reconnection.'}
                    </p>
                    <BaseButton
                      type="button"
                      variant="danger"
                      size="sm"
                      disabled={isReconnecting}
                      loading={isReconnecting}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleReconnectWorkspace(ws);
                      }}
                      label={
                        isReconnecting
                          ? 'Reconnecting...'
                          : provider === 'google_drive'
                            ? 'Reconnect Google Drive'
                            : 'Reconnect Backblaze'
                      }
                      icon={<RefreshCw size={16} strokeWidth={2.4} />}
                    />
                  </div>
                ) : (
                  <div
                    className={`mt-1 flex items-center justify-between gap-2 text-[10px] ${
                      isSelected ? 'text-[var(--skipo-accent)]' : 'text-[var(--skipo-text-muted)]'
                    }`}
                  >
                    <span className="flex items-center gap-1 min-w-0 truncate">
                      <FolderOpen size={11} className="shrink-0" />
                      <span className="truncate">{ws.workspacePath ?? ws.b2BucketName ?? ws.localFolderName ?? ws.id}</span>
                    </span>
                    {isChecking && (
                      <span className="shrink-0 inline-flex items-center gap-1 text-[9px] opacity-70">
                        <Loader2 size={10} className="animate-spin" /> Checking
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        }}
      />

      {b2ReconnectTarget && (
        <div
          className="fixed inset-0 z-[70] box-border flex items-center justify-center overflow-y-auto overscroll-contain bg-black/75 p-2 sm:p-4 backdrop-blur-sm"
          role="presentation"
        >
          <div
            role="dialog"
            aria-label="Reconnect Backblaze B2"
            className="box-border w-full max-w-md max-h-[calc(100dvh-1rem)] sm:max-h-[90dvh] overflow-y-auto overflow-x-hidden border-2 p-3.5 sm:p-5 font-mono space-y-3"
            style={{ backgroundColor: surface, borderColor: border }}
          >
            <div className="flex items-center justify-between border-b pb-2.5" style={{ borderColor: border }}>
              <div>
                <h2 className="text-xs font-black uppercase">Reconnect Backblaze B2</h2>
                <p className="text-[10px] opacity-70 mt-0.5 truncate">
                  {b2ReconnectTarget.title || b2ReconnectTarget.name}
                </p>
              </div>
              <Cloud size={16} style={{ color: accent }} />
            </div>

            {b2ModalError && (
              <div role="alert" className="border border-red-500/70 bg-red-500/10 p-2 text-xs text-red-300">
                {b2ModalError}
              </div>
            )}

            <label className="block space-y-1">
              <span className="text-[10px] font-black uppercase">B2 Key ID</span>
              <input
                aria-label="Backblaze reconnect Key ID"
                autoComplete="off"
                value={b2KeyId}
                onChange={(e) => { setB2KeyId(e.target.value); setB2Tested(false); }}
                className="h-11 sm:h-9 w-full min-w-0 border px-3 text-base sm:text-xs"
                style={{ backgroundColor: background, borderColor: border }}
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[10px] font-black uppercase">Application Key</span>
              <input
                aria-label="Backblaze reconnect Application Key"
                type="password"
                autoComplete="new-password"
                value={b2ApplicationKey}
                onChange={(e) => { setB2ApplicationKey(e.target.value); setB2Tested(false); }}
                className="h-11 sm:h-9 w-full min-w-0 border px-3 text-base sm:text-xs"
                style={{ backgroundColor: background, borderColor: border }}
              />
            </label>

            <BaseButton
              type="button"
              variant="secondary"
              size="md"
              disabled={b2Testing || b2Saving || !b2KeyId.trim() || !b2ApplicationKey.trim()}
              loading={b2Testing}
              onClick={() => void handleTestBackblazeReconnect()}
              label={b2Testing ? 'Testing credentials…' : 'Test B2 credentials'}
              icon={<ShieldCheck size={18} strokeWidth={2.4} />}
            />

            {b2Tested && (
              <label className="block space-y-1">
                <span className="text-[10px] font-black uppercase">Accessible Bucket</span>
                <select
                  aria-label="Backblaze reconnect bucket"
                  value={b2BucketName}
                  onChange={(e) => setB2BucketName(e.target.value)}
                  disabled={b2Saving}
                  className="h-11 sm:h-9 w-full min-w-0 border px-2 text-base sm:text-xs"
                  style={{ backgroundColor: background, borderColor: border }}
                >
                  <option value="">Select bucket</option>
                  {b2Buckets.map((bucket) => {
                    const name = bucket.bucketName || bucket.name || '';
                    return <option key={bucket.bucketId || bucket.id || name} value={name}>{name}</option>;
                  })}
                </select>
              </label>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t pt-3" style={{ borderColor: border }}>
              <BaseButton
                type="button"
                variant="secondary"
                size="md"
                disabled={b2Testing || b2Saving}
                onClick={() => setB2ReconnectTarget(null)}
                label="Cancel"
                icon={<X size={18} strokeWidth={2.4} />}
              />
              <BaseButton
                type="button"
                variant="accent"
                size="md"
                disabled={b2Saving || !b2Tested || !b2BucketName}
                loading={b2Saving}
                onClick={() => void handleSaveBackblazeReconnect()}
                label={b2Saving ? 'Saving…' : 'Reconnect'}
                icon={<Check size={18} strokeWidth={2.5} />}
              />
            </div>
          </div>
        </div>
      )}

      <WorkspaceCreateDialog
        open={creating}
        userId={effectiveUserId}
        currentUser={currentUser}
        appName={appName}
        storageOptions={storageOptions}
        storageService={storageService}
        visibility={visibility}
        googleDriveConnectionId={googleDriveConnectionId}
        googleDriveErrorCode={googleDriveErrorCode}
        onClose={() => {
          setCreating(false);
          setGoogleDriveConnectionId(undefined);
          setGoogleDriveErrorCode(undefined);
        }}
        onSubmit={onCreateWorkspace}
      />
    </section>
  );
}
