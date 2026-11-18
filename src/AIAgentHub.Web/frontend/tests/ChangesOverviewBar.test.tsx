// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { ChangesOverviewBar } from '../src/components/workspaces/ChangesOverviewBar';
import { DiffChangeType, FileChangeDto } from '../src/types/diff';

describe('ChangesOverviewBar', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  const makeChanges = (count: number): FileChangeDto[] =>
    Array.from({ length: count }, (_, idx) => {
      let changeType = DiffChangeType.Modified;
      let relativePath = `src/folder/file${idx}.ts`;
      if (idx === 0) {
        changeType = DiffChangeType.Created;
        relativePath = 'README.md';
      } else if (idx === 1) {
        changeType = DiffChangeType.Deleted;
        relativePath = 'src\\legacy\\old.ts';
      }
      return {
        id: `fc-${idx}`,
        conversationId: 'conv-1',
        relativePath,
        changeType,
        isBinary: false,
      };
    });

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

  it('renders collapsed state with zero and single file and handles toggle/review actions', async () => {
    const onToggleOpen = vi.fn();
    const onOpenFullDiff = vi.fn();

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ChangesOverviewBar
          fileChanges={[]}
          isOpen={false}
          onToggleOpen={onToggleOpen}
          onSelectFile={vi.fn()}
          onOpenFullDiff={onOpenFullDiff}
          onAcceptAll={vi.fn().mockResolvedValue(undefined)}
          onRejectAll={vi.fn().mockResolvedValue(undefined)}
        />
      );
    });

    expect(container.querySelector('.changes-review-pill-btn')).toBeNull();
    await act(async () => {
      (container.querySelector('.changes-icon-btn') as HTMLButtonElement).click();
    });
    expect(onToggleOpen).toHaveBeenCalledTimes(1);

    await act(async () => {
      root!.render(
        <ChangesOverviewBar
          fileChanges={makeChanges(1)}
          isOpen={false}
          onToggleOpen={onToggleOpen}
          onSelectFile={vi.fn()}
          onOpenFullDiff={onOpenFullDiff}
          onAcceptAll={vi.fn().mockResolvedValue(undefined)}
          onRejectAll={vi.fn().mockResolvedValue(undefined)}
        />
      );
    });

    expect(container.textContent).toContain('1 file changed');
    await act(async () => {
      (container.querySelector('.changes-review-pill-btn') as HTMLButtonElement).click();
    });
    expect(onToggleOpen).toHaveBeenCalledTimes(2);

    const reviewBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Review Changes')
    )!;
    await act(async () => reviewBtn.click());
    expect(onOpenFullDiff).toHaveBeenCalledTimes(1);
  });

  it('renders expanded state for empty and >8 file changes with badges, file select, accept/reject all', async () => {
    const onToggleOpen = vi.fn();
    const onSelectFile = vi.fn();
    const onOpenFullDiff = vi.fn();
    const onAcceptAll = vi.fn().mockResolvedValue(undefined);
    const onRejectAll = vi.fn().mockResolvedValue(undefined);

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ChangesOverviewBar
          fileChanges={[]}
          isOpen={true}
          onToggleOpen={onToggleOpen}
          onSelectFile={onSelectFile}
          onOpenFullDiff={onOpenFullDiff}
          onAcceptAll={onAcceptAll}
          onRejectAll={onRejectAll}
        />
      );
    });

    expect(container.textContent).toContain('No modified files recorded in this conversation yet.');

    await act(async () => {
      root!.render(
        <ChangesOverviewBar
          fileChanges={makeChanges(10)}
          isOpen={true}
          onToggleOpen={onToggleOpen}
          onSelectFile={onSelectFile}
          onOpenFullDiff={onOpenFullDiff}
          onAcceptAll={onAcceptAll}
          onRejectAll={onRejectAll}
        />
      );
    });

    expect(container.textContent).toContain('10 Files With Changes');
    expect(container.textContent).toContain('+ Created');
    expect(container.textContent).toContain('- Deleted');
    expect(container.textContent).toContain('Modified');
    expect(container.querySelectorAll('.changes-file-item')).toHaveLength(8);
    expect(container.textContent).toContain('View all 10 changed files in full diff reviewer');

    await act(async () => {
      (container.querySelectorAll('.changes-file-item')[0] as HTMLButtonElement).click();
      (container.querySelector('.changes-view-all-link') as HTMLButtonElement).click();
      (container.querySelector('.changes-back-btn') as HTMLButtonElement).click();
      Array.from(container.querySelectorAll('button'))
        .find((b) => b.textContent === 'Accept all')!
        .click();
      Array.from(container.querySelectorAll('button'))
        .find((b) => b.textContent === 'Reject all')!
        .click();
    });

    expect(onSelectFile).toHaveBeenCalledWith('fc-0');
    expect(onOpenFullDiff).toHaveBeenCalledTimes(1);
    expect(onToggleOpen).toHaveBeenCalledTimes(1);
    expect(onAcceptAll).toHaveBeenCalledTimes(1);
    expect(onRejectAll).toHaveBeenCalledTimes(1);
  });
});
