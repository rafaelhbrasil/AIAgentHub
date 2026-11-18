// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { DashboardView } from '../src/components/dashboard/DashboardView';
import { ModalProvider } from '../src/context/ModalContext';
import { Modal } from '../src/components/common/Modal';
import { ToastProvider } from '../src/context/ToastContext';
import * as apiClient from '../src/services/apiClient';
import { WorkspaceDto } from '../src/types/workspace';
import { ProviderDto, ProviderStatus } from '../src/types/provider';

describe('DashboardView', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  const mockWorkspaces: WorkspaceDto[] = [
    {
      id: 'ws-1',
      name: 'Zebra Repo',
      path: 'D:/Code/Zebra',
      isFavorite: false,
      isArchived: false,
      conversationCount: 2,
      createdAtUtc: '2026-10-01T00:00:00Z',
      updatedAtUtc: '2026-10-01T00:00:00Z',
    },
    {
      id: 'ws-2',
      name: 'Alpha Repo',
      path: 'D:/Code/Alpha',
      isFavorite: true,
      isArchived: false,
      conversationCount: 5,
      createdAtUtc: '2026-10-01T00:00:00Z',
      updatedAtUtc: '2026-10-01T00:00:00Z',
    },
    {
      id: 'ws-3',
      name: 'Archived Repo',
      path: 'D:/Code/Archived',
      isFavorite: false,
      isArchived: true,
      conversationCount: 0,
      createdAtUtc: '2026-10-01T00:00:00Z',
      updatedAtUtc: '2026-10-01T00:00:00Z',
    },
  ];

  const mockProviders: ProviderDto[] = [
    {
      id: 'claude',
      displayName: 'Claude Code',
      description: '',
      isInstalled: true,
      capabilities: 0,
      supportedModels: [],
      status: ProviderStatus.Ready,
      message: 'Ready',
    },
    {
      id: 'codex',
      displayName: 'Codex',
      description: '',
      isInstalled: false,
      capabilities: 0,
      supportedModels: [],
      status: ProviderStatus.NotInstalled,
      message: 'Missing',
    },
  ];

  beforeEach(() => {
    vi.restoreAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    container.remove();
  });

  it('renders stats, sorts favorite workspaces first, opens workspace, and handles remove confirmation', async () => {
    let deleteOk = true;
    const apiSpy = vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string, opts?: any) => {
      if (url === '/api/v1/workspaces' && !opts) {
        return { ok: true, status: 200, data: mockWorkspaces } as any;
      }
      if (url === '/api/v1/providers') {
        return { ok: true, status: 200, data: mockProviders } as any;
      }
      if (url.startsWith('/api/v1/workspaces/') && opts?.method === 'DELETE') {
        return deleteOk ? ({ ok: true, status: 204 } as any) : ({ ok: false, status: 500 } as any);
      }
      if (url.startsWith('/api/v1/filesystem/browse')) {
        return { ok: true, status: 200, data: { currentPath: 'D:\\Code', parentPath: 'D:\\', entries: [] } } as any;
      }
      return { ok: true, status: 200, data: [] } as any;
    });

    const onOpenWorkspace = vi.fn();
    root = createRoot(container);

    await act(async () => {
      root!.render(
        <ToastProvider>
          <ModalProvider>
            <DashboardView onOpenWorkspace={onOpenWorkspace} />
            <Modal />
          </ModalProvider>
        </ToastProvider>
      );
    });

    expect(container.textContent).toContain('Managed Workspaces');
    expect(container.textContent).toContain('1 / 2');
    expect(container.textContent).toContain('Alpha Repo');
    expect(container.textContent).toContain('Zebra Repo');
    expect(container.textContent).not.toContain('Archived Repo');

    // Favorite Alpha Repo is rendered before Zebra Repo
    const rows = Array.from(container.querySelectorAll('.workspace-item-row'));
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Alpha Repo');
    expect(rows[1].textContent).toContain('Zebra Repo');

    // Open workspace
    await act(async () => {
      (rows[0].querySelector('.open-ws-btn') as HTMLButtonElement).click();
    });
    expect(onOpenWorkspace).toHaveBeenCalledWith('ws-2');

    // Remove workspace modal -> confirm success
    await act(async () => {
      (rows[0].querySelector('.remove-ws-btn') as HTMLButtonElement).click();
    });
    expect(container.textContent).toContain('Remove Workspace');
    await act(async () => {
      (container.querySelector('#confirmDeleteWsBtn') as HTMLButtonElement).click();
    });
    expect(apiSpy).toHaveBeenCalledWith('/api/v1/workspaces/ws-2', { method: 'DELETE' });

    // Remove workspace modal -> failure path
    deleteOk = false;
    await act(async () => {
      (container.querySelectorAll('.remove-ws-btn')[0] as HTMLButtonElement).click();
    });
    await act(async () => {
      (container.querySelector('#confirmDeleteWsBtn') as HTMLButtonElement).click();
    });

    // Open Create Workspace modal
    await act(async () => {
      (container.querySelector('#dashNewWsBtn') as HTMLButtonElement).click();
    });
    expect(container.textContent).toContain('Open or Create Workspace');
  });

  it('renders empty workspace message when no active workspaces exist', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockResolvedValue({ ok: true, status: 200, data: [] } as any);

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ToastProvider>
          <ModalProvider>
            <DashboardView onOpenWorkspace={vi.fn()} />
            <Modal />
          </ModalProvider>
        </ToastProvider>
      );
    });

    expect(container.textContent).toContain('No workspaces opened yet.');
  });
});
