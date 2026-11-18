// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { ConversationList } from '../src/components/workspaces/ConversationList';
import { ConversationDto, ConversationStatus } from '../src/types/conversation';

describe('ConversationList', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  const baseConvs: ConversationDto[] = [
    {
      id: 'c-unpinned-old',
      workspaceId: 'ws-1',
      title: 'Old Chat',
      providerId: 'claude',
      isPinned: false,
      status: ConversationStatus.Active,
      messageCount: 1,
      fileChangeCount: 0,
      createdAtUtc: '2026-10-01T00:00:00Z',
      updatedAtUtc: '2026-10-01T00:00:00Z',
    },
    {
      id: 'c-pinned',
      workspaceId: 'ws-1',
      title: 'Pinned Chat',
      providerId: 'claude',
      isPinned: true,
      status: ConversationStatus.Active,
      messageCount: 3,
      fileChangeCount: 1,
      createdAtUtc: '2026-10-02T00:00:00Z',
      updatedAtUtc: '2026-10-02T00:00:00Z',
      lastUserInteractionAtUtc: '2026-10-03T00:00:00Z',
    },
    {
      id: 'c-unpinned-new',
      workspaceId: 'ws-1',
      title: 'New Chat',
      providerId: 'claude',
      isPinned: false,
      status: ConversationStatus.Active,
      messageCount: 2,
      fileChangeCount: 0,
      createdAtUtc: '2026-10-04T00:00:00Z',
      updatedAtUtc: '2026-10-04T00:00:00Z',
    },
  ];

  beforeEach(() => {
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

  it('renders empty state when there are no conversations', async () => {
    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ConversationList
          conversations={[]}
          onSelectConversation={vi.fn()}
          onDeleteConversation={vi.fn()}
        />
      );
    });
    expect(container.textContent).toContain('No conversations yet');
  });

  it('sorts pinned first, renders sections, and handles select, pin, delete, and hover events', async () => {
    const onSelect = vi.fn();
    const onDelete = vi.fn();
    const onPin = vi.fn();

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ConversationList
          conversations={baseConvs}
          activeConversationId="c-pinned"
          onSelectConversation={onSelect}
          onDeleteConversation={onDelete}
          onTogglePin={onPin}
        />
      );
    });

    expect(container.textContent).toContain('Pinned');
    expect(container.textContent).toContain('Recent');

    const selectBtns = container.querySelectorAll<HTMLButtonElement>('.select-conv-btn');
    expect(selectBtns).toHaveLength(3);
    expect(selectBtns[0].textContent).toContain('Pinned Chat');
    expect(selectBtns[1].textContent).toContain('New Chat');
    expect(selectBtns[2].textContent).toContain('Old Chat');

    await act(async () => selectBtns[1].click());
    expect(onSelect).toHaveBeenCalledWith('c-unpinned-new');

    const pinBtns = container.querySelectorAll<HTMLButtonElement>('.pin-conv-btn');
    await act(async () => {
      pinBtns[0].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      pinBtns[0].dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
      pinBtns[1].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      pinBtns[1].dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
      pinBtns[0].click();
      pinBtns[1].click();
    });
    expect(onPin).toHaveBeenCalledWith('c-pinned', false);
    expect(onPin).toHaveBeenCalledWith('c-unpinned-new', true);

    const deleteBtns = container.querySelectorAll<HTMLButtonElement>('.delete-conv-btn');
    await act(async () => {
      deleteBtns[0].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      deleteBtns[0].dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
      deleteBtns[1].click();
    });
    expect(onDelete).toHaveBeenCalledWith('c-unpinned-new', 'New Chat');
  });
});
