import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { GoogleDriveBrowser, type GoogleDriveConnection } from './GoogleDriveBrowser.js';

const connection: GoogleDriveConnection = {
  id: 'drive-connection-1',
  provider: 'google_drive',
  googleEmail: 'artist@example.test',
};

describe('reusable GoogleDriveBrowser', () => {
  it('creates a new folder inside the current directory and selects it', async () => {
    const listGoogleDriveFolders = vi.fn().mockResolvedValue([
      { id: 'folder-1', name: 'Existing Folder' },
    ]);
    const createGoogleDriveFolder = vi.fn().mockResolvedValue({
      id: 'folder-2',
      name: 'New Workspace',
    });
    const onSelectFolder = vi.fn();
    const onFolderCreated = vi.fn();

    render(
      <GoogleDriveBrowser
        userId="user-1"
        connection={connection}
        listGoogleDriveFolders={listGoogleDriveFolders}
        createGoogleDriveFolder={createGoogleDriveFolder}
        onSelectFolder={onSelectFolder}
        onFolderCreated={onFolderCreated}
      />,
    );

    expect(await screen.findByText('Existing Folder')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'New Folder' }));
    fireEvent.change(screen.getByLabelText('New folder name'), { target: { value: 'New Workspace' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(createGoogleDriveFolder).toHaveBeenCalledWith('drive-connection-1', 'New Workspace', undefined, 'user-1'));
    expect(await screen.findByText('New Workspace')).toBeInTheDocument();
    expect(onFolderCreated).toHaveBeenCalledWith({ id: 'folder-2', name: 'New Workspace' });
    expect(onSelectFolder).toHaveBeenCalledWith({ id: 'folder-2', name: 'New Workspace' });
  });

  it('renames a folder inline and updates selectedFolder if it was selected', async () => {
    const listGoogleDriveFolders = vi.fn().mockResolvedValue([
      { id: 'folder-1', name: 'Old Name' },
    ]);
    const renameGoogleDriveFolder = vi.fn().mockResolvedValue({
      id: 'folder-1',
      name: 'Renamed Folder',
    });
    const onSelectFolder = vi.fn();
    const onFolderRenamed = vi.fn();

    render(
      <GoogleDriveBrowser
        userId="user-1"
        connection={connection}
        listGoogleDriveFolders={listGoogleDriveFolders}
        renameGoogleDriveFolder={renameGoogleDriveFolder}
        selectedFolder={{ id: 'folder-1', name: 'Old Name' }}
        onSelectFolder={onSelectFolder}
        onFolderRenamed={onFolderRenamed}
      />,
    );

    expect(await screen.findByText('Old Name')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Rename Old Name' }));
    fireEvent.change(screen.getByLabelText('Rename Old Name'), { target: { value: 'Renamed Folder' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(renameGoogleDriveFolder).toHaveBeenCalledWith('drive-connection-1', 'folder-1', 'Renamed Folder', 'user-1'));
    expect(await screen.findByText('Renamed Folder')).toBeInTheDocument();
    expect(onFolderRenamed).toHaveBeenCalledWith({ id: 'folder-1', name: 'Renamed Folder' });
    expect(onSelectFolder).toHaveBeenCalledWith({ id: 'folder-1', name: 'Renamed Folder' });
  });
});
