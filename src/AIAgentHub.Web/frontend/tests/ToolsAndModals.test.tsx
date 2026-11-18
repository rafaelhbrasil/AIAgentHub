// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { ToolsView } from '../src/components/tools/ToolsView';
import { PermissionModal } from '../src/components/modals/PermissionModal';
import { AbortMigrationModal } from '../src/components/modals/AbortMigrationModal';
import { ExternalLinkDisclaimerModal } from '../src/components/providers/ExternalLinkDisclaimerModal';
import { InstallInstructionsModal } from '../src/components/providers/InstallInstructionsModal';
import { ToastProvider } from '../src/context/ToastContext';
import * as apiClient from '../src/services/apiClient';
import { ConversationDetailDto, ConversationStatus } from '../src/types/conversation';
import { ProviderDto, ProviderStatus } from '../src/types/provider';

describe('ToolsView and Secondary Modals', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    vi.restoreAllMocks();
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

  it('ToolsView fetches and renders MCP server and skill counts', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string) => {
      if (url === '/api/v1/mcps') return { ok: true, status: 200, data: [{ id: 'm1' }, { id: 'm2' }] } as any;
      if (url === '/api/v1/skills') return { ok: true, status: 200, data: [{ id: 's1' }] } as any;
      return { ok: false, status: 404 } as any;
    });

    root = createRoot(container);
    await act(async () => {
      root!.render(<ToolsView />);
    });

    expect(container.textContent).toContain('Registered MCP Servers');
    expect(container.textContent).toContain('2');
    expect(container.textContent).toContain('Installed Skills');
    expect(container.textContent).toContain('1');
  });

  it('PermissionModal submits approve and deny decisions', async () => {
    const apiSpy = vi.spyOn(apiClient, 'apiFetch').mockResolvedValue({ ok: true, status: 200, data: {} } as any);
    const onClose = vi.fn();

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ToastProvider>
          <PermissionModal
            request={{
              id: 'perm-1',
              providerId: 'claude-code',
              type: 'ShellCommand',
              target: 'rm -rf tmp',
              reason: 'Clean temp',
            }}
            onClose={onClose}
          />
        </ToastProvider>
      );
    });

    const denyBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Deny')!;
    const approveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Approve')
    )!;

    await act(async () => denyBtn.click());
    expect(apiSpy).toHaveBeenCalledWith('/api/v1/permissions/perm-1/decide', {
      method: 'POST',
      body: { approve: false },
    });

    await act(async () => approveBtn.click());
    expect(apiSpy).toHaveBeenCalledWith('/api/v1/permissions/perm-1/decide', {
      method: 'POST',
      body: { approve: true },
    });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('AbortMigrationModal handles abort success, failure, thrown error, and auto-close when finished', async () => {
    const convSwitching: ConversationDetailDto = {
      id: 'conv-1',
      workspaceId: 'ws-1',
      title: 'T',
      providerId: 'codex',
      isPinned: false,
      status: ConversationStatus.SwitchingProvider,
      messages: [],
      createdAtUtc: '',
      updatedAtUtc: '',
    };

    const apiSpy = vi
      .spyOn(apiClient, 'apiFetch')
      .mockResolvedValueOnce({ ok: false, status: 500, error: 'Abort failed' } as any)
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({ ok: true, status: 200, data: { ...convSwitching, status: ConversationStatus.Active } } as any);

    const onSuccess = vi.fn();
    const onClose = vi.fn();

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ToastProvider>
          <AbortMigrationModal conversation={convSwitching} onSuccess={onSuccess} onClose={onClose} />
        </ToastProvider>
      );
    });

    const abortBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Abort & Revert')
    )!;

    await act(async () => abortBtn.click());
    await act(async () => abortBtn.click());
    expect(onSuccess).not.toHaveBeenCalled();

    await act(async () => abortBtn.click());
    expect(apiSpy).toHaveBeenCalledTimes(3);
    expect(onSuccess).toHaveBeenCalledTimes(1);

    // Re-render with non-switching status triggers auto-close
    await act(async () => {
      root!.render(
        <ToastProvider>
          <AbortMigrationModal
            conversation={{ ...convSwitching, status: ConversationStatus.Active }}
            onSuccess={onSuccess}
            onClose={onClose}
          />
        </ToastProvider>
      );
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('ExternalLinkDisclaimerModal and InstallInstructionsModal trigger callbacks', async () => {
    const onProceed = vi.fn();
    const onCancel = vi.fn();
    const onOpenDocUrl = vi.fn();
    const onClose = vi.fn();

    const provider: ProviderDto = {
      id: 'gemini',
      displayName: 'Gemini CLI',
      description: 'Google Gemini CLI',
      isInstalled: false,
      capabilities: 0,
      documentationUrl: 'https://example.com/gemini',
      installInstructions: 'npm i -g @google/gemini-cli',
      supportedModels: [],
      status: ProviderStatus.NotInstalled,
      message: 'Not installed',
    };

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <>
          <ExternalLinkDisclaimerModal url="https://example.com/gemini" onProceed={onProceed} onCancel={onCancel} />
          <InstallInstructionsModal provider={provider} onOpenDocUrl={onOpenDocUrl} onClose={onClose} />
        </>
      );
    });

    await act(async () => {
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Cancel')!.click();
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Proceed'))!.click();
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Official Website'))!.click();
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Close')!.click();
    });

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onProceed).toHaveBeenCalledTimes(1);
    expect(onOpenDocUrl).toHaveBeenCalledWith('https://example.com/gemini');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
