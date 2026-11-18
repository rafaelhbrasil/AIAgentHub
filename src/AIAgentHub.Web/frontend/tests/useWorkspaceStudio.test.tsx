import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { useWorkspaceStudio, UseWorkspaceStudioProps } from '../src/components/workspaces/studio/useWorkspaceStudio';
import { WorkspaceDto } from '../src/types/workspace';
import { ConversationDto, ConversationDetailDto, MessageRole } from '../src/types/conversation';
import { ProviderStatus } from '../src/types/provider';
import { ToastProvider } from '../src/context/ToastContext';
import { ModalProvider } from '../src/context/ModalContext';
import { Modal } from '../src/components/common/Modal';
import * as apiClient from '../src/services/apiClient';
import { signalRService } from '../src/services/signalrService';

describe('useWorkspaceStudio Hook', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    vi.restoreAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);

    vi.spyOn(signalRService, 'joinConversation').mockImplementation(() => {});
    vi.spyOn(signalRService, 'leaveConversation').mockImplementation(() => {});
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    container.remove();
  });

  const mockWorkspace: WorkspaceDto = {
    id: 'ws-test-101',
    name: 'Test Project',
    path: '/path/to/project',
    createdAtUtc: new Date().toISOString(),
    updatedAtUtc: new Date().toISOString(),
    conversationCount: 1,
    settings: {
      defaultProviderId: 'claude-code',
      defaultModelId: 'claude-3-5-sonnet',
    },
  };

  const mockConvs: ConversationDto[] = [
    {
      id: 'conv-101',
      workspaceId: 'ws-test-101',
      title: 'Active Chat',
      providerId: 'claude-code',
      modelId: 'claude-3-5-sonnet',
      isPinned: false,
      messageCount: 2,
      fileChangeCount: 0,
      createdAtUtc: new Date(Date.now() - 10000).toISOString(),
      updatedAtUtc: new Date(Date.now() - 1000).toISOString(),
    },
  ];

  const mockDetail: ConversationDetailDto = {
    id: 'conv-101',
    workspaceId: 'ws-test-101',
    title: 'Active Chat',
    providerId: 'claude-code',
    modelId: 'claude-3-5-sonnet',
    isPinned: false,
    isRunning: false,
    messages: [
      {
        id: 'msg-1',
        conversationId: 'conv-101',
        role: MessageRole.User,
        content: 'Hello AI',
        createdAtUtc: new Date().toISOString(),
      },
    ],
    createdAtUtc: new Date().toISOString(),
    updatedAtUtc: new Date().toISOString(),
  };

  const setupApiMocks = () => {
    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string, _opts?: any) => {
      if (url.includes('/api/v1/filesystem/tree')) {
        return {
          ok: true,
          status: 200,
          data: {
            name: 'root',
            relativePath: '',
            isDirectory: true,
            children: [{ name: 'index.ts', relativePath: 'index.ts', isDirectory: false }],
          },
        };
      }
      if (url.includes('/api/v1/conversations?workspaceId=')) {
        return { ok: true, status: 200, data: mockConvs };
      }
      if (url.includes('/api/v1/git/status')) {
        return {
          ok: true,
          status: 200,
          data: {
            isGitInstalled: true,
            isRepository: true,
            currentBranch: 'main',
            ahead: 0,
            behind: 0,
            staged: [],
            modified: [],
            untracked: [],
          },
        };
      }
      if (url.includes('/api/v1/conversations/conv-101/prompt')) {
        if (url.includes('/api/v1/providers') && !url.includes('/models') && !url.includes('/status')) {
        return { ok: true, status: 200, data: [] };
      }
      return { ok: true, status: 200, data: {} };
      }
      if (url.includes('/api/v1/conversations/conv-101/abort')) {
        if (url.includes('/api/v1/providers') && !url.includes('/models') && !url.includes('/status')) {
        return { ok: true, status: 200, data: [] };
      }
      return { ok: true, status: 200, data: {} };
      }
      if (url.includes('/api/v1/conversations/conv-101/pin')) {
        if (url.includes('/api/v1/providers') && !url.includes('/models') && !url.includes('/status')) {
        return { ok: true, status: 200, data: [] };
      }
      return { ok: true, status: 200, data: {} };
      }
      if (url.includes('/api/v1/conversations/conv-101/model')) {
        if (url.includes('/api/v1/providers') && !url.includes('/models') && !url.includes('/status')) {
        return { ok: true, status: 200, data: [] };
      }
      return { ok: true, status: 200, data: {} };
      }
      if (url.includes('/sessions')) {
        return { ok: true, status: 200, data: [] } as any;
      }
      if (url.includes('/switch-config')) {
        return { ok: true, status: 200, data: { recentMessageCounts: [5, 10] } } as any;
      }
      if (url.includes('/api/v1/conversations/conv-101')) {
        return { ok: true, status: 200, data: mockDetail };
      }
      if (url.includes('/api/v1/diffs?conversationId=')) {
        return { ok: true, status: 200, data: [] };
      }
      if (url.includes('/api/v1/diffs/accept-all')) {
        if (url.includes('/api/v1/providers') && !url.includes('/models') && !url.includes('/status')) {
        return { ok: true, status: 200, data: [] };
      }
      return { ok: true, status: 200, data: {} };
      }
      if (url.includes('/api/v1/diffs/reject-all')) {
        if (url.includes('/api/v1/providers') && !url.includes('/models') && !url.includes('/status')) {
        return { ok: true, status: 200, data: [] };
      }
      return { ok: true, status: 200, data: {} };
      }
      if (url.includes('/api/v1/providers/claude-code/models')) {
        return {
          ok: true,
          status: 200,
          data: [{ id: 'claude-3-5-sonnet', displayName: 'Claude 3.5 Sonnet', isDisplayed: true }],
        };
      }
      if (url.includes('/api/v1/providers/claude-code/status')) {
        return {
          ok: true,
          status: 200,
          data: { providerId: 'claude-code', status: ProviderStatus.Ready },
        };
      }
      if (url.includes('/api/v1/providers') && !url.includes('/models') && !url.includes('/status')) {
        return { ok: true, status: 200, data: [] };
      }
      return { ok: true, status: 200, data: {} };
    });
  };

  it('fetches workspace data, selects target conversation, and joins SignalR room', async () => {
    setupApiMocks();
    let hookResult: ReturnType<typeof useWorkspaceStudio> | undefined;

    const TestHarness: React.FC<UseWorkspaceStudioProps> = (props) => {
      hookResult = useWorkspaceStudio(props);
      return <div>Active: {hookResult.activeConversation?.title}</div>;
    };

    await act(async () => {
      root = createRoot(container);
      root.render(
        <ToastProvider>
          <ModalProvider>
            <Modal />
            <TestHarness workspace={mockWorkspace} initialConversationId="conv-101" />
          </ModalProvider>
        </ToastProvider>
      );
    });

    expect(hookResult?.activeConversation?.id).toBe('conv-101');
    expect(hookResult?.conversations).toHaveLength(1);
    expect(hookResult?.treeData?.children).toHaveLength(1);
    expect(signalRService.joinConversation).toHaveBeenCalledWith('conv-101');
  });

  it('handles sending prompt, updating local messages, and aborting stream', async () => {
    setupApiMocks();
    let hookResult: ReturnType<typeof useWorkspaceStudio> | undefined;

    const TestHarness: React.FC<UseWorkspaceStudioProps> = (props) => {
      hookResult = useWorkspaceStudio(props);
      return (
        <div>
          <button id="sendBtn" onClick={() => hookResult?.handleSendPrompt('New user prompt')}>
            Send
          </button>
          <button id="abortBtn" onClick={() => hookResult?.handleAbort()}>
            Abort
          </button>
        </div>
      );
    };

    await act(async () => {
      root = createRoot(container);
      root.render(
        <ToastProvider>
          <ModalProvider>
            <Modal />
            <TestHarness workspace={mockWorkspace} initialConversationId="conv-101" />
          </ModalProvider>
        </ToastProvider>
      );
    });

    const sendBtn = container.querySelector('#sendBtn') as HTMLButtonElement;
    await act(async () => {
      sendBtn.click();
    });

    expect(hookResult?.isStreaming).toBe(true);
    expect(hookResult?.activeConversation?.messages.some((m) => m.content === 'New user prompt')).toBe(true);

    const abortBtn = container.querySelector('#abortBtn') as HTMLButtonElement;
    await act(async () => {
      abortBtn.click();
    });

    expect(hookResult?.isStreaming).toBe(false);
  });

  it('handles model and reasoning effort adjustments', async () => {
    setupApiMocks();
    let hookResult: ReturnType<typeof useWorkspaceStudio> | undefined;

    const TestHarness: React.FC<UseWorkspaceStudioProps> = (props) => {
      hookResult = useWorkspaceStudio(props);
      return (
        <div>
          <button id="modelBtn" onClick={() => hookResult?.handleModelChange('claude-3-opus')}>
            Set Model
          </button>
          <button id="effortBtn" onClick={() => hookResult?.handleEffortChange('high')}>
            Set Effort
          </button>
        </div>
      );
    };

    await act(async () => {
      root = createRoot(container);
      root.render(
        <ToastProvider>
          <ModalProvider>
            <Modal />
            <TestHarness workspace={mockWorkspace} initialConversationId="conv-101" />
          </ModalProvider>
        </ToastProvider>
      );
    });

    await act(async () => {
      (container.querySelector('#modelBtn') as HTMLButtonElement).click();
    });
    expect(hookResult?.activeConversation?.modelId).toBe('claude-3-opus');

    await act(async () => {
      (container.querySelector('#effortBtn') as HTMLButtonElement).click();
    });
    expect(hookResult?.activeConversation?.effort).toBe('high');
  });

  it('handles pinning conversation and diffs accept-all and reject-all', async () => {
    setupApiMocks();
    let hookResult: ReturnType<typeof useWorkspaceStudio> | undefined;

    const TestHarness: React.FC<UseWorkspaceStudioProps> = (props) => {
      hookResult = useWorkspaceStudio(props);
      return (
        <div>
          <button id="pinBtn" onClick={() => hookResult?.handleTogglePin('conv-101', true)}>
            Pin
          </button>
          <button id="acceptBtn" onClick={() => hookResult?.handleAcceptAllChanges()}>
            Accept All
          </button>
          <button id="rejectBtn" onClick={() => hookResult?.handleRejectAllChanges()}>
            Reject All
          </button>
        </div>
      );
    };

    await act(async () => {
      root = createRoot(container);
      root.render(
        <ToastProvider>
          <ModalProvider>
            <Modal />
            <TestHarness workspace={mockWorkspace} initialConversationId="conv-101" />
          </ModalProvider>
        </ToastProvider>
      );
    });

    await act(async () => {
      (container.querySelector('#pinBtn') as HTMLButtonElement).click();
    });
    expect(hookResult?.activeConversation?.isPinned).toBe(true);

    await act(async () => {
      (container.querySelector('#acceptBtn') as HTMLButtonElement).click();
    });
    expect(hookResult?.isChangesOverviewOpen).toBe(false);

    await act(async () => {
      (container.querySelector('#rejectBtn') as HTMLButtonElement).click();
    });
    expect(hookResult?.isChangesOverviewOpen).toBe(false);
  });

  it('handles UI navigation, mobile tab, and modal launcher callbacks', async () => {
    setupApiMocks();
    let hookResult: ReturnType<typeof useWorkspaceStudio> | undefined;

    const TestHarness: React.FC<UseWorkspaceStudioProps> = (props) => {
      hookResult = useWorkspaceStudio(props);
      return (
        <div>
          <button id="mobileTabBtn" onClick={() => hookResult?.setMobileTab('git')}>
            Tab Git
          </button>
          <button id="actionsMenuBtn" onClick={() => hookResult?.setShowActionsMenu(true)}>
            Menu
          </button>
          <button id="gitOpenBtn" onClick={() => hookResult?.setIsGitOpen(true)}>
            Git Open
          </button>
          <button id="createConvBtn" onClick={() => hookResult?.handleCreateConversation()}>
            Create Conv
          </button>
          <button id="deleteConvBtn" onClick={() => hookResult?.handleDeleteConversation('conv-101', 'Active Chat')}>
            Delete Conv
          </button>
          <button id="diffsBtn" onClick={() => hookResult?.handleOpenDiffs()}>
            Diffs
          </button>
        </div>
      );
    };

    await act(async () => {
      root = createRoot(container);
      root.render(
        <ToastProvider>
          <ModalProvider>
            <Modal />
            <TestHarness workspace={mockWorkspace} initialConversationId="conv-101" />
          </ModalProvider>
        </ToastProvider>
      );
    });

    act(() => {
      (container.querySelector('#mobileTabBtn') as HTMLButtonElement).click();
    });
    expect(hookResult?.mobileTab).toBe('git');

    act(() => {
      (container.querySelector('#actionsMenuBtn') as HTMLButtonElement).click();
    });
    expect(hookResult?.showActionsMenu).toBe(true);

    act(() => {
      (container.querySelector('#gitOpenBtn') as HTMLButtonElement).click();
    });
    expect(hookResult?.isGitOpen).toBe(true);

    act(() => {
      (container.querySelector('#createConvBtn') as HTMLButtonElement).click();
    });
    expect(document.body.textContent).toContain('Start New Conversation');

    act(() => {
      (container.querySelector('#diffsBtn') as HTMLButtonElement).click();
    });
    expect(document.body.textContent).toContain('Changed Files & Diff Reviewer');

    act(() => {
      (container.querySelector('#deleteConvBtn') as HTMLButtonElement).click();
    });
    expect(document.body.textContent).toContain('Delete Conversation');

    const confirmDeleteBtn = document.body.querySelector('button.btn-danger') as HTMLButtonElement;
    if (confirmDeleteBtn) {
      await act(async () => {
        confirmDeleteBtn.click();
      });
      expect(hookResult?.conversations).toHaveLength(0);
    }
  });

  it('handles preview file, code editor modal, switch provider states, and ZIP download with skipped files', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string, opts?: any) => {
      if (url.includes('/api/v1/filesystem/tree')) {
        return {
          ok: true,
          status: 200,
          data: {
            name: 'root',
            relativePath: '',
            isDirectory: true,
            children: [
              { name: 'src', relativePath: 'src', isDirectory: true, children: [{ name: 'app.ts', relativePath: 'src/app.ts', isDirectory: false }] },
            ],
          },
        } as any;
      }
      if (url.includes('/api/v1/conversations?workspaceId=')) {
        return { ok: true, status: 200, data: mockConvs } as any;
      }
      if (url.includes('/api/v1/git/status')) {
        return { ok: true, status: 200, data: { isGitInstalled: true, isRepository: true, currentBranch: 'main', ahead: 0, behind: 0, staged: [], modified: [], untracked: [] } } as any;
      }
      if (url.includes('/sessions')) {
        return { ok: true, status: 200, data: [] } as any;
      }
      if (url.includes('/switch-config')) {
        return { ok: true, status: 200, data: { recentMessageCounts: [5, 10] } } as any;
      }
      if (url.includes('/api/v1/conversations/conv-101')) {
        return { ok: true, status: 200, data: mockDetail } as any;
      }
      if (url.includes('/api/v1/preview')) {
        return url.includes('missing.txt')
          ? ({ ok: false, status: 404 } as any)
          : ({ ok: true, status: 200, data: { renderedHtml: '<pre>hello</pre>', rawText: 'hello' } } as any);
      }
      if (url.includes('/api/v1/filesystem/file')) {
        return { ok: true, status: 200, data: { content: 'const x = 1;', isBinary: false } } as any;
      }
      if (url.includes('/api/v1/diffs')) {
        return { ok: true, status: 200, data: [] } as any;
      }
      if (url.includes('/api/v1/providers/claude-code/models')) {
        return { ok: true, status: 200, data: [] } as any;
      }
      if (url.includes('/api/v1/providers') && !url.includes('/models') && !url.includes('/status')) {
        return { ok: true, status: 200, data: [] } as any;
      }
      if (opts?.method === 'POST' && url === '/api/v1/conversations') {
        return { ok: true, status: 201, data: { ...mockConvs[0], id: 'conv-new', title: 'New' } } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    const createObjectUrlSpy = vi.fn().mockReturnValue('blob:zip-url');
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(window.URL, 'createObjectURL', { value: createObjectUrlSpy, configurable: true });
    Object.defineProperty(window.URL, 'revokeObjectURL', { value: revokeObjectUrlSpy, configurable: true });
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({ ok: false, status: 500 } as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({ 'X-Skipped-Files': JSON.stringify(['locked.bin']) }),
        blob: async () => new Blob(['zip'], { type: 'application/zip' }),
      } as Response);

    let hookResult: ReturnType<typeof useWorkspaceStudio> | undefined;
    const TestHarness: React.FC<UseWorkspaceStudioProps> = (props) => {
      hookResult = useWorkspaceStudio(props);
      return null;
    };

    await act(async () => {
      root = createRoot(container);
      root.render(
        <ToastProvider>
          <ModalProvider>
            <Modal />
            <TestHarness workspace={mockWorkspace} initialConversationId="conv-101" />
          </ModalProvider>
        </ToastProvider>
      );
    });

    // Preview file error & success
    await act(async () => {
      await hookResult?.handlePreviewFile('missing.txt');
      await hookResult?.handlePreviewFile('src/app.ts');
    });
    expect(document.body.textContent).toContain('Preview: src/app.ts');

    // Open code editor modal directly
    await act(async () => {
      hookResult?.handleOpenEditor('src/app.ts');
    });
    expect(document.body.textContent).toContain('Code Editor: src/app.ts');

    // Switch provider modal (normal)
    await act(async () => {
      hookResult?.handleOpenSwitchProvider();
    });
    expect(document.body.textContent).toContain('Switch AI Provider');

    // Switch provider modal when SwitchingProvider status
    await act(async () => {
      signalRService.onConversationEvent?.({ conversationId: 'conv-101', eventName: 'conversation.started' });
    });
    // Blocked while streaming
    await act(async () => {
      hookResult?.handleOpenSwitchProvider();
    });

    // SignalR events: heartbeat, streamChunk, diffCreated, permissionRequested, completed, aborted, other conv
    await act(async () => {
      signalRService.onConversationEvent?.({
        conversationId: 'conv-101',
        eventName: 'conversation.heartbeat',
        data: { message: 'Thinking...' },
      });
      signalRService.onStreamChunk?.({ conversationId: 'conv-101', chunk: 'Hello ' });
      signalRService.onStreamChunk?.({ conversationId: 'other-conv', chunk: 'Ignored' });
      signalRService.onConversationEvent?.({ conversationId: 'other-conv', eventName: 'conversation.started' });
      signalRService.onConversationEvent?.({ conversationId: 'other-conv', eventName: 'conversation.completed' });
      signalRService.onPermissionRequested?.({
        id: 'perm-9',
        conversationId: 'conv-101',
        providerId: 'claude-code',
        type: 'WriteFile',
        target: 'a.ts',
        reason: 'Edit',
      });
      signalRService.onDiffCreated?.({ conversationId: 'conv-101', relativePath: 'src/app.ts' });
      signalRService.onConversationEvent?.({ conversationId: 'conv-101', eventName: 'conversation.completed' });
      signalRService.onReconnected?.();
    });

    // Visibility change triggers re-join
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    // Download ZIP fail then success with skipped files header
    await act(async () => {
      await hookResult?.handleDownloadZip();
      await hookResult?.handleDownloadZip();
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(createObjectUrlSpy).toHaveBeenCalled();
    expect(revokeObjectUrlSpy).toHaveBeenCalled();
    expect(document.body.textContent).toContain('Inaccessible Files Skipped');
  });

  it('handles sendPrompt quota exceeded, unauthenticated, and conflict responses', async () => {
    let providerStatus = ProviderStatus.QuotaExceeded;
    let promptStatus = 409;

    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string) => {
      if (url.includes('/api/v1/filesystem/tree')) return { ok: true, status: 200, data: { name: 'r', relativePath: '', isDirectory: true, children: [] } } as any;
      if (url.includes('/api/v1/conversations?workspaceId=')) return { ok: true, status: 200, data: mockConvs } as any;
      if (url.includes('/api/v1/git/status')) return { ok: true, status: 200, data: null } as any;
      if (url.includes('/api/v1/conversations/conv-101/prompt')) return { ok: false, status: promptStatus, error: promptStatus === 409 ? 'already running' : 'Server error' } as any;
      if (url.includes('/api/v1/conversations/conv-101')) return { ok: true, status: 200, data: mockDetail } as any;
      if (url.includes('/api/v1/providers/claude-code/status')) {
        return {
          ok: true,
          status: 200,
          data: { providerId: 'claude-code', status: providerStatus, quotaResetsAt: '2026-12-01T00:00:00Z' },
        } as any;
      }
      return { ok: true, status: 200, data: [] } as any;
    });

    let hookResult: ReturnType<typeof useWorkspaceStudio> | undefined;
    const TestHarness: React.FC<UseWorkspaceStudioProps> = (props) => {
      hookResult = useWorkspaceStudio(props);
      return null;
    };

    await act(async () => {
      root = createRoot(container);
      root.render(
        <ToastProvider>
          <ModalProvider>
            <Modal />
            <TestHarness workspace={mockWorkspace} initialConversationId="conv-101" />
          </ModalProvider>
        </ToastProvider>
      );
    });

    await act(async () => {
      await hookResult?.handleSendPrompt('Blocked by quota');
    });
    expect(hookResult?.isStreaming).toBe(false);

    providerStatus = ProviderStatus.Unauthenticated;
    await act(async () => {
      await hookResult?.handleSendPrompt('Blocked by auth');
    });
    expect(hookResult?.isStreaming).toBe(false);

    providerStatus = ProviderStatus.Ready;
    await act(async () => {
      await hookResult?.handleSendPrompt('Conflict prompt');
    });
    expect(hookResult?.isStreaming).toBe(true);

    promptStatus = 500;
    await act(async () => {
      await hookResult?.handleSendPrompt('Server error prompt');
    });
    expect(hookResult?.isStreaming).toBe(false);
  });

  it('handles SwitchingProvider abort modal, create conversation submit, and error branches', async () => {
    let createOk = true;
    let pinOk = false;
    let abortOk = false;

    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string, opts?: any) => {
      if (url.includes('/api/v1/filesystem/tree')) return { ok: true, status: 200, data: { name: 'r', relativePath: '', isDirectory: true, children: [] } } as any;
      if (url.includes('/api/v1/conversations?workspaceId=')) return { ok: true, status: 200, data: mockConvs } as any;
      if (url.includes('/api/v1/git/status')) return { ok: true, status: 200, data: null } as any;
      if (url.includes('/pin')) return { ok: pinOk, status: pinOk ? 200 : 500 } as any;
      if (url.includes('/abort')) {
        if (!abortOk) throw new Error('Abort failed');
        return { ok: true, status: 200 } as any;
      }
      if (url === '/api/v1/conversations' && opts?.method === 'POST') {
        return createOk
          ? ({ ok: true, status: 201, data: { ...mockConvs[0], id: 'conv-created', title: 'Created' } } as any)
          : ({ ok: false, status: 400, error: 'Create failed' } as any);
      }
      if (url.includes('/api/v1/conversations/conv-101')) {
        return { ok: true, status: 200, data: { ...mockDetail, status: 1 } } as any;
      }
      if (url.includes('/api/v1/conversations/conv-created')) {
        return { ok: true, status: 200, data: { ...mockDetail, id: 'conv-created', title: 'Created' } } as any;
      }
      if (url.includes('/api/v1/providers/claude-code/models')) return { ok: true, status: 200, data: [] } as any;
      if (url.includes('/api/v1/providers') && !url.includes('/models')) {
        return {
          ok: true,
          status: 200,
          data: [
            {
              id: 'claude-code',
              displayName: 'Claude Code',
              description: '',
              isInstalled: true,
              capabilities: 0,
              supportedModels: [],
              status: ProviderStatus.Ready,
            },
          ],
        } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    let hookResult: ReturnType<typeof useWorkspaceStudio> | undefined;
    const TestHarness: React.FC<UseWorkspaceStudioProps> = (props) => {
      hookResult = useWorkspaceStudio(props);
      return null;
    };

    await act(async () => {
      root = createRoot(container);
      root.render(
        <ToastProvider>
          <ModalProvider>
            <Modal />
            <TestHarness workspace={mockWorkspace} initialConversationId="conv-101" />
          </ModalProvider>
        </ToastProvider>
      );
    });

    // SwitchingProvider status opens AbortMigrationModal
    await act(async () => {
      hookResult?.handleOpenSwitchProvider();
    });
    expect(document.body.textContent).toContain('Provider Migration in Progress');

    // Pin failure & abort exception & null model
    await act(async () => {
      await hookResult?.handleTogglePin('conv-101', true);
      await hookResult?.handleAbort();
      await hookResult?.handleModelChange('');
      await hookResult?.handleEffortChange('');
    });

    // Open CreateConversationModal and submit (success then fail)
    await act(async () => {
      hookResult?.handleCreateConversation();
    });
    const titleInput = document.body.querySelector('input[type="text"]') as HTMLInputElement | null;
    const form = document.body.querySelector('#modalContainer form') as HTMLFormElement | null;
    if (titleInput && form) {
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        setter.call(titleInput, 'Brand New Chat');
        titleInput.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
      expect(hookResult?.conversations.some((c) => c.id === 'conv-created')).toBe(true);
    }

    createOk = false;
    await act(async () => {
      hookResult?.handleCreateConversation();
    });
    const form2 = document.body.querySelector('#modalContainer form') as HTMLFormElement | null;
    if (form2) {
      await act(async () => {
        form2.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      });
    }
  });
});
