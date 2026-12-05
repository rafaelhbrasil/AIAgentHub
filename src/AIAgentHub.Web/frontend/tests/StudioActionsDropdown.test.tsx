// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { StudioActionsDropdown } from '../src/components/workspaces/studio/StudioActionsDropdown';
import { ToastProvider } from '../src/context/ToastContext';
import { ConversationDetailDto } from '../src/types/conversation';

describe('StudioActionsDropdown', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  const mockConv: ConversationDetailDto = {
    id: 'conv-42',
    workspaceId: 'ws-7',
    title: 'My Chat',
    providerId: 'claude-code',
    isPinned: false,
    effort: 'medium',
    messages: [],
    createdAtUtc: '2026-10-01T00:00:00Z',
    updatedAtUtc: '2026-10-01T00:00:00Z',
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
  });

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    container.remove();
  });

  it('renders nothing when closed and fires all actions when open with activeConversation', async () => {
    const callbacks = {
      onClose: vi.fn(),
      onNewConversation: vi.fn(),
      onOpenDiffs: vi.fn(),
      onDownloadZip: vi.fn(),
      onSwitchProvider: vi.fn(),
      onEffortChange: vi.fn(),
      onDeleteConversation: vi.fn(),
    };

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ToastProvider>
          <StudioActionsDropdown
            isOpen={false}
            activeConversation={mockConv}
            workspaceId="ws-7"
            {...callbacks}
          />
        </ToastProvider>
      );
    });
    expect(container.querySelector('.studio-actions-dropdown')).toBeNull();

    await act(async () => {
      root!.render(
        <ToastProvider>
          <StudioActionsDropdown
            isOpen={true}
            activeConversation={mockConv}
            workspaceId="ws-7"
            isStreaming={false}
            {...callbacks}
          />
        </ToastProvider>
      );
    });

    await act(async () => (container.querySelector('#newConvBtn') as HTMLButtonElement).click());
    await act(async () => (container.querySelector('#switchProviderDropdownBtn') as HTMLButtonElement).click());
    await act(async () => (container.querySelector('#viewDiffsBtn') as HTMLButtonElement).click());
    await act(async () => (container.querySelector('#downloadZipDropdownBtn') as HTMLButtonElement).click());
    await act(async () => (container.querySelector('#copyConvLinkBtn') as HTMLButtonElement).click());
    await act(async () => (container.querySelector('#copyConvIdBtn') as HTMLButtonElement).click());
    await act(async () => (container.querySelector('#deleteCurrentConvBtn') as HTMLButtonElement).click());
    expect(container.querySelector('.dropdown-backdrop')).toBeNull();
    await act(async () => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });

    const effortSelect = container.querySelector('#convEffortSelect') as HTMLSelectElement;
    await act(async () => {
      effortSelect.value = 'high';
      effortSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(callbacks.onNewConversation).toHaveBeenCalledTimes(1);
    expect(callbacks.onSwitchProvider).toHaveBeenCalledTimes(1);
    expect(callbacks.onOpenDiffs).toHaveBeenCalledTimes(1);
    expect(callbacks.onDownloadZip).toHaveBeenCalledTimes(1);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('/workspaces/ws-7/conversations/conv-42'));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('conv-42');
    expect(callbacks.onEffortChange).toHaveBeenCalledWith('high');
    expect(callbacks.onDeleteConversation).toHaveBeenCalledWith('conv-42', 'My Chat');
    expect(callbacks.onClose).toHaveBeenCalled();
  });

  it('disables switch provider when streaming and hides conversation actions when null', async () => {
    const onSwitchProvider = vi.fn();
    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ToastProvider>
          <StudioActionsDropdown
            isOpen={true}
            onClose={vi.fn()}
            activeConversation={mockConv}
            workspaceId="ws-7"
            isStreaming={true}
            onNewConversation={vi.fn()}
            onOpenDiffs={vi.fn()}
            onDownloadZip={vi.fn()}
            onSwitchProvider={onSwitchProvider}
            onEffortChange={vi.fn()}
            onDeleteConversation={vi.fn()}
          />
        </ToastProvider>
      );
    });

    const switchBtn = container.querySelector('#switchProviderDropdownBtn') as HTMLButtonElement;
    expect(switchBtn.disabled).toBe(true);
    await act(async () => switchBtn.click());
    expect(onSwitchProvider).not.toHaveBeenCalled();

    await act(async () => {
      root!.render(
        <ToastProvider>
          <StudioActionsDropdown
            isOpen={true}
            onClose={vi.fn()}
            activeConversation={null}
            workspaceId="ws-7"
            onNewConversation={vi.fn()}
            onOpenDiffs={vi.fn()}
            onDownloadZip={vi.fn()}
            onEffortChange={vi.fn()}
            onDeleteConversation={vi.fn()}
          />
        </ToastProvider>
      );
    });

    expect(container.querySelector('#copyConvLinkBtn')).toBeNull();
    expect((container.querySelector('#viewDiffsBtn') as HTMLButtonElement).disabled).toBe(true);
  });
});
