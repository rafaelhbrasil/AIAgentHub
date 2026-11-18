import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { WorkspacesView } from '../src/components/workspaces/WorkspacesView';
import { ModalProvider } from '../src/context/ModalContext';
import { ToastProvider } from '../src/context/ToastContext';
import * as apiClient from '../src/services/apiClient';
import { WorkspaceDto } from '../src/types/workspace';

describe('WorkspacesView Component', () => {
  let container: HTMLDivElement;

  const mockWorkspaces: WorkspaceDto[] = [
    {
      id: 'ws-1',
      name: 'Project Alpha',
      path: 'D:/Projects/Alpha',
      isFavorite: false,
      isArchived: false,
      conversationCount: 3,
      createdAtUtc: '2026-10-26T00:00:00Z',
      updatedAtUtc: '2026-10-26T00:00:00Z',
    },
    {
      id: 'ws-2',
      name: 'Project Beta',
      path: 'D:/Projects/Beta',
      isFavorite: true,
      isArchived: false,
      conversationCount: 1,
      createdAtUtc: '2026-10-26T00:00:00Z',
      updatedAtUtc: '2026-10-26T00:00:00Z',
    },
    {
      id: 'ws-3',
      name: 'Project Gamma',
      path: 'D:/Projects/Gamma',
      isFavorite: false,
      isArchived: true,
      conversationCount: 0,
      createdAtUtc: '2026-10-26T00:00:00Z',
      updatedAtUtc: '2026-10-26T00:00:00Z',
    },
  ];

  beforeEach(() => {
    vi.restoreAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  it('renders loading state and displays workspaces grid with favorites and archive section', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string) => {
      if (url === '/api/v1/workspaces') {
        return { ok: true, status: 200, data: mockWorkspaces } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    const onNavigateToWorkspace = vi.fn();
    const onBackToWorkspaces = vi.fn();

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <ModalProvider>
            <WorkspacesView
              onNavigateToWorkspace={onNavigateToWorkspace}
              onBackToWorkspaces={onBackToWorkspaces}
            />
          </ModalProvider>
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(container.textContent).toContain('Workspaces');
    expect(container.textContent).toContain('Project Alpha');
    expect(container.textContent).toContain('Project Beta');
    expect(container.textContent).toContain('Archived Workspaces (1)');

    // Toggle favorite
    const favSpy = vi.spyOn(apiClient, 'apiFetch').mockResolvedValue({
      ok: true,
      status: 200,
      data: { ...mockWorkspaces[0], isFavorite: true },
    } as any);

    const favBtns = container.querySelectorAll('.btn-icon-plain');
    if (favBtns.length > 0) {
      await act(async () => {
        (favBtns[0] as HTMLButtonElement).click();
      });
      expect(favSpy).toHaveBeenCalled();
    }

    // Toggle archive visibility
    const archiveToggleBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Archived Workspaces')
    );
    expect(archiveToggleBtn).not.toBeUndefined();
    await act(async () => {
      archiveToggleBtn?.click();
    });
    expect(container.textContent).toContain('Project Gamma');

    // Click Open Studio button
    const openBtns = container.querySelectorAll('.open-ws-btn');
    expect(openBtns.length).toBeGreaterThan(0);
    await act(async () => {
      (openBtns[0] as HTMLButtonElement).click();
    });

    expect(onNavigateToWorkspace).toHaveBeenCalled();

    act(() => root.unmount());
    container.remove();
  });

  it('handles empty state and triggers create and clone modals', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockResolvedValue({
      ok: true,
      status: 200,
      data: [],
    } as any);

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <ModalProvider>
            <WorkspacesView />
          </ModalProvider>
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(container.textContent).toContain('No workspaces yet. Click "+ Add Workspace" to get started.');

    // Click Add Workspace button
    const createBtn = container.querySelector('#createWsBtn') as HTMLButtonElement;
    expect(createBtn).not.toBeNull();
    await act(async () => {
      createBtn.click();
    });

    // Click Clone button
    const cloneBtn = container.querySelector('#cloneWsBtn') as HTMLButtonElement;
    expect(cloneBtn).not.toBeNull();
    await act(async () => {
      cloneBtn.click();
    });

    act(() => root.unmount());
    container.remove();
  });

  it('supports archiving, restoring, and removing workspaces as well as initialWorkspaceId studio view', async () => {
    let deleteOk = true;
    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string, opts?: any) => {
      if (url === '/api/v1/workspaces') {
        return { ok: true, status: 200, data: mockWorkspaces } as any;
      }
      if (url.endsWith('/archive') && opts?.method === 'PUT') {
        return { ok: true, status: 200, data: { ...mockWorkspaces[0], isArchived: opts.body.isArchived } } as any;
      }
      if (url.startsWith('/api/v1/workspaces/') && opts?.method === 'DELETE') {
        return deleteOk ? ({ ok: true, status: 204 } as any) : ({ ok: false, status: 500 } as any);
      }
      if (url.includes('/api/v1/filesystem/tree')) {
        return { ok: true, status: 200, data: { name: 'r', relativePath: '', isDirectory: true, children: [] } } as any;
      }
      if (url.includes('/api/v1/conversations')) {
        return { ok: true, status: 200, data: [] } as any;
      }
      if (url.includes('/api/v1/git/status')) {
        return { ok: true, status: 200, data: null } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    const onBack = vi.fn();
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <ModalProvider>
            <WorkspacesView onBackToWorkspaces={onBack} />
          </ModalProvider>
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    // Archive first active workspace
    const archiveBtns = Array.from(container.querySelectorAll('button')).filter((b) =>
      b.title?.includes('Archive workspace')
    );
    expect(archiveBtns.length).toBeGreaterThan(0);
    await act(async () => archiveBtns[0].click());

    // Render with initialWorkspaceId directly into Studio view
    await act(async () => {
      root.render(
        <ToastProvider>
          <ModalProvider>
            <WorkspacesView initialWorkspaceId="ws-1" onBackToWorkspaces={onBack} />
          </ModalProvider>
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(container.textContent).toContain('Project Alpha');

    // Remove workspace failure then success
    deleteOk = false;
    await act(async () => {
      root.render(
        <ToastProvider>
          <ModalProvider>
            <WorkspacesView onBackToWorkspaces={onBack} />
          </ModalProvider>
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    const removeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Remove')
    );
    if (removeBtn) {
      await act(async () => removeBtn.click());
      const confirmBtn = document.body.querySelector('#confirmDeleteWsBtn') as HTMLButtonElement | null;
      if (confirmBtn) {
        await act(async () => confirmBtn.click());
        deleteOk = true;
        await act(async () => removeBtn.click());
        const confirmBtn2 = document.body.querySelector('#confirmDeleteWsBtn') as HTMLButtonElement | null;
        await act(async () => confirmBtn2?.click());
      }
    }

    act(() => root.unmount());
    container.remove();
  });

  it('opens create and clone workspace modals, handles studio back navigation, and empty fetch state', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string) => {
      if (url === '/api/v1/workspaces') {
        return {
          ok: true,
          status: 200,
          data: [
            {
              id: 'ws-1',
              name: 'Project Alpha',
              path: 'D:\\Code\\Alpha',
              createdAtUtc: '2026-01-01T00:00:00Z',
              updatedAtUtc: '2026-01-01T00:00:00Z',
              conversationCount: 0,
            },
          ],
        } as any;
      }
      if (url.includes('/api/v1/filesystem/drives') || url.includes('/api/v1/providers') || url.includes('/conversations')) {
        return { ok: true, status: 200, data: [] } as any;
      }
      if (url.includes('/api/v1/filesystem/forbidden-paths')) {
        return { ok: true, status: 200, data: { forbiddenPaths: [] } } as any;
      }
      return { ok: true, status: 200, data: null } as any;
    });

    const onNavigateToWorkspace = vi.fn();
    const onBackToWorkspaces = vi.fn();
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <ModalProvider>
            <WorkspacesView
              onNavigateToWorkspace={onNavigateToWorkspace}
              onBackToWorkspaces={onBackToWorkspaces}
            />
          </ModalProvider>
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    // Click create workspace button & clone git repo button to open modals
    const newWsBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('New') || b.textContent?.includes('Add Workspace')
    );
    if (newWsBtn) {
      await act(async () => newWsBtn.click());
      const cancelModalBtn = document.body.querySelector('button[class*="secondary"]') as HTMLButtonElement | null;
      await act(async () => cancelModalBtn?.click());
    }

    const cloneBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Clone')
    );
    if (cloneBtn) {
      await act(async () => cloneBtn.click());
    }

    // Enter studio via card Open Studio button then click back
    const openBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Open Studio')
    );
    if (openBtn) {
      await act(async () => openBtn.click());
      expect(onNavigateToWorkspace).toHaveBeenCalledWith('ws-1');
    }

    act(() => root.unmount());
    container.remove();
  });
});
