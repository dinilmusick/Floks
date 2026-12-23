import React from 'react';
import {
  GoogleDriveBrowser,
  describeGoogleDriveError,
  type GoogleDriveConnection,
  type GoogleDriveFolder,
} from './GoogleDriveBrowser.js';

export {
  describeGoogleDriveError,
  type GoogleDriveConnection,
  type GoogleDriveFolder,
};

export interface GoogleDriveWorkspacePickerProps {
  userId: string;
  connection?: GoogleDriveConnection;
  connectGoogleDrive?: (userId: string) => Promise<GoogleDriveConnection | void>;
  /** Why the backend disabled Drive authorization, when connectGoogleDrive is absent. */
  availabilityReason?: string;
  listGoogleDriveFolders?: (connectionId: string, parentFolderId?: string, userId?: string) => Promise<GoogleDriveFolder[]>;
  createGoogleDriveFolder?: (connectionId: string, name: string, parentFolderId?: string, userId?: string) => Promise<GoogleDriveFolder>;
  renameGoogleDriveFolder?: (connectionId: string, folderId: string, newName: string, userId?: string) => Promise<GoogleDriveFolder>;
  onConnected: (connection: GoogleDriveConnection) => void;
  onSelectFolder: (folder: GoogleDriveFolder) => void;
  selectedFolder?: GoogleDriveFolder | null;
  showAddAccountButton?: boolean;
}

/**
 * Workspace-scoped wrapper around the reusable GoogleDriveBrowser module.
 */
export function GoogleDriveWorkspacePicker({
  userId,
  connection,
  connectGoogleDrive,
  availabilityReason,
  listGoogleDriveFolders,
  createGoogleDriveFolder,
  renameGoogleDriveFolder,
  onConnected,
  onSelectFolder,
  selectedFolder,
  showAddAccountButton,
}: GoogleDriveWorkspacePickerProps) {
  return (
    <GoogleDriveBrowser
      userId={userId}
      connection={connection}
      connectGoogleDrive={connectGoogleDrive}
      availabilityReason={availabilityReason}
      listGoogleDriveFolders={listGoogleDriveFolders}
      createGoogleDriveFolder={createGoogleDriveFolder}
      renameGoogleDriveFolder={renameGoogleDriveFolder}
      onConnected={onConnected}
      onSelectFolder={onSelectFolder}
      selectedFolder={selectedFolder}
      showAddAccountButton={showAddAccountButton}
      selectionLabel="Selected workspace root"
    />
  );
}
