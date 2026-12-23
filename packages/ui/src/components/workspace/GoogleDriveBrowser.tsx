import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Folder, FolderPlus, Pencil, RefreshCw, X } from 'lucide-react';

export interface GoogleDriveConnection {
  id: string;
  provider?: string;
  label?: string;
  name?: string;
  googleEmail?: string;
}

export interface GoogleDriveFolder {
  id: string;
  name: string;
  mimeType?: string;
}

export interface GoogleDriveBrowserProps {
  userId: string;
  connection?: GoogleDriveConnection;
  connectGoogleDrive?: (userId: string) => Promise<GoogleDriveConnection | void>;
  /** Why the backend disabled Drive authorization, when connectGoogleDrive is absent. */
  availabilityReason?: string;
  listGoogleDriveFolders?: (connectionId: string, parentFolderId?: string, userId?: string) => Promise<GoogleDriveFolder[]>;
  createGoogleDriveFolder?: (connectionId: string, name: string, parentFolderId?: string, userId?: string) => Promise<GoogleDriveFolder>;
  renameGoogleDriveFolder?: (connectionId: string, folderId: string, newName: string, userId?: string) => Promise<GoogleDriveFolder>;
  onConnected?: (connection: GoogleDriveConnection) => void;
  onSelectFolder?: (folder: GoogleDriveFolder) => void;
  onFolderCreated?: (folder: GoogleDriveFolder) => void;
  onFolderRenamed?: (folder: GoogleDriveFolder) => void;
  selectedFolder?: GoogleDriveFolder | null;
  showAddAccountButton?: boolean;
  selectButtonLabel?: string;
  useCurrentFolderLabel?: string;
  selectionLabel?: string;
  rootLabel?: string;
}

interface FolderPathEntry {
  id: string;
  name: string;
}

function getErrorCode(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const candidate = error as { code?: unknown; status?: unknown; response?: { status?: unknown } };
  if (typeof candidate.code === 'string') return candidate.code.toUpperCase();
  if ((error as { name?: unknown }).name === 'AbortError') return 'GOOGLE_DRIVE_CANCELLED';
  const status = candidate.status ?? candidate.response?.status;
  return status === 401 ? 'GOOGLE_DRIVE_AUTH_EXPIRED' : status === 403 ? 'GOOGLE_DRIVE_ACCESS_DENIED' : status === 404 ? 'GOOGLE_DRIVE_CONNECTION_REVOKED' : status === 429 ? 'SERVICE_UNAVAILABLE' : '';
}

export function describeGoogleDriveError(error: unknown): string {
  const reason = (error as { reason?: unknown } | null)?.reason;
  if (reason === 'accessNotConfigured' || reason === 'SERVICE_DISABLED') {
    return 'Google Drive could not verify the authorized account. Enable the Google Drive API for the Google Cloud project, then retry authorization.';
  }
  const rawMessage = error instanceof Error ? error.message : (typeof (error as { message?: unknown } | null)?.message === 'string' ? String((error as { message?: unknown }).message) : '');
  const code = getErrorCode(error);
  if (/invalid_grant/i.test(rawMessage)) {
    return 'Google Drive access was revoked or the saved token expired. Reconnect your Google account.';
  }
  if (code.includes('CANCEL') || code === 'ACCESS_DENIED' || code === 'OAUTH_ACCESS_DENIED') {
    return 'Google Drive authorization was cancelled or declined. No connection was added.';
  }
  if (code.includes('REVOKED') || code === 'INVALID_GRANT' || code.includes('CONNECTION_NOT_FOUND')
    || code.includes('RECONNECT_REQUIRED') || code.includes('CREDENTIALS_MISSING') || code.includes('CREDENTIALS_INVALID')) {
    return 'Google Drive access was revoked or the connection was removed. Reconnect your Google account.';
  }
  if (code.includes('IDENTITY_MISMATCH')) {
    return 'Google Drive returned a different account than the saved connection. Reconnect the correct Google account.';
  }
  if (code.includes('MISSING_CONNECTION') || code.includes('AUTH_FAILED')) {
    return 'Google Drive authorization did not return a usable connection. Retry authorization.';
  }
  if (code.includes('TOKEN_EXCHANGE') || code.includes('TOKEN_REQUEST_FAILED')) {
    return 'Google rejected the Drive authorization exchange. Retry authorization; if it persists, verify the Google OAuth client credentials of the ecosystem broker.';
  }
  if (code.includes('PROFILE')) {
    return 'Google Drive could not verify the authorized account. Enable the Google Drive API for the Google Cloud project, then retry authorization.';
  }
  if (code.includes('PERSIST')) {
    return 'Google Drive was authorized, but the connection could not be stored. Retry authorization.';
  }
  if (code.includes('EXPIRED') || code === 'UNAUTHENTICATED' || code.endsWith('HTTP_401')) {
    return 'Your Google Drive authorization has expired. Reconnect your Google account to continue.';
  }
  if (code.includes('DRIVE_API_DISABLED')) {
    return 'Google Drive could not verify the authorized account. Enable the Google Drive API for the Google Cloud project, then retry authorization.';
  }
  if (code.includes('DENIED') || code.includes('FORBIDDEN') || code.endsWith('HTTP_403')) {
    return 'Google Drive access was not granted. Authorize Drive access and try again.';
  }
  if (code.includes('UNAVAILABLE') || code.includes('SERVICE_UNAVAILABLE') || code.includes('RETRY')) {
    return 'Google Drive is currently unavailable. Check Drive access and try again.';
  }
  if (error instanceof Error && error.message) return error.message;
  return 'Unable to access Google Drive. Please try again.';
}

/**
 * Reusable Google Drive browser module for any Floks-powered application.
 *
 * Supports account connection, hierarchical folder browsing with breadcrumbs,
 * folder selection, creating new folders, and renaming folders while keeping
 * OAuth tokens and credentials strictly on the server.
 */
export function GoogleDriveBrowser({
  userId,
  connection,
  connectGoogleDrive,
  availabilityReason,
  listGoogleDriveFolders,
  createGoogleDriveFolder,
  renameGoogleDriveFolder,
  onConnected,
  onSelectFolder,
  onFolderCreated,
  onFolderRenamed,
  selectedFolder,
  showAddAccountButton = true,
  selectButtonLabel = 'Select',
  useCurrentFolderLabel = 'Use this folder',
  selectionLabel = 'Selected folder',
  rootLabel = 'My Drive',
}: GoogleDriveBrowserProps) {
  const [connecting, setConnecting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [folders, setFolders] = useState<GoogleDriveFolder[]>([]);
  const [folderPath, setFolderPath] = useState<FolderPathEntry[]>([]);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [authorizationErrorCode, setAuthorizationErrorCode] = useState('');
  const listFoldersRef = useRef(listGoogleDriveFolders);
  listFoldersRef.current = listGoogleDriveFolders;
  const latestRequest = useRef(0);

  const currentParentId = folderPath[folderPath.length - 1]?.id;

  const loadFolders = useCallback(async (connectionId: string, parentFolderId?: string): Promise<boolean> => {
    const request = ++latestRequest.current;
    const browse = listFoldersRef.current;
    if (!browse) {
      setFolders([]);
      setError('Google Drive folder browsing is not configured for this storage service.');
      return false;
    }
    setLoading(true);
    setError(null);
    setAuthorizationErrorCode('');
    try {
      const items = await browse(connectionId, parentFolderId, userId);
      if (request !== latestRequest.current) return false;
      setFolders(Array.isArray(items)
        ? items.filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string') : []);
      return true;
    } catch (reason) {
      if (request !== latestRequest.current) return false;
      setFolders([]);
      setAuthorizationErrorCode(getErrorCode(reason));
      setError(describeGoogleDriveError(reason));
      return false;
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    latestRequest.current += 1;
    setFolderPath([]);
    setFolders([]);
    setCreatingFolder(false);
    setNewFolderName('');
    setRenamingFolderId(null);
    setRenameDraft('');
    setError(null);
    setStatus(null);
    setAuthorizationErrorCode('');
    if (connection?.id) void loadFolders(connection.id);
    return () => { latestRequest.current += 1; };
  }, [connection?.id, userId, loadFolders]);

  const handleConnect = async () => {
    if (!connectGoogleDrive) {
      setError('Google Drive authorization is not configured for this storage service.');
      return;
    }
    setConnecting(true);
    setError(null);
    setStatus(null);
    try {
      const connected = await connectGoogleDrive(userId);
      if (!connected) {
        setStatus('Google Drive authorization started. Complete the Google sign-in to continue.');
        return;
      }
      if (typeof connected.id !== 'string' || !connected.id || connected.id === 'google_drive') {
        throw new Error('The Google Drive authorization service returned an invalid connection.');
      }
      onConnected?.(connected);
      setStatus('Google Drive connected.');
    } catch (reason) {
      const message = describeGoogleDriveError(reason);
      if (getErrorCode(reason).includes('CANCEL')) setStatus(message);
      else setError(message);
    } finally {
      setConnecting(false);
    }
  };

  const openFolder = async (folder: GoogleDriveFolder) => {
    if (!connection) return;
    setCreatingFolder(false);
    setRenamingFolderId(null);
    if (await loadFolders(connection.id, folder.id)) {
      setFolderPath((current) => [...current, { id: folder.id, name: folder.name }]);
    }
  };

  const navigateToPathIndex = async (index: number) => {
    if (!connection) return;
    const nextPath = index < 0 ? [] : folderPath.slice(0, index + 1);
    const parentFolderId = nextPath[nextPath.length - 1]?.id;
    setCreatingFolder(false);
    setRenamingFolderId(null);
    if (await loadFolders(connection.id, parentFolderId)) {
      setFolderPath(nextPath);
    }
  };

  const goBack = async () => {
    if (!connection || folderPath.length === 0) return;
    const nextPath = folderPath.slice(0, -1);
    const parentFolderId = nextPath[nextPath.length - 1]?.id;
    setCreatingFolder(false);
    setRenamingFolderId(null);
    if (await loadFolders(connection.id, parentFolderId)) {
      setFolderPath(nextPath);
    }
  };

  const selectCurrentFolder = () => {
    const current = folderPath[folderPath.length - 1];
    if (!current || !onSelectFolder) return;
    onSelectFolder(current);
    setStatus(`“${current.name}” selected.`);
  };

  const handleCreateFolder = async () => {
    if (!connection || !createGoogleDriveFolder || mutating) return;
    const trimmed = newFolderName.trim();
    if (!trimmed) {
      setError('Enter a folder name before creating.');
      return;
    }
    setMutating(true);
    setError(null);
    try {
      const created = await createGoogleDriveFolder(connection.id, trimmed, currentParentId, userId);
      setFolders((current) => [...current.filter((item) => item.id !== created.id), created].sort((a, b) => a.name.localeCompare(b.name)));
      setCreatingFolder(false);
      setNewFolderName('');
      onFolderCreated?.(created);
      onSelectFolder?.(created);
      setStatus(`Folder “${created.name}” created.`);
    } catch (reason) {
      setError(describeGoogleDriveError(reason));
    } finally {
      setMutating(false);
    }
  };

  const handleRenameFolder = async (folder: GoogleDriveFolder) => {
    if (!connection || !renameGoogleDriveFolder || mutating) return;
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      setError('Enter a new folder name.');
      return;
    }
    if (trimmed === folder.name) {
      setRenamingFolderId(null);
      setRenameDraft('');
      return;
    }
    setMutating(true);
    setError(null);
    try {
      const updated = await renameGoogleDriveFolder(connection.id, folder.id, trimmed, userId);
      setFolders((current) => current.map((item) => (item.id === folder.id ? updated : item)));
      setFolderPath((current) => current.map((entry) => (entry.id === folder.id ? { ...entry, name: updated.name } : entry)));
      if (selectedFolder?.id === folder.id) onSelectFolder?.(updated);
      onFolderRenamed?.(updated);
      setRenamingFolderId(null);
      setRenameDraft('');
      setStatus(`Folder renamed to “${updated.name}”.`);
    } catch (reason) {
      setError(describeGoogleDriveError(reason));
    } finally {
      setMutating(false);
    }
  };

  if (!connection) {
    return (
      <section aria-label="Google Drive connection" className="space-y-2 border p-3">
        <p className="text-xs">Connect your Google account to browse and select a Drive folder. Google handles sign-in and authorization; Floks never asks for your Google password.</p>
        {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
        {status && <p role="status" className="text-xs">{status}</p>}
        <button
          type="button"
          onClick={handleConnect}
          disabled={connecting || !connectGoogleDrive}
          className="border px-3 py-2 text-xs font-bold disabled:opacity-50"
          {...(!connectGoogleDrive && availabilityReason ? { title: availabilityReason } : {})}
        >
          {connecting ? 'Opening Google account chooser…' : connectGoogleDrive ? 'Add Google account' : 'Google Drive authorization unavailable'}
        </button>
        {!connectGoogleDrive && availabilityReason && (
          <p role="note" className="text-[10px] opacity-70">{availabilityReason}</p>
        )}
      </section>
    );
  }

  return (
    <section aria-label="Google Drive browser" className="space-y-2 border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-bold">Google Drive connected</p>
          <p className="truncate text-[10px] opacity-70">{connection.googleEmail || connection.label || connection.name || connection.id}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {createGoogleDriveFolder && (
            <button
              type="button"
              onClick={() => {
                setRenamingFolderId(null);
                setCreatingFolder((prev) => !prev);
                setNewFolderName('');
                setError(null);
              }}
              disabled={loading || mutating}
              className="flex items-center gap-1 border px-2 py-1 text-[10px] font-bold disabled:opacity-50"
            >
              <FolderPlus size={12} /> New Folder
            </button>
          )}
          {showAddAccountButton && connectGoogleDrive && (
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={connecting || mutating}
              className="border px-2 py-1 text-[10px] disabled:opacity-50"
            >
              {connecting ? 'Opening Google…' : 'Add Google account'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadFolders(connection.id, currentParentId)}
            disabled={loading || mutating}
            className="flex items-center gap-1 border px-2 py-1 text-[10px] disabled:opacity-50"
          >
            <RefreshCw size={11} className={loading ? 'animate-spin' : ''} /> {loading ? 'Loading…' : 'Refresh'}
          </button>
        </div>
      </div>

      {creatingFolder && (
        <div className="flex flex-wrap items-center gap-2 border p-2">
          <input
            aria-label="New folder name"
            value={newFolderName}
            onChange={(event) => setNewFolderName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void handleCreateFolder();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                setCreatingFolder(false);
                setNewFolderName('');
              }
            }}
            placeholder="New folder name"
            disabled={mutating}
            className="h-9 sm:h-7 min-w-0 flex-1 border bg-transparent px-2 text-base sm:text-xs"
          />
          <button
            type="button"
            onClick={() => void handleCreateFolder()}
            disabled={mutating || !newFolderName.trim()}
            className="flex items-center gap-1 border px-2 py-1 text-[10px] font-bold disabled:opacity-50"
          >
            <Check size={11} /> {mutating ? 'Creating…' : 'Create'}
          </button>
          <button
            type="button"
            onClick={() => { setCreatingFolder(false); setNewFolderName(''); }}
            disabled={mutating}
            className="flex items-center gap-1 border px-2 py-1 text-[10px] disabled:opacity-50"
          >
            <X size={11} /> Cancel
          </button>
        </div>
      )}

      {folderPath.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
          <button
            type="button"
            onClick={() => void goBack()}
            disabled={loading || mutating}
            className="mr-1 flex items-center gap-1 border px-2 py-1 disabled:opacity-50"
          >
            <ArrowLeft size={11} /> Back
          </button>
          <button
            type="button"
            onClick={() => void navigateToPathIndex(-1)}
            disabled={loading || mutating}
            className="underline disabled:no-underline disabled:opacity-70"
          >
            {rootLabel}
          </button>
          {folderPath.map((entry, index) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => void navigateToPathIndex(index)}
              disabled={loading || mutating || index === folderPath.length - 1}
              className="max-w-[160px] truncate underline disabled:no-underline disabled:opacity-70"
            >
              {`/ ${entry.name}`}
            </button>
          ))}
          {onSelectFolder && (
            <button
              type="button"
              onClick={selectCurrentFolder}
              disabled={loading || mutating}
              className="ml-auto border px-2 py-1 text-[10px] font-bold disabled:opacity-50"
            >
              {useCurrentFolderLabel}
            </button>
          )}
        </div>
      )}

      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      {error && (authorizationErrorCode.includes('EXPIRED') || authorizationErrorCode.includes('REVOKED') || authorizationErrorCode === 'INVALID_GRANT') && connectGoogleDrive && (
        <button type="button" onClick={() => void handleConnect()} disabled={connecting} className="border px-2 py-1 text-[10px] disabled:opacity-50">
          {connecting ? 'Reconnecting…' : 'Reconnect Google Drive'}
        </button>
      )}
      {status && <p role="status" className="text-xs">{status}</p>}
      {selectedFolder && (
        <p className="text-[10px]">{selectionLabel}: <strong>{selectedFolder.name}</strong></p>
      )}

      {loading ? (
        <p role="status" className="text-xs opacity-70">Loading Google Drive folders…</p>
      ) : folders.length === 0 ? (
        <p className="text-xs opacity-70">No folders are available at this location.</p>
      ) : (
        <ul className="max-h-48 space-y-1 overflow-y-auto">
          {folders.map((folder) => {
            const isRenaming = renamingFolderId === folder.id;
            const isSelected = selectedFolder?.id === folder.id;
            return (
              <li key={folder.id} className="flex items-center justify-between gap-2 border-b py-1">
                {isRenaming ? (
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <input
                      aria-label={`Rename ${folder.name}`}
                      value={renameDraft}
                      onChange={(event) => setRenameDraft(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          void handleRenameFolder(folder);
                        } else if (event.key === 'Escape') {
                          event.preventDefault();
                          setRenamingFolderId(null);
                          setRenameDraft('');
                        }
                      }}
                      disabled={mutating}
                      className="h-9 sm:h-7 min-w-0 flex-1 border bg-transparent px-2 text-base sm:text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleRenameFolder(folder)}
                      disabled={mutating || !renameDraft.trim()}
                      className="border px-2 py-1 text-[10px] font-bold disabled:opacity-50"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => { setRenamingFolderId(null); setRenameDraft(''); }}
                      disabled={mutating}
                      className="border px-2 py-1 text-[10px] disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <>
                    <span className="flex min-w-0 items-center gap-1.5 text-xs">
                      <Folder size={13} className="shrink-0 opacity-70" />
                      <span className="truncate">{folder.name}</span>
                    </span>
                    <span className="flex shrink-0 gap-1">
                      {renameGoogleDriveFolder && (
                        <button
                          type="button"
                          aria-label={`Rename ${folder.name}`}
                          title="Rename folder"
                          onClick={() => {
                            setCreatingFolder(false);
                            setRenamingFolderId(folder.id);
                            setRenameDraft(folder.name);
                            setError(null);
                          }}
                          disabled={loading || mutating}
                          className="border px-1.5 py-1 text-[10px] disabled:opacity-50"
                        >
                          <Pencil size={11} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void openFolder(folder)}
                        disabled={loading || mutating}
                        className="border px-2 py-1 text-[10px] disabled:opacity-50"
                      >
                        Open
                      </button>
                      {onSelectFolder && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectFolder(folder);
                            setStatus(`“${folder.name}” selected.`);
                          }}
                          disabled={loading || mutating}
                          className={`border px-2 py-1 text-[10px] font-bold disabled:opacity-50 ${isSelected ? 'opacity-100 underline' : ''}`}
                        >
                          {isSelected ? 'Selected' : selectButtonLabel}
                        </button>
                      )}
                    </span>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
