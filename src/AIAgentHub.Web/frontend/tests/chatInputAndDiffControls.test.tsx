// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { ChatInputBar } from '../src/components/workspaces/ChatInputBar';
import { DiffControlsBar } from '../src/components/modals/diff/DiffControlsBar';
import { StudioHeader } from '../src/components/workspaces/studio/StudioHeader';
import { StudioActionsDropdown } from '../src/components/workspaces/studio/StudioActionsDropdown';
import { ToastProvider } from '../src/context/ToastContext';
import * as apiClient from '../src/services/apiClient';
import { FileChangeDto, DiffChangeType } from '../src/types/diff';
import { WorkspaceDto } from '../src/types/workspace';
import { ConversationDetailDto } from '../src/types/conversation';
import { ChangeHunk } from '../src/components/modals/diff/diffViewerUtils';

const setNativeTextareaValue = (textarea: HTMLTextAreaElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  setter?.call(textarea, value);
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('ChatInputBar & DiffControlsBar & StudioHeader', () => {
  describe('ChatInputBar', () => {
    it('renders Send button and hides Abort button when isStreaming is false', () => {
      const html = renderToString(
        <ChatInputBar
          onSend={vi.fn()}
          isStreaming={false}
          onAbort={vi.fn()}
        />
      );

      expect(html).toContain('id="sendPromptBtn"');
      expect(html).not.toContain('id="abortBtn"');
    });

    it('renders Abort button and hides Send button when isStreaming is true', () => {
      const html = renderToString(
        <ChatInputBar
          onSend={vi.fn()}
          isStreaming={true}
          onAbort={vi.fn()}
        />
      );

      expect(html).toContain('id="abortBtn"');
      expect(html).not.toContain('id="sendPromptBtn"');
    });

    it('interactively handles typing, sending via click and Enter key, and abort button', async () => {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1200 });
      delete (window as any).ontouchstart;
      delete (Object.getPrototypeOf(window) as any).ontouchstart;
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      const onSend = vi.fn();
      const onAbort = vi.fn();

      await act(async () => {
        root.render(
          <ChatInputBar
            onSend={onSend}
            isStreaming={false}
            onAbort={onAbort}
            workspaceFiles={['src/index.ts', 'src/app.tsx']}
          />
        );
      });

      const textarea = container.querySelector('#chatInput') as HTMLTextAreaElement;
      expect(textarea).not.toBeNull();

      // Type message
      await act(async () => {
        setNativeTextareaValue(textarea, 'Refactor database');
      });

      // Click Send button
      const sendBtn = container.querySelector('#sendPromptBtn') as HTMLButtonElement;
      expect(sendBtn).not.toBeNull();
      await act(async () => {
        sendBtn.click();
      });

      expect(onSend).toHaveBeenCalledWith('Refactor database');

      // Test trigger autocomplete with /
      await act(async () => {
        setNativeTextareaValue(textarea, '/test');
      });

      // Press Enter to send
      await act(async () => {
        setNativeTextareaValue(textarea, 'Another prompt');
      });
      await act(async () => {
        textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });

      expect(onSend).toHaveBeenCalledWith('Another prompt');

      // Re-render in streaming mode and click Abort
      await act(async () => {
        root.render(
          <ChatInputBar
            onSend={onSend}
            isStreaming={true}
            onAbort={onAbort}
          />
        );
      });

      const abortBtn = container.querySelector('#abortBtn') as HTMLButtonElement;
      expect(abortBtn).not.toBeNull();
      await act(async () => {
        abortBtn.click();
      });

      expect(onAbort).toHaveBeenCalled();

      act(() => root.unmount());
      container.remove();
    });

    it('handles autocomplete keyboard navigation, selection, and mobile behavior', async () => {
      window.HTMLElement.prototype.scrollIntoView = vi.fn();
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1200 });
      delete (window as any).ontouchstart;
      delete (Object.getPrototypeOf(window) as any).ontouchstart;
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      const onSend = vi.fn();

      await act(async () => {
        root.render(
          <ChatInputBar
            onSend={onSend}
            isStreaming={false}
            onAbort={vi.fn()}
            workspaceFiles={['src/index.ts', 'src/app.tsx']}
          />
        );
      });

      const textarea = container.querySelector('#chatInput') as HTMLTextAreaElement;

      // Trigger file autocomplete with @
      await act(async () => {
        setNativeTextareaValue(textarea, '@');
      });

      // Press ArrowDown and ArrowUp
      await act(async () => {
        textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      });
      await act(async () => {
        textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
      });

      // Press Escape to close autocomplete
      await act(async () => {
        textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });

      // Trigger @ again and select with Tab
      await act(async () => {
        setNativeTextareaValue(textarea, '@app');
      });
      await act(async () => {
        textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      });

      // Test mobile device Enter does not send
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 500 });
      await act(async () => {
        setNativeTextareaValue(textarea, 'mobile message');
      });
      await act(async () => {
        textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
      expect(onSend).not.toHaveBeenCalled();

      act(() => root.unmount());
      container.remove();
    });
  });

  describe('DiffControlsBar', () => {
    const sampleDiff: FileChangeDto = {
      id: 'diff-1',
      conversationId: 'conv-1',
      relativePath: 'src/app.ts',
      changeType: DiffChangeType.Modified,
      oldContent: 'const a = 1;',
      newContent: 'const a = 2;',
      additionsCount: 1,
      deletionsCount: 1,
      isBinary: false,
    };

    const sampleHunks: ChangeHunk[] = [
      { id: 1, startIndex: 0, endIndex: 1 },
      { id: 2, startIndex: 5, endIndex: 7 },
      { id: 3, startIndex: 10, endIndex: 11 },
    ];

    it('renders 1 / 3 directly instead of 3 diffs when activeHunkIndex is -1', () => {
      const html = renderToString(
        <DiffControlsBar
          activeDiff={sampleDiff}
          changes={[sampleDiff]}
          currentFileIndex={0}
          isFullscreen={false}
          isEditing={false}
          changeHunks={sampleHunks}
          activeHunkIndex={-1}
          isWordWrap={false}
          viewMode="sideBySide"
          sideBySideMobileTab="split"
          onPrevFile={vi.fn()}
          onNextFile={vi.fn()}
          onSelectChange={vi.fn()}
          onPrevChange={vi.fn()}
          onNextChange={vi.fn()}
          onToggleWordWrap={vi.fn()}
          onSetViewMode={vi.fn()}
          onSetFullscreen={vi.fn()}
          onSetSideBySideMobileTab={vi.fn()}
        />
      );

      expect(html).toContain('1 / 3');
      expect(html).not.toContain('3 diffs');
      expect(html).toContain('app.ts');
      expect(html).toContain('src/');
    });

    it('renders 2 / 3 when activeHunkIndex is 1', () => {
      const html = renderToString(
        <DiffControlsBar
          activeDiff={sampleDiff}
          changes={[sampleDiff]}
          currentFileIndex={0}
          isFullscreen={false}
          isEditing={false}
          changeHunks={sampleHunks}
          activeHunkIndex={1}
          isWordWrap={false}
          viewMode="sideBySide"
          sideBySideMobileTab="split"
          onPrevFile={vi.fn()}
          onNextFile={vi.fn()}
          onSelectChange={vi.fn()}
          onPrevChange={vi.fn()}
          onNextChange={vi.fn()}
          onToggleWordWrap={vi.fn()}
          onSetViewMode={vi.fn()}
          onSetFullscreen={vi.fn()}
          onSetSideBySideMobileTab={vi.fn()}
        />
      );

      expect(html).toContain('2 / 3');
    });

    it('renders file dropdown with path truncation on right and without filename truncation or badge omission', () => {
      const secondDiff: FileChangeDto = {
        id: 'diff-2',
        conversationId: 'conv-1',
        relativePath: 'very/long/nested/directory/path/AnotherLongFileNameComponent.tsx',
        changeType: DiffChangeType.Created,
        oldContent: '',
        newContent: 'export const X = 1;',
        additionsCount: 15,
        deletionsCount: 0,
        isBinary: false,
      };

      const html = renderToString(
        <DiffControlsBar
          activeDiff={sampleDiff}
          changes={[sampleDiff, secondDiff]}
          currentFileIndex={0}
          isFullscreen={false}
          isEditing={false}
          changeHunks={sampleHunks}
          activeHunkIndex={0}
          isWordWrap={false}
          viewMode="sideBySide"
          sideBySideMobileTab="split"
          onPrevFile={vi.fn()}
          onNextFile={vi.fn()}
          onSelectChange={vi.fn()}
          onPrevChange={vi.fn()}
          onNextChange={vi.fn()}
          onToggleWordWrap={vi.fn()}
          onSetViewMode={vi.fn()}
          onSetFullscreen={vi.fn()}
          onSetSideBySideMobileTab={vi.fn()}
          initialDropdownOpen={true}
        />
      );

      // Dropdown menu is rendered
      expect(html).toContain('diff-files-dropdown-menu');
      expect(html).toContain('diff-files-dropdown-item');

      // Filename and path are present
      expect(html).toContain('AnotherLongFileNameComponent.tsx');
      expect(html).toContain('very/long/nested/directory/path/');

      // Badges and counts are present and not omitted
      expect(html).toContain('Created');
      expect(html).toContain('+15');

      // The dir path must have direction:rtl and <bdo dir="ltr"> for leading ellipsis on the left
      expect(html).toContain('direction:rtl');
      expect(html).toContain('<bdo dir="ltr">');

      // Filename must NOT have text-overflow: ellipsis
      // (The strong element for the filename should only have font and flex-shrink, not text-overflow)
      expect(html).not.toMatch(/<strong[^>]*AnotherLongFileNameComponent\.tsx[^>]*text-overflow:\s*ellipsis/);
    });

    it('handles interactive dropdown toggle, file selection, copy path, click outside, and Escape key', async () => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: vi.fn().mockResolvedValue(undefined) },
        configurable: true,
      });
      const secondDiff: FileChangeDto = {
        id: 'diff-2',
        conversationId: 'conv-1',
        relativePath: 'src/other.ts',
        changeType: DiffChangeType.Deleted,
        isBinary: false,
      };
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      const onSelectChange = vi.fn();
      const onPrevFile = vi.fn();
      const onNextFile = vi.fn();
      const onPrevChange = vi.fn();
      const onNextChange = vi.fn();
      const onToggleWordWrap = vi.fn();
      const onSetViewMode = vi.fn();
      const onSetFullscreen = vi.fn();
      const onSetSideBySideMobileTab = vi.fn();

      await act(async () => {
        root.render(
          <ToastProvider>
            <DiffControlsBar
              activeDiff={sampleDiff}
              changes={[sampleDiff, secondDiff]}
              currentFileIndex={0}
              isFullscreen={false}
              isEditing={false}
              changeHunks={sampleHunks}
              activeHunkIndex={0}
              isWordWrap={false}
              viewMode="sideBySide"
              sideBySideMobileTab="split"
              onPrevFile={onPrevFile}
              onNextFile={onNextFile}
              onSelectChange={onSelectChange}
              onPrevChange={onPrevChange}
              onNextChange={onNextChange}
              onToggleWordWrap={onToggleWordWrap}
              onSetViewMode={onSetViewMode}
              onSetFullscreen={onSetFullscreen}
              onSetSideBySideMobileTab={onSetSideBySideMobileTab}
            />
          </ToastProvider>
        );
      });

      const scrollArea = container.querySelector('.diff-path-scroll-area') as HTMLButtonElement;
      await act(async () => scrollArea.click());
      expect(container.querySelector('.diff-files-dropdown-menu')).not.toBeNull();

      // Escape closes dropdown
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(container.querySelector('.diff-files-dropdown-menu')).toBeNull();

      // Reopen and click outside closes dropdown
      await act(async () => scrollArea.click());
      expect(container.querySelector('.diff-files-dropdown-menu')).not.toBeNull();
      await act(async () => {
        document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      });
      expect(container.querySelector('.diff-files-dropdown-menu')).toBeNull();

      // Reopen and select second file
      await act(async () => scrollArea.click());
      const items = container.querySelectorAll<HTMLButtonElement>('.diff-files-dropdown-item');
      expect(items).toHaveLength(2);
      await act(async () => items[1].click());
      expect(onSelectChange).toHaveBeenCalledWith('diff-2');

      // Copy path button
      const copyBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        b.title?.includes('Copy full relative path')
      )!;
      await act(async () => copyBtn.click());
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('src/app.ts');

      // Navigation, view mode, fullscreen, and mobile subnav buttons
      await act(async () => {
        Array.from(container.querySelectorAll<HTMLButtonElement>('button')).forEach((b) => {
          if (
            b.title?.includes('Previous Change') ||
            b.title?.includes('Next Change') ||
            b.title?.includes('Toggle Word-Wrap') ||
            b.title?.includes('Full Screen View') ||
            b.textContent?.includes('Side-by-Side') ||
            b.textContent?.includes('In-Line Diff') ||
            b.textContent?.includes('Original (Before)') ||
            b.textContent?.includes('Modified (After)') ||
            b.textContent?.includes('Split 50/50')
          ) {
            b.click();
          }
        });
      });
      expect(onPrevChange).toHaveBeenCalled();
      expect(onNextChange).toHaveBeenCalled();
      expect(onToggleWordWrap).toHaveBeenCalled();
      expect(onSetViewMode).toHaveBeenCalledWith('sideBySide');
      expect(onSetViewMode).toHaveBeenCalledWith('unified');
      expect(onSetFullscreen).toHaveBeenCalledWith(true);
      expect(onSetSideBySideMobileTab).toHaveBeenCalledWith('original');
      expect(onSetSideBySideMobileTab).toHaveBeenCalledWith('modified');
      expect(onSetSideBySideMobileTab).toHaveBeenCalledWith('split');

      // Render in fullscreen mode to exercise fullscreen control bar
      await act(async () => {
        root.render(
          <ToastProvider>
            <DiffControlsBar
              activeDiff={sampleDiff}
              changes={[sampleDiff, secondDiff]}
              currentFileIndex={0}
              isFullscreen={true}
              isEditing={false}
              changeHunks={sampleHunks}
              activeHunkIndex={0}
              isWordWrap={true}
              viewMode="unified"
              sideBySideMobileTab="original"
              onPrevFile={onPrevFile}
              onNextFile={onNextFile}
              onSelectChange={onSelectChange}
              onPrevChange={onPrevChange}
              onNextChange={onNextChange}
              onToggleWordWrap={onToggleWordWrap}
              onSetViewMode={onSetViewMode}
              onSetFullscreen={onSetFullscreen}
              onSetSideBySideMobileTab={onSetSideBySideMobileTab}
            />
          </ToastProvider>
        );
      });

      act(() => root.unmount());
      container.remove();
    });
  });

  describe('StudioHeader', () => {
    const sampleWorkspace: WorkspaceDto = {
      id: 'ws-1',
      name: 'Test WS',
      path: 'C:\\test\\ws',
      createdAtUtc: '2026-08-27T00:00:00Z',
      updatedAtUtc: '2026-08-27T00:00:00Z',
      conversationCount: 1,
    };

    const sampleConversation: ConversationDetailDto = {
      id: 'conv-1',
      workspaceId: 'ws-1',
      title: 'Fix issue',
      providerId: 'antigravity',
      createdAtUtc: '2026-08-27T00:00:00Z',
      updatedAtUtc: '2026-08-27T00:00:00Z',
      messages: [],
    };

    it('disables provider switching badge when isStreaming is true', () => {
      const html = renderToString(
        <ToastProvider>
          <StudioHeader
            workspace={sampleWorkspace}
            activeConversation={sampleConversation}
            models={[]}
            showActionsMenu={false}
            isStreaming={true}
            onBack={vi.fn()}
            onModelChange={vi.fn()}
            onToggleActionsMenu={vi.fn()}
            onCloseActionsMenu={vi.fn()}
            onNewConversation={vi.fn()}
            onOpenDiffs={vi.fn()}
            onDownloadZip={vi.fn()}
            onSwitchProvider={vi.fn()}
            onEffortChange={vi.fn()}
            onDeleteConversation={vi.fn()}
          />
        </ToastProvider>
      );

      expect(html).toContain('disabled=""');
      expect(html).toContain('Cannot switch provider while command is running');
    });
  });

  describe('Interactive Skill Autocomplete & StudioActionsDropdown', () => {
    beforeEach(() => {
      vi.restoreAllMocks();
      window.HTMLElement.prototype.scrollIntoView = vi.fn();
    });

    it('fetches workspace-scoped skills and shows / slash autocomplete dropdown on input', async () => {
      const apiSpy = vi.spyOn(apiClient, 'apiFetch').mockResolvedValue({
        ok: true,
        status: 200,
        data: [
          { id: 's1', name: 'git-commit', description: 'Stage and commit changes', isEnabled: true },
          { id: 's2', name: 'deploy', description: 'Deploy release build', isEnabled: true },
        ],
      } as any);

      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      await act(async () => {
        root.render(<ChatInputBar workspaceId="ws-99" onSend={vi.fn()} />);
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });

      expect(apiSpy).toHaveBeenCalledWith('/api/v1/skills?workspaceId=ws-99');

      const textarea = container.querySelector('#chatInput') as HTMLTextAreaElement;
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      await act(async () => {
        setter?.call(textarea, '/dep');
        textarea.selectionStart = 4;
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
      });

      const popover = container.querySelector('.chat-autocomplete-popover');
      expect(popover).not.toBeNull();
      expect(popover?.textContent).toContain('/deploy');
      expect(popover?.textContent).toContain('Deploy release build');

      const itemBtn = container.querySelector('.chat-autocomplete-item') as HTMLButtonElement;
      expect(itemBtn).not.toBeNull();
      await act(async () => itemBtn.click());
      expect(textarea.value).toBe('/deploy ');

      act(() => root.unmount());
      container.remove();
    });

    it('renders StudioActionsDropdown without opaque backdrop button and closes on outside click or Escape', async () => {
      const onClose = vi.fn();
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      await act(async () => {
        root.render(
          <ToastProvider>
            <div className="studio-actions-dropdown-wrap">
              <StudioActionsDropdown
                isOpen={true}
                onClose={onClose}
                activeConversation={null}
                workspaceId="ws-1"
                onNewConversation={vi.fn()}
                onOpenDiffs={vi.fn()}
                onDownloadZip={vi.fn()}
                onEffortChange={vi.fn()}
                onDeleteConversation={vi.fn()}
              />
            </div>
          </ToastProvider>
        );
      });

      expect(container.querySelector('.dropdown-backdrop')).toBeNull();
      expect(container.querySelector('.studio-actions-dropdown')).not.toBeNull();

      // Clicking inside does not trigger outside close
      await act(async () => {
        container.querySelector('.studio-actions-dropdown')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      });
      expect(onClose).not.toHaveBeenCalled();

      // Clicking outside closes
      await act(async () => {
        document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      });
      expect(onClose).toHaveBeenCalledTimes(1);

      // Escape closes
      await act(async () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(onClose).toHaveBeenCalledTimes(2);

      act(() => root.unmount());
      container.remove();
    });
  });
});
