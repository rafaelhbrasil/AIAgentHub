import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { WorkspaceStudioView } from '../src/components/workspaces/WorkspaceStudioView';
import { WorkspaceDto } from '../src/types/workspace';
import { ToastProvider } from '../src/context/ToastContext';
import { ModalProvider } from '../src/context/ModalContext';
import * as studioHook from '../src/components/workspaces/studio/useWorkspaceStudio';

describe('WorkspaceStudioView', () => {
  const mockWorkspace: WorkspaceDto = {
    id: 'ws-test-123',
    name: 'Test Workspace',
    path: 'D:/Code/TestWS',
    conversationCount: 2,
    createdAtUtc: '2026-10-18T00:00:00Z',
    updatedAtUtc: '2026-10-18T00:00:00Z',
  };

  const defaultStudioState: ReturnType<typeof studioHook.useWorkspaceStudio> = {
    treeData: {
      name: 'root',
      fullPath: 'D:/Code/TestWS',
      relativePath: '',
      isDirectory: true,
      children: [
        { name: 'file1.ts', fullPath: 'D:/Code/TestWS/file1.ts', relativePath: 'file1.ts', isDirectory: false },
        {
          name: 'sub',
          fullPath: 'D:/Code/TestWS/sub',
          relativePath: 'sub',
          isDirectory: true,
          children: [
            { name: 'file2.ts', fullPath: 'D:/Code/TestWS/sub/file2.ts', relativePath: 'sub/file2.ts', isDirectory: false },
          ],
        },
      ],
    },
    conversations: [
      {
        id: 'conv-1',
        workspaceId: mockWorkspace.id,
        title: 'Conversation 1',
        provider: 'gemini',
        model: 'gemini-1.5-pro',
        createdAt: '2026-10-18T00:00:00Z',
        updatedAt: '2026-10-18T00:00:00Z',
        messages: [],
      } as any,
    ],
    activeConversation: {
      id: 'conv-1',
      workspaceId: mockWorkspace.id,
      title: 'Conversation 1',
      provider: 'gemini',
      model: 'gemini-1.5-pro',
      createdAt: '2026-10-18T00:00:00Z',
      updatedAt: '2026-10-18T00:00:00Z',
      messages: [],
    } as any,
    fileChanges: [],
    isChangesOverviewOpen: false,
    setIsChangesOverviewOpen: vi.fn(),
    models: [{ id: 'gemini-1.5-pro', displayName: 'Gemini 1.5 Pro' }],
    streamingContent: '',
    heartbeatMessages: [],
    isStreaming: false,
    isRefreshingTree: false,
    mobileTab: 'chat',
    setMobileTab: vi.fn(),
    showActionsMenu: false,
    setShowActionsMenu: vi.fn(),
    fetchFileTree: vi.fn(),
    fetchFileChanges: vi.fn(),
    fetchWorkspaceData: vi.fn(),
    selectConversationById: vi.fn(),
    handleCreateConversation: vi.fn(),
    handleDeleteConversation: vi.fn(),
    handleTogglePin: vi.fn(),
    handleOpenSwitchProvider: vi.fn(),
    handlePreviewFile: vi.fn(),
    handleOpenDiffs: vi.fn(),
    handleAcceptAllChanges: vi.fn(),
    handleRejectAllChanges: vi.fn(),
    handleModelChange: vi.fn(),
    handleEffortChange: vi.fn(),
    handleAbort: vi.fn(),
    handleSendPrompt: vi.fn(),
    handleDownloadZip: vi.fn(),
    isGitOpen: false,
    setIsGitOpen: vi.fn(),
    fetchGitStatus: vi.fn(),
    gitStatus: {
      isGitInstalled: true,
      isRepository: true,
      currentBranch: 'main',
      ahead: 0,
      behind: 0,
      staged: [],
      modified: [],
      untracked: [],
    },
    handleOpenEditor: vi.fn(),
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  it('renders StudioHeader and mobile switcher tabs and switches studio mode', async () => {
    vi.spyOn(studioHook, 'useWorkspaceStudio').mockReturnValue(defaultStudioState);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <ToastProvider>
          <ModalProvider>
            <WorkspaceStudioView workspace={mockWorkspace} onBack={vi.fn()} />
          </ModalProvider>
        </ToastProvider>
      );
    });

    expect(container.querySelector('.studio-root')).not.toBeNull();
    expect(container.querySelector('.studio-mobile-nav')).not.toBeNull();

    // Verify mobile switcher buttons
    const chatBtn = container.querySelectorAll('.studio-mobile-nav button')[0] as HTMLButtonElement;
    const filesBtn = container.querySelectorAll('.studio-mobile-nav button')[1] as HTMLButtonElement;
    const gitBtn = container.querySelectorAll('.studio-mobile-nav button')[2] as HTMLButtonElement;

    expect(chatBtn.textContent).toContain('Chat');
    expect(filesBtn.textContent).toContain('Files (2) / Chats (1)');
    expect(gitBtn.textContent?.trim()).toBe('Git');

    await act(async () => {
      gitBtn.click();
    });
    expect(defaultStudioState.setMobileTab).toHaveBeenCalledWith('git');

    await act(async () => {
      filesBtn.click();
    });
    expect(defaultStudioState.setMobileTab).toHaveBeenCalledWith('sidebar');

    await act(async () => {
      chatBtn.click();
    });
    expect(defaultStudioState.setMobileTab).toHaveBeenCalledWith('chat');

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('preserves chat input draft when switching to Git tab and back to Chat', async () => {
    vi.spyOn(studioHook, 'useWorkspaceStudio').mockReturnValue(defaultStudioState);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <ToastProvider>
          <ModalProvider>
            <WorkspaceStudioView workspace={mockWorkspace} onBack={vi.fn()} />
          </ModalProvider>
        </ToastProvider>
      );
    });

    const textarea = container.querySelector('#chatPanel textarea') as HTMLTextAreaElement;
    expect(textarea).not.toBeNull();

    // Simulate user typing into ChatInputBar
    await act(async () => {
      const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
      nativeSetter?.call(textarea, 'Unsent draft message');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(textarea.value).toBe('Unsent draft message');

    const chatBtn = container.querySelectorAll('.studio-mobile-nav button')[0] as HTMLButtonElement;
    const gitBtn = container.querySelectorAll('.studio-mobile-nav button')[2] as HTMLButtonElement;

    // Switch to Git tab
    await act(async () => {
      gitBtn.click();
    });
    const chatPanelWhileGit = container.querySelector('#chatPanel');
    expect(chatPanelWhileGit).not.toBeNull();
    expect(chatPanelWhileGit?.classList.contains('panel-hidden')).toBe(true);
    expect(container.querySelector('#gitWorkbenchPanel')).not.toBeNull();

    // Switch back to Chat tab
    await act(async () => {
      chatBtn.click();
    });
    const chatPanelAfterReturn = container.querySelector('#chatPanel');
    expect(chatPanelAfterReturn?.classList.contains('panel-hidden')).toBe(false);
    expect((container.querySelector('#chatPanel textarea') as HTMLTextAreaElement).value).toBe('Unsent draft message');

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('highlights only Files tab when switching from Git to Files', async () => {
    let currentTab: 'chat' | 'sidebar' | 'git' = 'chat';
    const setMobileTab = vi.fn<React.Dispatch<React.SetStateAction<'chat' | 'sidebar' | 'git'>>>((action) => {
      currentTab = typeof action === 'function' ? action(currentTab) : action;
    });
    vi.spyOn(studioHook, 'useWorkspaceStudio').mockImplementation(() => ({
      ...defaultStudioState,
      mobileTab: currentTab,
      setMobileTab,
    }));

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const renderView = async () => {
      await act(async () => {
        root.render(
          <ToastProvider>
            <ModalProvider>
              <WorkspaceStudioView workspace={mockWorkspace} onBack={vi.fn()} />
            </ModalProvider>
          </ToastProvider>
        );
      });
    };

    await renderView();
    const getButtons = () => container.querySelectorAll('.studio-mobile-nav button') as NodeListOf<HTMLButtonElement>;

    // Click Git -> only Git is highlighted
    await act(async () => {
      getButtons()[2].click();
    });
    await renderView();
    expect(getButtons()[2].classList.contains('btn-primary')).toBe(true);
    expect(getButtons()[1].classList.contains('btn-primary')).toBe(false);

    // Click Files -> only Files is highlighted, Git is btn-secondary
    await act(async () => {
      getButtons()[1].click();
    });
    await renderView();
    expect(getButtons()[1].classList.contains('btn-primary')).toBe(true);
    expect(getButtons()[2].classList.contains('btn-primary')).toBe(false);
    expect(getButtons()[2].classList.contains('btn-secondary')).toBe(true);

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
