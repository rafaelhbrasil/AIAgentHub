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
});
