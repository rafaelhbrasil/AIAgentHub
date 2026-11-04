import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { CreateConversationModal } from '../src/components/modals/CreateConversationModal';
import * as apiClient from '../src/services/apiClient';
import { ProviderDto, ModelInfo } from '../src/types/provider';

const setNativeInputValue = (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('CreateConversationModal', () => {
  let container: HTMLDivElement;

  const mockProviders: ProviderDto[] = [
    {
      id: 'gemini',
      displayName: 'Google Gemini',
      description: 'Gemini CLI',
      isInstalled: true,
      capabilities: 1,
      supportedModels: [],
      status: 'Ready',
    },
    {
      id: 'opencode',
      displayName: 'OpenCode CLI',
      description: 'OpenCode CLI',
      isInstalled: true,
      capabilities: 1,
      supportedModels: [],
      status: 'Ready',
    },
  ];

  const mockModels: ModelInfo[] = [
    { id: 'gemini-2.5-pro', displayName: 'Gemini 2.5 Pro', isDisplayed: true },
    { id: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', isDisplayed: true },
  ];

  beforeEach(() => {
    vi.restoreAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  it('mounts, fetches providers and models, allows topic entry, and submits conversation', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string) => {
      if (url === '/api/v1/providers') {
        return { ok: true, status: 200, data: mockProviders } as any;
      }
      if (url.includes('/models')) {
        return { ok: true, status: 200, data: mockModels } as any;
      }
      return { ok: true, status: 200, data: [] } as any;
    });

    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onCancel = vi.fn();

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <CreateConversationModal
          defaultProviderId="gemini"
          defaultModelId=""
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(container.textContent).toContain('Conversation Topic');
    expect(container.textContent).toContain('AI Assistant Provider');

    // Type conversation topic
    const topicInput = container.querySelector('#convTopicInput') as HTMLInputElement;
    expect(topicInput).not.toBeNull();
    await act(async () => {
      setNativeInputValue(topicInput, 'Fix memory leak');
    });

    // Select model
    const modelSelect = container.querySelector('#convModelSelect') as HTMLSelectElement;
    if (modelSelect) {
      await act(async () => {
        modelSelect.value = 'gemini-2.5-pro';
        modelSelect.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }

    // Submit form
    const submitBtn = container.querySelector('#confirmCreateConvBtn') as HTMLButtonElement;
    expect(submitBtn).not.toBeNull();
    expect(submitBtn.disabled).toBe(false);

    await act(async () => {
      submitBtn.click();
    });

    expect(onSubmit).toHaveBeenCalledWith('Fix memory leak', 'gemini', 'gemini-2.5-pro');

    act(() => root.unmount());
    container.remove();
  });

  it('handles empty available providers and cancel button', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockResolvedValue({
      ok: true,
      status: 200,
      data: [],
    } as any);

    const onSubmit = vi.fn();
    const onCancel = vi.fn();

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <CreateConversationModal
          defaultProviderId=""
          onSubmit={onSubmit}
          onCancel={onCancel}
        />
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    const cancelBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'Cancel'
    );
    expect(cancelBtn).not.toBeUndefined();
    await act(async () => {
      cancelBtn?.click();
    });
    expect(onCancel).toHaveBeenCalled();

    act(() => root.unmount());
    container.remove();
  });
});
