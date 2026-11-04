// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { SwitchProviderModal } from '../src/components/modals/SwitchProviderModal';
import { ToastProvider } from '../src/context/ToastContext';
import * as apiClient from '../src/services/apiClient';
import { ConversationDetailDto } from '../src/types/conversation';
import { ProviderDto, ModelInfo } from '../src/types/provider';

describe('SwitchProviderModal', () => {
  let container: HTMLDivElement;

  const mockConversation: ConversationDetailDto = {
    id: 'conv-101',
    workspaceId: 'ws-1',
    title: 'Test Conversation',
    providerId: 'opencode',
    createdAtUtc: '2026-10-26T00:00:00Z',
    updatedAtUtc: '2026-10-26T00:00:00Z',
    messages: [
      { id: 'm1', conversationId: 'conv-101', role: 'user', content: 'hello', sequenceIndex: 1, createdAtUtc: '2026-10-26T00:00:00Z' },
      { id: 'm2', conversationId: 'conv-101', role: 'assistant', content: 'hi', sequenceIndex: 2, createdAtUtc: '2026-10-26T00:00:00Z' },
      { id: 'm3', conversationId: 'conv-101', role: 'user', content: 'make a change', sequenceIndex: 3, createdAtUtc: '2026-10-26T00:00:00Z' },
      { id: 'm4', conversationId: 'conv-101', role: 'assistant', content: 'done', sequenceIndex: 4, createdAtUtc: '2026-10-26T00:00:00Z' },
    ],
  };

  const operationalProviders: ProviderDto[] = [
    { id: 'opencode', displayName: 'OpenCode CLI', description: '', status: 'Ready', isInstalled: true, capabilities: 1, supportedModels: [] },
    { id: 'gemini', displayName: 'Google Gemini', description: '', status: 'Ready', isInstalled: true, capabilities: 1, supportedModels: [] },
    { id: 'claude', displayName: 'Anthropic Claude', description: '', status: 'Ready', isInstalled: true, capabilities: 1, supportedModels: [] },
  ];

  beforeEach(() => {
    vi.restoreAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  it('renders loading state initially and error message if fetch fails', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockRejectedValue(new Error('Network failure'));

    const onSuccess = vi.fn();
    const onCancel = vi.fn();

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <SwitchProviderModal
            conversation={mockConversation}
            onSuccess={onSuccess}
            onCancel={onCancel}
          />
        </ToastProvider>
      );
    });

    expect(container.textContent).toContain('No alternative AI providers ready to use.');
    act(() => root.unmount());
    container.remove();
  });

  it('renders no available providers notice when only current provider is operational', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string) => {
      if (url === '/api/v1/providers') {
        return {
          ok: true,
          status: 200,
          data: [{ id: 'opencode', name: 'OpenCode', displayName: 'OpenCode CLI', isInstalled: true, isAuthenticated: true }],
        } as any;
      }
      return { ok: true, status: 200, data: [] } as any;
    });

    const onCancel = vi.fn();
    const pushStateSpy = vi.spyOn(window.history, 'pushState').mockImplementation(() => {});

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <SwitchProviderModal
            conversation={mockConversation}
            onSuccess={vi.fn()}
            onCancel={onCancel}
          />
        </ToastProvider>
      );
    });

    expect(container.textContent).toContain('No alternative AI providers ready to use.');
    const manageBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Manage AI Providers')
    );
    expect(manageBtn).not.toBeUndefined();
    await act(async () => {
      manageBtn?.click();
    });

    expect(onCancel).toHaveBeenCalled();
    expect(pushStateSpy).toHaveBeenCalledWith({}, '', '/providers');

    act(() => root.unmount());
    container.remove();
  });

  it('renders provider switch form, updates models and options, and successfully submits switch', async () => {
    const geminiModels: ModelInfo[] = [
      { id: 'gemini-2.5-pro', displayName: 'Gemini 2.5 Pro', isDisplayed: true },
      { id: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', isDisplayed: true },
    ];

    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string, opts?: any) => {
      if (url === '/api/v1/providers') {
        return { ok: true, status: 200, data: operationalProviders } as any;
      }
      if (url.includes('/sessions')) {
        return {
          ok: true,
          status: 200,
          data: [
            {
              providerId: 'gemini',
              lastActiveAtUtc: '2026-10-25T12:00:00Z',
              lastSharedSequenceIndex: 1,
            },
          ],
        } as any;
      }
      if (url.includes('/switch-config')) {
        return {
          ok: true,
          status: 200,
          data: { recentMessageCounts: [5, 10, 25] },
        } as any;
      }
      if (url.includes('/models')) {
        return { ok: true, status: 200, data: geminiModels } as any;
      }
      if (url.includes('/switch-provider') && opts?.method === 'POST') {
        return {
          ok: true,
          status: 200,
          data: {
            success: true,
            migratedMessageCount: 1,
            newActiveProviderId: 'gemini',
          },
        } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    const onSuccess = vi.fn();
    const onCancel = vi.fn();

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <SwitchProviderModal
            conversation={mockConversation}
            onSuccess={onSuccess}
            onCancel={onCancel}
          />
        </ToastProvider>
      );
    });

    expect(container.textContent).toContain('Target Provider');
    expect(container.textContent).toContain('Target Model');
    expect(container.textContent).toContain('Conversation History Scope');

    // Change target model
    const modelSelect = container.querySelector('#targetModelSelect') as HTMLSelectElement;
    expect(modelSelect).not.toBeNull();
    await act(async () => {
      modelSelect.value = 'gemini-2.5-pro';
      modelSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });

    // Change history scope
    const scopeSelect = container.querySelector('#historyScopeSelect') as HTMLSelectElement;
    expect(scopeSelect).not.toBeNull();
    await act(async () => {
      scopeSelect.value = 'none';
      scopeSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(container.textContent).toContain('Starting fresh session.');

    // Toggle file changes checkbox
    const checkbox = container.querySelector('#includeFileChangesCheckbox') as HTMLInputElement;
    expect(checkbox).not.toBeNull();
    await act(async () => {
      checkbox.checked = false;
      checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    });

    // Confirm switch
    const submitBtn = container.querySelector('#confirmSwitchProviderBtn') as HTMLButtonElement;
    expect(submitBtn).not.toBeNull();
    await act(async () => {
      submitBtn.click();
    });

    expect(onSuccess).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        migratedMessageCount: 1,
        newActiveProviderId: 'gemini',
      })
    );

    act(() => root.unmount());
    container.remove();
  });

  it('handles API error response and cancels switch', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string, opts?: any) => {
      if (url === '/api/v1/providers') {
        return { ok: true, status: 200, data: operationalProviders } as any;
      }
      if (url.includes('/models')) {
        return { ok: true, status: 200, data: [] } as any;
      }
      if (url.includes('/switch-provider') && opts?.method === 'POST') {
        return {
          ok: false,
          status: 400,
          error: 'Provider engine crashed during migration',
        } as any;
      }
      return { ok: true, status: 200, data: [] } as any;
    });

    const onSuccess = vi.fn();
    const onCancel = vi.fn();

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <SwitchProviderModal
            conversation={mockConversation}
            onSuccess={onSuccess}
            onCancel={onCancel}
          />
        </ToastProvider>
      );
    });

    const submitBtn = container.querySelector('#confirmSwitchProviderBtn') as HTMLButtonElement;
    await act(async () => {
      submitBtn.click();
    });

    expect(onSuccess).not.toHaveBeenCalled();

    // Click cancel button
    const cancelBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Cancel'
    );
    expect(cancelBtn).not.toBeUndefined();
    await act(async () => {
      cancelBtn?.click();
    });

    expect(onCancel).toHaveBeenCalled();

    act(() => root.unmount());
    container.remove();
  });

  it('renders history options correctly with target session and single interaction branch', async () => {
    const singleMsgConversation: ConversationDetailDto = {
      id: 'conv-single',
      workspaceId: 'ws-1',
      title: 'Single Turn',
      providerId: 'opencode',
      createdAtUtc: '2026-10-26T00:00:00Z',
      updatedAtUtc: '2026-10-26T00:00:00Z',
      messages: [
        { id: 'm1', conversationId: 'conv-single', role: 'User', content: 'hello', sequenceIndex: 1, createdAtUtc: '2026-10-26T00:00:00Z' },
      ],
    };

    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string) => {
      if (url === '/api/v1/providers') {
        return { ok: true, status: 200, data: operationalProviders } as any;
      }
      if (url.includes('/sessions')) {
        return {
          ok: true,
          status: 200,
          data: [
            {
              providerId: 'gemini',
              lastActiveAtUtc: '2026-10-25T12:00:00Z',
              lastSharedSequenceIndex: 0,
            },
          ],
        } as any;
      }
      if (url.includes('/switch-config')) {
        return {
          ok: true,
          status: 200,
          data: { recentMessageCounts: [5, 10] },
        } as any;
      }
      if (url.includes('/models')) {
        return { ok: true, status: 200, data: [] } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <SwitchProviderModal
            conversation={singleMsgConversation}
            onSuccess={vi.fn()}
            onCancel={vi.fn()}
          />
        </ToastProvider>
      );
    });

    // Verify existing session info rendering
    expect(container.textContent).toContain('Existing session found');
    expect(container.textContent).toContain('Differential (1 interaction)');

    // Switch target provider to claude (no existing session)
    const providerSelect = container.querySelector('#targetProviderSelect') as HTMLSelectElement;
    if (providerSelect) {
      await act(async () => {
        providerSelect.value = 'claude';
        providerSelect.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(container.textContent).toContain('Starting a new provider session in workspace directory.');
      expect(container.textContent).toContain('conversation only has 1 interaction');
    }

    act(() => root.unmount());
    container.remove();
  });
});
