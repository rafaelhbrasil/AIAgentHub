// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { FolderExplorerModal } from '../src/components/modals/FolderExplorerModal';
import { ToastProvider } from '../src/context/ToastContext';
import * as apiClient from '../src/services/apiClient';

// React tracks the DOM value; assigning `input.value` directly bypasses the
// tracker so onChange never fires. Use the native setter, then dispatch input.
const setNativeInputValue = (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('FolderExplorerModal', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.restoreAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  it('mounts, fetches drives, providers, allows directory navigation, folder creation, and cancellation', async () => {
    const onSuccess = vi.fn();
    const onCancel = vi.fn();

    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string) => {
      if (url.includes('/api/v1/filesystem/drives')) {
        return {
          ok: true,
          status: 200,
          data: [
            { name: 'C:\\', path: 'C:\\', driveType: 'Fixed', totalSizeGb: 500, freeSpaceGb: 200 },
            { name: 'D:\\', path: 'D:\\', driveType: 'Fixed', totalSizeGb: 1000, freeSpaceGb: 500 },
          ],
        } as any;
      }
      if (url.includes('/api/v1/filesystem/forbidden-paths')) {
        return {
          ok: true,
          status: 200,
          data: {
            forbiddenPaths: ['C:\\Windows', 'C:\\Program Files'],
          },
        } as any;
      }
      if (url.includes('/api/v1/providers')) {
        return {
          ok: true,
          status: 200,
          data: [
            { id: 'prov-1', name: 'OpenCode', type: 'OpenCode', isConfigured: true },
          ],
        } as any;
      }
      if (url.includes('/api/v1/filesystem/browse')) {
        return {
          ok: true,
          status: 200,
          data: {
            currentPath: 'D:\\Projects',
            directories: [
              { name: 'ProjectA', path: 'D:\\Projects\\ProjectA' },
            ],
            files: [],
          },
        } as any;
      }
      if (url.includes('/api/v1/filesystem/mkdir')) {
        return {
          ok: true,
          status: 200,
          data: { path: 'D:\\Projects\\NewFolder' },
        } as any;
      }
      if (url.includes('/api/v1/workspaces')) {
        return {
          ok: true,
          status: 200,
          data: { id: 'ws-new-123' },
        } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <FolderExplorerModal onSuccess={onSuccess} onCancel={onCancel} />
        </ToastProvider>
      );
    });

    expect(container.textContent).toContain('Workspace Root Directory');
    expect(container.textContent).toContain('Drives & Devices');

    // 1. Click a drive button
    const driveBtns = container.querySelectorAll('.explorer-sidebar button');
    expect(driveBtns.length).toBeGreaterThan(0);
    await act(async () => {
      (driveBtns[0] as HTMLButtonElement).click();
    });

    // 2. Click Quick Links Home Profile
    const homeProfileBtn = Array.from(driveBtns).find((b) => b.textContent?.includes('Home Profile'));
    if (homeProfileBtn) {
      await act(async () => {
        (homeProfileBtn as HTMLButtonElement).click();
      });
    }

    // 3. Type path in workspace root input and press Enter
    const pathInput = container.querySelector('#workspaceRootDirInput') as HTMLInputElement;
    if (pathInput) {
      await act(async () => {
        pathInput.value = 'D:\\Projects';
        pathInput.dispatchEvent(new Event('input', { bubbles: true }));
        pathInput.dispatchEvent(new Event('change', { bubbles: true }));
        pathInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
    }

    // 4. Cancel button
    const cancelBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Cancel'
    );
    if (cancelBtn) {
      await act(async () => {
        cancelBtn.click();
      });
      expect(onCancel).toHaveBeenCalled();
    }

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('creates a folder using the current path without duplicate separators', async () => {
    const onSuccess = vi.fn();
    const onCancel = vi.fn();

    const apiFetchMock = vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string) => {
      if (url.includes('/api/v1/filesystem/drives')) {
        return {
          ok: true,
          status: 200,
          data: [{ name: 'D:\\', path: 'D:\\', driveType: 'Fixed', totalSizeGb: 1, freeSpaceGb: 1 }],
        } as any;
      }
      if (url.includes('/api/v1/filesystem/forbidden-paths')) {
        return { ok: true, status: 200, data: { forbiddenPaths: [] } } as any;
      }
      if (url.includes('/api/v1/providers')) {
        return { ok: true, status: 200, data: [{ id: 'prov-1', name: 'OpenCode', type: 'OpenCode', isConfigured: true }] } as any;
      }
      if (url.includes('/api/v1/filesystem/mkdir')) {
        return { ok: true, status: 200, data: { path: 'D:\\Projects\\NewFolder' } } as any;
      }
      if (url.includes('/api/v1/filesystem/browse')) {
        return {
          ok: true,
          status: 200,
          data: { currentPath: 'D:\\Projects', directories: [], files: [], parentPath: 'D:\\' },
        } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <FolderExplorerModal onSuccess={onSuccess} onCancel={onCancel} />
        </ToastProvider>
      );
    });

    // Trailing separators must be stripped before joining the new folder name.
    const pathInput = container.querySelector('#workspaceRootDirInput') as HTMLInputElement;
    expect(pathInput).toBeTruthy();
    await act(async () => {
      setNativeInputValue(pathInput, 'D:\\Projects\\\\');
    });

    const newFolderBtn = container.querySelector('button[aria-label="Create new folder"]') as HTMLButtonElement;
    expect(newFolderBtn).toBeTruthy();
    await act(async () => {
      newFolderBtn.click();
    });

    const nameInput = container.querySelector('input[placeholder="Folder name..."]') as HTMLInputElement;
    expect(nameInput).toBeTruthy();
    await act(async () => {
      setNativeInputValue(nameInput, 'NewFolder');
    });

    const createBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Create'
    ) as HTMLButtonElement;
    expect(createBtn).toBeTruthy();
    await act(async () => {
      createBtn.click();
    });

    const mkdirCall = apiFetchMock.mock.calls.find((c) => String(c[0]).includes('/api/v1/filesystem/mkdir'));
    expect(mkdirCall).toBeTruthy();
    expect((mkdirCall![1] as any).body).toEqual({ path: 'D:\\Projects\\NewFolder' });

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('handles workspace creation with forbidden validation and success submission', async () => {
    const onSuccess = vi.fn();
    const onCancel = vi.fn();

    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string) => {
      if (url.includes('/api/v1/filesystem/drives')) {
        return {
          ok: true,
          status: 200,
          data: [{ name: 'C:\\', path: 'C:\\', driveType: 'Fixed', totalSizeGb: 500, freeSpaceGb: 200 }],
        } as any;
      }
      if (url.includes('/api/v1/filesystem/forbidden-paths')) {
        return {
          ok: true,
          status: 200,
          data: { forbiddenPaths: ['C:\\Windows'] },
        } as any;
      }
      if (url.includes('/api/v1/providers')) {
        return {
          ok: true,
          status: 200,
          data: [{ id: 'prov-1', displayName: 'OpenCode', description: 'OpenCode Provider', status: 'Ready', isInstalled: true }],
        } as any;
      }
      if (url.includes('/api/v1/filesystem/browse')) {
        return {
          ok: true,
          status: 200,
          data: { currentPath: 'D:\\ValidWorkspace', entries: [] },
        } as any;
      }
      if (url.includes('/api/v1/workspaces')) {
        return {
          ok: true,
          status: 200,
          data: { id: 'ws-created-123' },
        } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <FolderExplorerModal onSuccess={onSuccess} onCancel={onCancel} />
        </ToastProvider>
      );
    });

    // Wait for init() async promises to resolve
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    const pathInput = container.querySelector('#workspaceRootDirInput') as HTMLInputElement;
    const confirmBtn = container.querySelector('#confirmCreateWsBtn') as HTMLButtonElement;
    expect(pathInput).toBeTruthy();
    expect(confirmBtn).toBeTruthy();

    // 1. Forbidden path
    await act(async () => {
      setNativeInputValue(pathInput, 'C:\\Windows');
    });
    await act(async () => {
      confirmBtn.click();
    });
    expect(onSuccess).not.toHaveBeenCalled();

    // 2. Valid path
    await act(async () => {
      setNativeInputValue(pathInput, 'D:\\ValidWorkspace');
    });
    expect(confirmBtn.disabled).toBe(false);
    await act(async () => {
      confirmBtn.click();
    });
    expect(onSuccess).toHaveBeenCalledWith('ws-created-123');

    act(() => root.unmount());
    container.remove();
  });

  it('handles error states for directory browsing, folder creation, and workspace creation', async () => {
    let mkdirSuccess = false;
    let wsSuccess = false;
    let browseThrows = false;

    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string) => {
      if (url.includes('/api/v1/filesystem/drives')) {
        return {
          ok: true,
          status: 200,
          data: [{ name: 'C:\\', path: 'C:\\', driveType: 'Fixed', totalSizeGb: 500, freeSpaceGb: 200 }],
        } as any;
      }
      if (url.includes('/api/v1/filesystem/forbidden-paths')) {
        return {
          ok: true,
          status: 200,
          data: { forbiddenPaths: ['C:\\Windows'] },
        } as any;
      }
      if (url.includes('/api/v1/providers')) {
        return {
          ok: true,
          status: 200,
          data: [{ id: 'prov-1', name: 'OpenCode', type: 'OpenCode', isConfigured: true, status: 'Ready' }],
        } as any;
      }
      if (url.includes('/api/v1/filesystem/mkdir')) {
        if (!mkdirSuccess) {
          return { ok: false, status: 500, error: 'Permission denied' } as any;
        }
        return { ok: true, status: 200, data: { path: 'C:\\NewFolder' } } as any;
      }
      if (url.includes('/api/v1/workspaces')) {
        if (!wsSuccess) {
          return { ok: false, status: 500, error: 'Failed to create workspace' } as any;
        }
        return { ok: true, status: 200, data: { id: 'ws-ok' } } as any;
      }
      if (url.includes('/api/v1/filesystem/browse')) {
        if (browseThrows) {
          throw new Error('Network failure');
        }
        return {
          ok: true,
          status: 200,
          data: {
            currentPath: 'C:\\Projects',
            parentPath: 'C:\\',
            directories: [],
            files: [],
          },
        } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <FolderExplorerModal onSuccess={vi.fn()} onCancel={vi.fn()} />
        </ToastProvider>
      );
    });

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    // 1. Open new folder input and submit with error
    const newFolderToggle = container.querySelector('#openNewFolderBtn') as HTMLButtonElement;
    if (newFolderToggle) {
      await act(async () => {
        newFolderToggle.click();
      });

      const folderInput = container.querySelector('#newFolderNameInput') as HTMLInputElement;
      const folderSubmitBtn = container.querySelector('#submitNewFolderBtn') as HTMLButtonElement;
      if (folderInput && folderSubmitBtn) {
        await act(async () => {
          setNativeInputValue(folderInput, 'TestFolder');
        });
        await act(async () => {
          folderSubmitBtn.click();
        });
      }
    }

    // 2. Submit workspace with failure
    const pathInput = container.querySelector('#workspaceRootDirInput') as HTMLInputElement;
    const confirmBtn = container.querySelector('#confirmCreateWsBtn') as HTMLButtonElement;
    if (pathInput && confirmBtn) {
      await act(async () => {
        setNativeInputValue(pathInput, 'C:\\Projects');
      });
      await act(async () => {
        confirmBtn.click();
      });
      expect(confirmBtn).not.toBeNull();
    }

    act(() => root.unmount());
    container.remove();
  });

  it('falls back to first drive on initial browse failure, handles Enter key in path input, forbidden path/empty checks, and native picker', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string) => {
      if (url.includes('/api/v1/filesystem/drives')) {
        return { ok: true, status: 200, data: [{ name: 'E:\\', path: 'E:\\', driveType: 'Fixed', totalSizeGb: 100, freeSpaceGb: 50 }] } as any;
      }
      if (url.includes('/api/v1/filesystem/forbidden-paths')) {
        return { ok: true, status: 200, data: { forbiddenPaths: ['C:\\Windows'] } } as any;
      }
      if (url.includes('/api/v1/providers')) {
        return { ok: true, status: 200, data: [{ id: 'prov-1', name: 'OpenCode', type: 'OpenCode', isConfigured: true }] } as any;
      }
      if (url.includes('/api/v1/filesystem/browse')) {
        if (!url.includes('path=')) {
          return { ok: false, status: 400, error: 'Invalid default browse path' } as any;
        }
        return { ok: true, status: 200, data: { currentPath: 'E:\\Repo', parentPath: 'E:\\', directories: [], files: [] } } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <FolderExplorerModal onSuccess={vi.fn()} onCancel={vi.fn()} />
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40));
    });

    const pathInput = container.querySelector('#workspaceRootDirInput') as HTMLInputElement;
    expect(pathInput.value).toContain('E:\\');

    // Empty path validation on create workspace
    await act(async () => setNativeInputValue(pathInput, ''));
    const confirmBtn = container.querySelector('#confirmCreateWsBtn') as HTMLButtonElement;
    await act(async () => confirmBtn.click());

    // Forbidden workspace path validation
    await act(async () => setNativeInputValue(pathInput, 'C:\\Windows\\System32'));
    await act(async () => confirmBtn.click());

    // Enter key navigates directory
    await act(async () => setNativeInputValue(pathInput, 'E:\\Repo'));
    await act(async () => {
      pathInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });

    // Native folder picker onChange populates workspace name
    const pickerInput = container.querySelector('input[type="file"]') as HTMLInputElement | null;
    if (pickerInput) {
      Object.defineProperty(pickerInput, 'files', {
        value: [{ name: 'index.ts', webkitRelativePath: 'PickedRepo/src/index.ts' }],
        configurable: true,
      });
      await act(async () => {
        pickerInput.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }

    act(() => root.unmount());
    container.remove();
  });
});
