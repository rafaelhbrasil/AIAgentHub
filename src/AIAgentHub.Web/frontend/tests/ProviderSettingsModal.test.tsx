// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { ProviderSettingsModal } from '../src/components/modals/ProviderSettingsModal';
import { ToastProvider } from '../src/context/ToastContext';
import * as apiClient from '../src/services/apiClient';
import { ProviderDto, ProviderStatus } from '../src/types/provider';

describe('ProviderSettingsModal', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  const baseProvider: ProviderDto = {
    id: 'codex',
    displayName: 'Codex CLI',
    description: 'OpenAI Codex',
    isHidden: false,
    defaultModelId: 'gpt-5',
    defaultEffort: 'medium',
    supportedModels: [
      { id: 'gpt-5', displayName: 'GPT-5', isDisplayed: true },
      { id: 'gpt-5-mini', displayName: 'GPT-5 Mini', isDisplayed: false },
    ],
    status: ProviderStatus.Ready,
    message: 'Ready',
    isInstalled: true,
    capabilities: 0,
  };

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

  it('updates hide flag, default model, effort, model visibility, and saves settings', async () => {
    const updatedDto: ProviderDto = { ...baseProvider, isHidden: true, defaultEffort: 'high' };
    const apiSpy = vi.spyOn(apiClient, 'apiFetch').mockResolvedValue({
      ok: true,
      status: 200,
      data: updatedDto,
    } as any);

    const onSaved = vi.fn();
    const onCancel = vi.fn();

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ToastProvider>
          <ProviderSettingsModal provider={baseProvider} onSaved={onSaved} onCancel={onCancel} />
        </ToastProvider>
      );
    });

    expect(container.textContent).toContain('Model Visibility (1 visible)');

    const hideCb = container.querySelector('#hideProviderCheckbox') as HTMLInputElement;
    const modelSel = container.querySelector('#defaultModelSelect') as HTMLSelectElement;
    const effortSel = container.querySelector('#defaultEffortSelect') as HTMLSelectElement;
    const miniVisCb = container.querySelector('#model-vis-gpt-5-mini') as HTMLInputElement;

    await act(async () => {
      hideCb.click();
      miniVisCb.click();
      modelSel.value = 'default';
      modelSel.dispatchEvent(new Event('change', { bubbles: true }));
      effortSel.value = 'high';
      effortSel.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(container.textContent).toContain('Model Visibility (2 visible)');

    await act(async () => {
      (container.querySelector('#saveProviderSettingsBtn') as HTMLButtonElement).click();
    });

    expect(apiSpy).toHaveBeenCalledWith('/api/v1/providers/codex/settings', {
      method: 'PUT',
      body: {
        isHidden: true,
        defaultModelId: null,
        defaultEffort: 'high',
        modelVisibility: { 'gpt-5': true, 'gpt-5-mini': true },
      },
    });
    expect(onSaved).toHaveBeenCalledWith(updatedDto);

    const cancelBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Cancel')!;
    await act(async () => cancelBtn.click());
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('handles non-ok responses and thrown errors without calling onSaved', async () => {
    const apiSpy = vi
      .spyOn(apiClient, 'apiFetch')
      .mockResolvedValueOnce({ ok: false, status: 400, error: 'Invalid settings' } as any)
      .mockRejectedValueOnce(new Error('Network down'));

    const onSaved = vi.fn();
    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ToastProvider>
          <ProviderSettingsModal
            provider={{ ...baseProvider, supportedModels: [], defaultModelId: undefined, defaultEffort: undefined }}
            onSaved={onSaved}
            onCancel={vi.fn()}
          />
        </ToastProvider>
      );
    });

    const saveBtn = container.querySelector('#saveProviderSettingsBtn') as HTMLButtonElement;
    await act(async () => saveBtn.click());
    await act(async () => saveBtn.click());

    expect(apiSpy).toHaveBeenCalledTimes(2);
    expect(onSaved).not.toHaveBeenCalled();
  });
});
