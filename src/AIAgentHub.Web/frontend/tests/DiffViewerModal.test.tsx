// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { DiffViewerModal } from '../src/components/modals/DiffViewerModal';
import { DiffSideBySideView } from '../src/components/modals/diff/DiffSideBySideView';
import { FileChangeDto, SideBySideLine } from '../src/types/diff';
import { ToastProvider } from '../src/context/ToastContext';
import * as apiClient from '../src/services/apiClient';

describe('DiffViewerModal', () => {
  const mockChanges: FileChangeDto[] = [
    {
      id: 'diff-1',
      conversationId: 'conv-1',
      relativePath: 'src/main.ts',
      changeType: 'Modified',
      oldContent: 'console.log("old");',
      newContent: 'console.log("new");',
      isBinary: false,
    },
    {
      id: 'diff-2',
      conversationId: 'conv-1',
      relativePath: 'src/new-file.ts',
      changeType: 'Created',
      oldContent: null,
      newContent: 'const a = 1;',
      isBinary: false,
    },
  ];

  beforeEach(() => {
    vi.restoreAllMocks();
    if (typeof window !== 'undefined' && window.HTMLElement) {
      window.HTMLElement.prototype.scrollIntoView = vi.fn();
    }
  });

  it('renders modal with custom changes in side-by-side and unified views', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const handleClose = vi.fn();

    await act(async () => {
      root.render(
        <ToastProvider>
          <DiffViewerModal
            workspaceId="ws-123"
            customChanges={mockChanges}
            onClose={handleClose}
          />
        </ToastProvider>
      );
    });

    expect(container.textContent).toContain('Side-by-Side');
    expect(container.textContent).toContain('Accept Changes');
    expect(container.textContent).toContain('Edit Content');

    // Toggle view mode to unified
    const unifiedBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Unified')
    );
    if (unifiedBtn) {
      await act(async () => {
        unifiedBtn.click();
      });
      expect(container.textContent).toContain('Unified');
    }

    // Toggle Word Wrap
    const wrapBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Wrap')
    );
    if (wrapBtn) {
      await act(async () => {
        wrapBtn.click();
      });
    }

    // Switch active file
    const secondFile = Array.from(container.querySelectorAll('button, li')).find((el) =>
      el.textContent?.includes('src/new-file.ts')
    );
    if (secondFile) {
      await act(async () => {
        (secondFile as HTMLElement).click();
      });
      expect(container.textContent).toContain('src/new-file.ts');
    }

    // Close
    const closeBtn = container.querySelector('.modal-header button, button[title*="Close"]') as HTMLButtonElement;
    if (closeBtn) {
      await act(async () => {
        closeBtn.click();
      });
      expect(handleClose).toHaveBeenCalled();
    }

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('tests DiffSideBySideView variants for created, deleted, mobile and desktop split', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const lines: SideBySideLine[] = [
      {
        leftLineNumber: 1,
        leftText: 'const x = 1;',
        leftKind: 0,
        rightLineNumber: 1,
        rightText: 'const x = 2;',
        rightKind: 3,
      },
      {
        leftLineNumber: 2,
        leftText: 'const del = true;',
        leftKind: 2,
        rightLineNumber: null,
        rightText: null,
        rightKind: 0,
      },
      {
        leftLineNumber: null,
        leftText: null,
        leftKind: 0,
        rightLineNumber: 2,
        rightText: 'const added = true;',
        rightKind: 1,
      },
    ];

    const onStartEditing = vi.fn();
    const onTopScroll = vi.fn();
    const onBottomScroll = vi.fn();
    const topRef = { current: null } as any;
    const bottomRef = { current: null } as any;

    // 1. isCreated: true with onStartEditing
    await act(async () => {
      root.render(
        <DiffSideBySideView
          sideBySideLines={lines}
          isCreated={true}
          isDeleted={false}
          isMobile={false}
          sideBySideMobileTab="split"
          topPaneRef={topRef}
          bottomPaneRef={bottomRef}
          onTopScroll={onTopScroll}
          onBottomScroll={onBottomScroll}
          onStartEditing={onStartEditing}
        />
      );
    });
    expect(container.textContent).toContain('NEW FILE (CREATED)');
    const editBtnCreated = container.querySelector('button[title*="interactive editing"]') as HTMLButtonElement;
    expect(editBtnCreated).not.toBeNull();
    editBtnCreated?.click();
    expect(onStartEditing).toHaveBeenCalledTimes(1);

    // 2. isDeleted: true
    await act(async () => {
      root.render(
        <DiffSideBySideView
          sideBySideLines={lines}
          isCreated={false}
          isDeleted={true}
          isMobile={false}
          sideBySideMobileTab="split"
          topPaneRef={topRef}
          bottomPaneRef={bottomRef}
          onTopScroll={onTopScroll}
          onBottomScroll={onBottomScroll}
          onStartEditing={onStartEditing}
        />
      );
    });
    expect(container.textContent).toContain('DELETED FILE (ORIGINAL)');

    // 3. isMobile: true with onStartEditing
    await act(async () => {
      root.render(
        <DiffSideBySideView
          sideBySideLines={lines}
          isCreated={false}
          isDeleted={false}
          isMobile={true}
          sideBySideMobileTab="split"
          topPaneRef={topRef}
          bottomPaneRef={bottomRef}
          onTopScroll={onTopScroll}
          onBottomScroll={onBottomScroll}
          onStartEditing={onStartEditing}
        />
      );
    });
    expect(container.textContent).toContain('ORIGINAL (BASELINE)');
    expect(container.textContent).toContain('MODIFIED (CURRENT)');
    const editBtnMobile = container.querySelector('button[title*="interactive editing"]') as HTMLButtonElement;
    expect(editBtnMobile).not.toBeNull();
    editBtnMobile?.click();
    expect(onStartEditing).toHaveBeenCalledTimes(2);

    // 4. Desktop side by side with onStartEditing
    await act(async () => {
      root.render(
        <DiffSideBySideView
          sideBySideLines={lines}
          isCreated={false}
          isDeleted={false}
          isMobile={false}
          sideBySideMobileTab="split"
          topPaneRef={topRef}
          bottomPaneRef={bottomRef}
          onTopScroll={onTopScroll}
          onBottomScroll={onBottomScroll}
          onStartEditing={onStartEditing}
        />
      );
    });
    expect(container.textContent).toContain('ORIGINAL (BASELINE)');
    expect(container.textContent).toContain('MODIFIED (CURRENT)');
    const editBtnDesktop = container.querySelector('button[title*="interactive editing"]') as HTMLButtonElement;
    expect(editBtnDesktop).not.toBeNull();
    editBtnDesktop?.click();
    expect(onStartEditing).toHaveBeenCalledTimes(3);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('fetches file changes via conversationId and handles accept, revert, and keyboard shortcuts', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string, opts?: any) => {
      if (url.includes('/api/v1/diffs?') && !opts?.method) {
        return {
          ok: true,
          status: 200,
          data: mockChanges,
        } as any;
      }
      if (url.includes('/api/v1/diffs/diff-1?') && !opts?.method) {
        return {
          ok: true,
          status: 200,
          data: mockChanges[0],
        } as any;
      }
      if (url.includes('/accept')) {
        return { ok: true, status: 200, data: {} } as any;
      }
      if (url.includes('/reject')) {
        return { ok: true, status: 200, data: {} } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const handleClose = vi.fn();
    const handleRefresh = vi.fn();

    await act(async () => {
      root.render(
        <ToastProvider>
          <DiffViewerModal
            workspaceId="ws-123"
            conversationId="conv-456"
            onClose={handleClose}
            onRefreshWorkspace={handleRefresh}
          />
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(container.textContent).toContain('src/main.ts');
    expect(container.textContent).toContain('Accept Changes');

    // Trigger keyboard shortcuts
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F7', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F7', shiftKey: true, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true }));
    });

    // Accept change
    const acceptBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Accept Changes')
    );
    expect(acceptBtn).not.toBeUndefined();
    await act(async () => {
      acceptBtn?.click();
    });

    // Revert change
    const revertBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Reject & Rollback')
    );
    expect(revertBtn).not.toBeUndefined();
    await act(async () => {
      revertBtn?.click();
    });

    // Toggle word wrap
    const wrapBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Wrap') || b.textContent?.includes('No Wrap')
    );
    if (wrapBtn) {
      await act(async () => {
        wrapBtn.click();
      });
    }

    // Toggle fullscreen
    const fullscreenBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.title?.includes('Fullscreen') || b.textContent?.includes('⛶') || b.textContent?.includes('Fullscreen')
    );
    if (fullscreenBtn) {
      await act(async () => {
        fullscreenBtn.click();
      });
    }

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('handles Accept All and Reject All actions including API success and failure', async () => {
    let rejectAllSuccess = true;
    let acceptAllSuccess = true;

    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string, opts?: any) => {
      if (url.includes('/api/v1/diffs?') && !opts?.method) {
        return { ok: true, status: 200, data: mockChanges } as any;
      }
      if (url.includes('/api/v1/diffs/diff-1?') && !opts?.method) {
        return { ok: true, status: 200, data: mockChanges[0] } as any;
      }
      if (url.includes('/reject-all')) {
        return { ok: rejectAllSuccess, status: rejectAllSuccess ? 200 : 500, data: {} } as any;
      }
      if (url.includes('/accept-all')) {
        return { ok: acceptAllSuccess, status: acceptAllSuccess ? 200 : 500, data: {} } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const handleClose = vi.fn();
    const handleRefresh = vi.fn();

    // 1. Success on Accept All
    await act(async () => {
      root.render(
        <ToastProvider>
          <DiffViewerModal
            workspaceId="ws-123"
            conversationId="conv-456"
            onClose={handleClose}
            onRefreshWorkspace={handleRefresh}
          />
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    const acceptAllBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Accept All')
    );
    expect(acceptAllBtn).not.toBeUndefined();

    await act(async () => {
      acceptAllBtn?.click();
    });
    expect(handleClose).toHaveBeenCalled();
    expect(handleRefresh).toHaveBeenCalled();

    // 2. Success on Reject All
    handleClose.mockClear();
    handleRefresh.mockClear();

    await act(async () => {
      root.render(
        <ToastProvider>
          <DiffViewerModal
            workspaceId="ws-123"
            conversationId="conv-456"
            onClose={handleClose}
            onRefreshWorkspace={handleRefresh}
          />
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    const rejectAllBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Reject All')
    );
    expect(rejectAllBtn).not.toBeUndefined();

    await act(async () => {
      rejectAllBtn?.click();
    });
    expect(handleClose).toHaveBeenCalled();
    expect(handleRefresh).toHaveBeenCalled();

    // 3. Failure on Accept All & Reject All
    acceptAllSuccess = false;
    rejectAllSuccess = false;

    await act(async () => {
      root.render(
        <ToastProvider>
          <DiffViewerModal
            workspaceId="ws-123"
            conversationId="conv-456"
            onClose={handleClose}
            onRefreshWorkspace={handleRefresh}
          />
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    const failAcceptAllBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Accept All')
    );
    await act(async () => {
      failAcceptAllBtn?.click();
    });

    const failRejectAllBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Reject All')
    );
    await act(async () => {
      failRejectAllBtn?.click();
    });

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('handles empty customChanges and empty fetchChanges responses', async () => {
    const handleClose = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    // Empty customChanges
    await act(async () => {
      root.render(
        <ToastProvider>
          <DiffViewerModal workspaceId="ws-123" customChanges={[]} onClose={handleClose} />
        </ToastProvider>
      );
    });
    expect(handleClose).toHaveBeenCalledTimes(1);

    // Empty fetchChanges
    vi.spyOn(apiClient, 'apiFetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [],
    } as any);

    await act(async () => {
      root.render(
        <ToastProvider>
          <DiffViewerModal workspaceId="ws-123" conversationId="conv-empty" onClose={handleClose} />
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(handleClose).toHaveBeenCalledTimes(2);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('handles interactive editing, saving content and failure responses', async () => {
    let acceptSuccess = false;
    let rejectSuccess = false;

    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string, opts?: any) => {
      if (url.includes('/api/v1/diffs?') && !opts?.method) {
        return { ok: true, status: 200, data: [mockChanges[0]] } as any;
      }
      if (url.includes('/api/v1/diffs/diff-1?') && !opts?.method) {
        return { ok: true, status: 200, data: mockChanges[0] } as any;
      }
      if (url.includes('/accept')) {
        return { ok: acceptSuccess, status: acceptSuccess ? 200 : 500, data: {} } as any;
      }
      if (url.includes('/reject')) {
        return { ok: rejectSuccess, status: rejectSuccess ? 200 : 500, data: {} } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const handleClose = vi.fn();

    await act(async () => {
      root.render(
        <ToastProvider>
          <DiffViewerModal workspaceId="ws-123" conversationId="conv-1" onClose={handleClose} />
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    // Enter editing mode
    const editBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Edit Content')
    );
    if (editBtn) {
      await act(async () => {
        editBtn.click();
      });
      expect(container.textContent).toContain('Save & Accept');
    }

    // Try Save & Accept when API fails
    const saveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Save & Accept')
    );
    await act(async () => {
      saveBtn?.click();
    });

    // Try Reject when API fails
    const rejectBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Reject & Rollback')
    );
    await act(async () => {
      rejectBtn?.click();
    });

    // Now make accept and reject succeed
    acceptSuccess = true;
    rejectSuccess = true;

    await act(async () => {
      saveBtn?.click();
    });
    expect(handleClose).toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('navigates files and hunks via buttons and scroll targets, and supports mobile initialization', async () => {
    // Test mobile width initialization branch
    const originalInnerWidth = window.innerWidth;
    window.innerWidth = 500;

    const changesWithHunks: FileChangeDto[] = [
      {
        id: 'diff-hunk-1',
        conversationId: 'conv-1',
        relativePath: 'src/file1.ts',
        changeType: 'Modified',
        oldContent: 'const a = 1;',
        newContent: 'const a = 2;',
        isBinary: false,
        sideBySideLines: [
          {
            leftLineNumber: 1,
            leftText: 'const a = 1;',
            leftKind: 2,
            rightLineNumber: 1,
            rightText: 'const a = 2;',
            rightKind: 1,
          },
        ],
        unifiedLines: [
          { kind: 2, content: 'const a = 1;', oldLineNumber: 1, newLineNumber: null },
          { kind: 1, content: 'const a = 2;', oldLineNumber: null, newLineNumber: 1 },
        ],
      },
      {
        id: 'diff-hunk-2',
        conversationId: 'conv-1',
        relativePath: 'src/file2.ts',
        changeType: 'Modified',
        oldContent: 'const b = 1;',
        newContent: 'const b = 2;',
        isBinary: false,
      },
    ];

    const container = document.createElement('div');
    document.body.appendChild(container);

    // Create target hunk elements to verify scrollToHunk execution
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <DiffViewerModal
            workspaceId="ws-123"
            customChanges={changesWithHunks}
            onClose={vi.fn()}
          />
        </ToastProvider>
      );
    });

    // In mobile mode, viewMode defaults to 'unified'
    expect(container.textContent).toContain('src/file1.ts');

    // Click Next File button
    const nextFileBtn = container.querySelector('button[title*="Next File"]') as HTMLButtonElement;
    expect(nextFileBtn).not.toBeNull();
    await act(async () => {
      nextFileBtn?.click();
    });
    expect(container.textContent).toContain('src/file2.ts');

    // Click Prev File button
    const prevFileBtn = container.querySelector('button[title*="Previous File"]') as HTMLButtonElement;
    expect(prevFileBtn).not.toBeNull();
    await act(async () => {
      prevFileBtn?.click();
    });
    expect(container.textContent).toContain('src/file1.ts');

    // Switch to side-by-side to test side-by-side scrollToHunk
    const sideBySideBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Side-by-Side')
    );
    if (sideBySideBtn) {
      await act(async () => {
        sideBySideBtn.click();
      });
    }

    // Click next change button
    const nextChangeBtn = container.querySelector('button[title*="Next Change"]') as HTMLButtonElement;
    if (nextChangeBtn) {
      await act(async () => {
        nextChangeBtn.click();
      });
      const splitPanes = container.querySelectorAll('.diff-mobile-split-pane, .diff-desktop-split-pane');
      expect(splitPanes.length > 0 || (window.HTMLElement.prototype.scrollIntoView as any).mock.calls.length > 0).toBe(true);
    }

    // Click prev change button
    const prevChangeBtn = container.querySelector('button[title*="Previous Change"]') as HTMLButtonElement;
    if (prevChangeBtn) {
      await act(async () => {
        prevChangeBtn.click();
      });
    }

    // Toggle fullscreen and test Escape
    const fullscreenBtn = container.querySelector('button[title*="Fullscreen"]') as HTMLButtonElement;
    if (fullscreenBtn) {
      await act(async () => {
        fullscreenBtn.click();
      });
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
    }

    act(() => {
      root.unmount();
    });
    container.remove();
    window.innerWidth = originalInnerWidth;
  });

  it('renders binary file diff correctly using DiffBinaryView', async () => {
    const binaryChange: FileChangeDto = {
      id: 'diff-bin-1',
      conversationId: 'conv-1',
      relativePath: 'assets/logo.png',
      changeType: 'Modified',
      oldContent: null,
      newContent: null,
      isBinary: true,
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const handleClose = vi.fn();

    await act(async () => {
      root.render(
        <ToastProvider>
          <DiffViewerModal
            workspaceId="ws-123"
            customChanges={[binaryChange]}
            onClose={handleClose}
          />
        </ToastProvider>
      );
    });

    expect(container.textContent).toContain('Original');
    expect(container.textContent).toContain('Modified');
    expect(container.textContent).toContain('assets/logo.png');
    const images = container.querySelectorAll('img');
    expect(images).toHaveLength(2);
    expect(images[0].getAttribute('alt')).toBe('Original binary preview');
    expect(images[1].getAttribute('alt')).toBe('Modified binary preview');

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('scrolls both split panes directly on Prev/Next change navigation in sideBySide mode', async () => {
    const prevInnerWidth = window.innerWidth;
    window.innerWidth = 1024;
    const multiHunkDiff: FileChangeDto = {
      id: 'diff-split-1',
      conversationId: 'conv-1',
      relativePath: 'src/app.ts',
      changeType: 'Modified',
      oldContent: 'a\nb\nc\nd\ne\nf',
      newContent: 'a\nB\nc\nd\nE\nf',
      isBinary: false,
      sideBySideLines: [
        { leftLineNumber: 1, leftText: 'a', leftKind: 0, rightLineNumber: 1, rightText: 'a', rightKind: 0 },
        { leftLineNumber: 2, leftText: 'b', leftKind: 2, rightLineNumber: 2, rightText: 'B', rightKind: 1 },
        { leftLineNumber: 3, leftText: 'c', leftKind: 0, rightLineNumber: 3, rightText: 'c', rightKind: 0 },
        { leftLineNumber: 4, leftText: 'd', leftKind: 0, rightLineNumber: 4, rightText: 'd', rightKind: 0 },
        { leftLineNumber: 5, leftText: 'e', leftKind: 2, rightLineNumber: 5, rightText: 'E', rightKind: 1 },
        { leftLineNumber: 6, leftText: 'f', leftKind: 0, rightLineNumber: 6, rightText: 'f', rightKind: 0 },
      ],
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <ToastProvider>
          <DiffViewerModal
            workspaceId="ws-1"
            customChanges={[multiHunkDiff]}
            initialFileChangeId="diff-split-1"
            onClose={vi.fn()}
          />
        </ToastProvider>
      );
    });

    const panes = container.querySelectorAll('.diff-desktop-split-pane') as NodeListOf<HTMLDivElement>;
    expect(panes.length).toBe(2);

    // Mock bounding rects and clientHeight so scrollPaneToElement computes distinct scrollTop values per hunk
    Object.defineProperty(panes[0], 'clientHeight', { value: 200, configurable: true });
    Object.defineProperty(panes[1], 'clientHeight', { value: 200, configurable: true });
    panes[0].getBoundingClientRect = () => ({ top: 0, left: 0, right: 400, bottom: 200, width: 400, height: 200, x: 0, y: 0, toJSON: () => {} });
    panes[1].getBoundingClientRect = () => ({ top: 0, left: 400, right: 800, bottom: 200, width: 400, height: 200, x: 400, y: 0, toJSON: () => {} });

    const leftHunk2 = container.querySelector('#diff-line-left-4') as HTMLElement;
    const rightHunk2 = container.querySelector('#diff-line-right-4') as HTMLElement;
    leftHunk2.getBoundingClientRect = () => ({ top: 500, left: 0, right: 400, bottom: 520, width: 400, height: 20, x: 0, y: 500, toJSON: () => {} });
    rightHunk2.getBoundingClientRect = () => ({ top: 500, left: 400, right: 800, bottom: 520, width: 400, height: 20, x: 400, y: 500, toJSON: () => {} });

    const nextBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Next')
    ) as HTMLButtonElement;
    expect(nextBtn).not.toBeUndefined();

    await act(async () => {
      nextBtn.click();
    });

    // Target: 0 + 500 - 200/2 + 20/2 = 410
    expect(panes[0].scrollTop).toBe(410);
    expect(panes[1].scrollTop).toBe(410);

    act(() => {
      root.unmount();
    });
    container.remove();
    window.innerWidth = prevInnerWidth;
  });
});

