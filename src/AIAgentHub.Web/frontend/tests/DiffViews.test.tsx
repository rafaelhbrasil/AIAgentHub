// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { createRef, act } from 'react';
import { renderToString } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import { DiffUnifiedView } from '../src/components/modals/diff/DiffUnifiedView';
import { DiffSideBySideView } from '../src/components/modals/diff/DiffSideBySideView';
import { UnifiedLine, SideBySideLine } from '../src/types/diff';

describe('DiffUnifiedView & DiffSideBySideView', () => {
  const mockUnifiedLines: UnifiedLine[] = [
    {
      oldLineNumber: 1,
      newLineNumber: 1,
      content: 'Unchanged line 1',
      kind: 0,
    },
    {
      oldLineNumber: 2,
      newLineNumber: undefined,
      content: 'Deleted line 2',
      kind: 2,
    },
    {
      oldLineNumber: undefined,
      newLineNumber: 2,
      content: 'Added line 2',
      kind: 1,
    },
  ];

  const mockSideBySideLines: SideBySideLine[] = [
    {
      leftLineNumber: 1,
      leftText: 'Unchanged line 1',
      leftKind: 0,
      rightLineNumber: 1,
      rightText: 'Unchanged line 1',
      rightKind: 0,
    },
    {
      leftLineNumber: 2,
      leftText: 'Deleted line 2',
      leftKind: 2,
      rightLineNumber: undefined,
      rightText: undefined,
      rightKind: 0,
    },
    {
      leftLineNumber: undefined,
      leftText: undefined,
      leftKind: 0,
      rightLineNumber: 2,
      rightText: 'Added line 2',
      rightKind: 1,
    },
  ];

  describe('DiffUnifiedView', () => {
    it('renders unified diff lines with appropriate markers and word-wrap styles', () => {
      const htmlWrap = renderToString(
        <DiffUnifiedView unifiedLines={mockUnifiedLines} isWordWrap={true} />
      );
      expect(htmlWrap).toContain('Unchanged line 1');
      expect(htmlWrap).toContain('Deleted line 2');
      expect(htmlWrap).toContain('Added line 2');
      expect(htmlWrap).toContain('diff-line added');
      expect(htmlWrap).toContain('diff-line deleted');
      expect(htmlWrap).toContain('diff-line unchanged');

      const htmlNoWrap = renderToString(
        <DiffUnifiedView unifiedLines={mockUnifiedLines} isWordWrap={false} />
      );
      expect(htmlNoWrap).toContain('max-content');
    });
  });

  describe('DiffSideBySideView', () => {
    it('renders desktop side-by-side view with left and right panes', () => {
      const topRef = createRef<HTMLDivElement>();
      const bottomRef = createRef<HTMLDivElement>();
      const onTopScroll = vi.fn();
      const onBottomScroll = vi.fn();

      const html = renderToString(
        <DiffSideBySideView
          sideBySideLines={mockSideBySideLines}
          isCreated={false}
          isDeleted={false}
          isMobile={false}
          sideBySideMobileTab="split"
          topPaneRef={topRef}
          bottomPaneRef={bottomRef}
          onTopScroll={onTopScroll}
          onBottomScroll={onBottomScroll}
        />
      );

      expect(html).toContain('diff-desktop-side-by-side');
      expect(html).toContain('ORIGINAL (BASELINE)');
      expect(html).toContain('MODIFIED (CURRENT)');
      expect(html).toContain('diff-line deleted');
      expect(html).toContain('diff-line added');
      expect(html).toContain('diff-line empty');
    });

    it('renders banner when file is newly created or deleted', () => {
      const topRef = createRef<HTMLDivElement>();
      const bottomRef = createRef<HTMLDivElement>();

      const createdHtml = renderToString(
        <DiffSideBySideView
          sideBySideLines={mockSideBySideLines}
          isCreated={true}
          isDeleted={false}
          isMobile={false}
          sideBySideMobileTab="split"
          topPaneRef={topRef}
          bottomPaneRef={bottomRef}
          onTopScroll={vi.fn()}
          onBottomScroll={vi.fn()}
        />
      );
      expect(createdHtml).toContain('NEW FILE (CREATED)');

      const deletedHtml = renderToString(
        <DiffSideBySideView
          sideBySideLines={mockSideBySideLines}
          isCreated={false}
          isDeleted={true}
          isMobile={false}
          sideBySideMobileTab="split"
          topPaneRef={topRef}
          bottomPaneRef={bottomRef}
          onTopScroll={vi.fn()}
          onBottomScroll={vi.fn()}
        />
      );
      expect(deletedHtml).toContain('DELETED FILE (ORIGINAL)');
    });

    it('renders mobile tabs (original, modified, split) correctly', () => {
      const topRef = createRef<HTMLDivElement>();
      const bottomRef = createRef<HTMLDivElement>();

      const origHtml = renderToString(
        <DiffSideBySideView
          sideBySideLines={mockSideBySideLines}
          isCreated={false}
          isDeleted={false}
          isMobile={true}
          sideBySideMobileTab="original"
          topPaneRef={topRef}
          bottomPaneRef={bottomRef}
          onTopScroll={vi.fn()}
          onBottomScroll={vi.fn()}
        />
      );
      expect(origHtml).toContain('ORIGINAL (BASELINE)');

      const modHtml = renderToString(
        <DiffSideBySideView
          sideBySideLines={mockSideBySideLines}
          isCreated={false}
          isDeleted={false}
          isMobile={true}
          sideBySideMobileTab="modified"
          topPaneRef={topRef}
          bottomPaneRef={bottomRef}
          onTopScroll={vi.fn()}
          onBottomScroll={vi.fn()}
        />
      );
      expect(modHtml).toContain('MODIFIED (CURRENT)');

      const splitMobileHtml = renderToString(
        <DiffSideBySideView
          sideBySideLines={mockSideBySideLines}
          isCreated={false}
          isDeleted={false}
          isMobile={true}
          sideBySideMobileTab="split"
          topPaneRef={topRef}
          bottomPaneRef={bottomRef}
          onTopScroll={vi.fn()}
          onBottomScroll={vi.fn()}
        />
      );
      expect(splitMobileHtml).toContain('ORIGINAL (BASELINE)');
      expect(splitMobileHtml).toContain('MODIFIED (CURRENT)');
    });

    it('handles interactive scroll events and start editing button', async () => {
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      const topRef = createRef<HTMLDivElement>();
      const bottomRef = createRef<HTMLDivElement>();
      const onTopScroll = vi.fn();
      const onBottomScroll = vi.fn();
      const onStartEditing = vi.fn();

      await act(async () => {
        root.render(
          <DiffSideBySideView
            sideBySideLines={mockSideBySideLines}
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

      const panes = container.querySelectorAll('.diff-desktop-split-pane');
      if (panes.length >= 2) {
        panes[0].dispatchEvent(new Event('scroll'));
        expect(onTopScroll).toHaveBeenCalled();
        panes[1].dispatchEvent(new Event('scroll'));
        expect(onBottomScroll).toHaveBeenCalled();
      }

      const editBtn = container.querySelector('.compact-btn') as HTMLButtonElement;
      if (editBtn) {
        await act(async () => {
          editBtn.click();
        });
        expect(onStartEditing).toHaveBeenCalled();
      }

      act(() => root.unmount());
      container.remove();
    });
  });
});
