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
      expect(window.HTMLElement.prototype.scrollIntoView).toHaveBeenCalled();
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
});

