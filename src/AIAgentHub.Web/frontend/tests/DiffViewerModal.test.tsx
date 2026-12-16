import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { DiffViewerModal } from '../src/components/modals/DiffViewerModal';
import { DiffSideBySideView } from '../src/components/modals/diff/DiffSideBySideView';
import { FileChangeDto, SideBySideLine } from '../src/types/diff';
import { ToastProvider } from '../src/context/ToastContext';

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

  it('scrolls both split panes directly on Prev/Next change navigation in sideBySide mode', async () => {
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
  });
});
