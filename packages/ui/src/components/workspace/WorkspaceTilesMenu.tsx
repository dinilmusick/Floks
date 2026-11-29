import React, { useEffect, useId, useMemo, useState } from 'react';
import { FolderOpen, HardDrive, Cloud, LogOut, Trash2 } from 'lucide-react';
import { defineFrnlComponent } from '@ultrst-armada/frnlts';
import { useFrnlComponent } from '@ultrst-armada/frnlts/react';
import { useFloksFrnlStore } from '../../frnl/store.js';
import { TilesMenu } from '../tiles/TilesMenu.js';
import {
  WorkspaceCreateDialog,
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
  onLogout?: () => void;
  loading?: boolean;
  error?: string | null;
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
  onLogout,
  loading = false,
  error = null,
}: WorkspaceTilesMenuProps) {
  const store = useFloksFrnlStore();
  const effectiveUserId = (userId && userId !== 'system' ? userId : currentUser?.id) || userId || 'system';
  const generated = useId().replace(/[:/]/g, '');
  const componentId = `workspaceTilesMenu.${generated}`;
  const [creating, setCreating] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [googleDriveConnectionId, setGoogleDriveConnectionId] = useState<string | undefined>();
  const [googleDriveErrorCode, setGoogleDriveErrorCode] = useState<string | undefined>();
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const connected = url.searchParams.get('googleDriveConnected') === '1';
    const failed = url.searchParams.get('googleDriveError') === '1';
    const connectionId = url.searchParams.get('googleDriveConnectionId') || undefined;
    const rawErrorCode = url.searchParams.get('googleDriveErrorCode');
    const errorCode = rawErrorCode && /^[A-Za-z0-9_:-]{1,80}$/.test(rawErrorCode)
      ? rawErrorCode : 'GOOGLE_DRIVE_AUTH_FAILED';
    if (connected || failed) {
      setCreating(true);
      setGoogleDriveConnectionId(connected ? connectionId : undefined);
      setGoogleDriveErrorCode(failed ? errorCode : connected && !connectionId ? 'GOOGLE_DRIVE_MISSING_CONNECTION' : undefined);
      url.searchParams.delete('googleDriveConnected');
      url.searchParams.delete('googleDriveError');
      url.searchParams.delete('googleDriveConnectionId');
      url.searchParams.delete('googleDriveErrorCode');
      window.history.replaceState(window.history.state, '', url.toString());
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
  }, [callbackOwner, effectiveUserId]);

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

  const combinedError = error ?? deleteError;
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

  return (
    <section id={componentId} data-frnl-component="workspaceTilesMenu" data-frnl-state={frnl.state} className="space-y-3">
      <div className="flex justify-end gap-2">
        {onLogout && <button type="button" onClick={() => frnl.events.logout(undefined)} className="h-8 px-3 border border-red-500/60 text-red-300 text-[10px] font-black flex items-center gap-1"><LogOut size={12} /> LOGOUT</button>}
      </div>
      <TilesMenu
        id={componentId + '.tiles'}
        title="Workspaces"
        subtitle="Workspace isolation and storage selection."
        tiles={workspaces}
        loading={loading}
        error={combinedError}
        createLabel="NEW WORKSPACE"
        onSelect={(ws) => frnl.events.select(ws)}
        onCreate={() => frnl.events.create(undefined)}
        renderTile={(ws, selected) => {
          const isConfirming = confirmDeleteId === ws.id;
          const isDeleting = deletingId === ws.id;
          const displayName = ws.title || ws.name || 'Workspace';
          return (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-black uppercase min-w-0">
                  {ws.storageProvider === 'backblaze_b2' ? <Cloud size={14} className="shrink-0" /> : <HardDrive size={14} className="shrink-0" />}
                  <span className="truncate">{displayName}</span>
                </div>
                {onDeleteWorkspace && (
                  <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteWorkspace(ws.id);
                          }}
                          className="h-6 px-2 border border-red-500/70 bg-red-500/20 text-red-200 text-[9px] font-black uppercase disabled:opacity-50"
                        >
                          {isDeleting ? '...' : 'DELETE'}
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(null);
                          }}
                          className="h-6 px-2 border border-[var(--skipo-border-color)] text-[var(--skipo-text-muted)] text-[9px] font-black uppercase disabled:opacity-50"
                        >
                          CANCEL
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Delete workspace ${displayName}`}
                        title="Delete workspace"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteError(null);
                          setConfirmDeleteId(ws.id);
                        }}
                        className="p-1 text-[var(--skipo-text-muted)] hover:text-red-400 transition-colors"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                )}
              </div>
              <p className="mt-2 text-[11px] text-[var(--skipo-text-muted)]">{ws.description}</p>
              <div className={`mt-2 text-[10px] ${selected || ws.id === activeWorkspaceId ? 'text-[var(--skipo-accent)]' : 'text-[var(--skipo-text-muted)]'}`}><FolderOpen size={11} className="inline mr-1" />{ws.workspacePath ?? ws.b2BucketName ?? ws.localFolderName ?? ws.id}</div>
            </>
          );
        }}
      />
      <WorkspaceCreateDialog open={creating} userId={effectiveUserId} currentUser={currentUser} appName={appName} storageOptions={storageOptions} storageService={storageService} visibility={visibility} googleDriveConnectionId={googleDriveConnectionId} googleDriveErrorCode={googleDriveErrorCode} onClose={() => { setCreating(false); setGoogleDriveConnectionId(undefined); setGoogleDriveErrorCode(undefined); }} onSubmit={onCreateWorkspace} />
    </section>
  );
}
