// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { ProviderModelsModal } from '../src/components/providers/ProviderModelsModal';
import { ToastProvider } from '../src/context/ToastContext';
import * as apiClient from '../src/services/apiClient';
import { ModelInfo, ProviderDto, ProviderStatus } from '../src/types/provider';

describe('ProviderModelsModal', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  const baseProvider: ProviderDto = {
    id: 'claude-code',
    displayName: 'Claude Code',
    description: 'Claude CLI',
    supportedModels: [
      { id: 'default', displayName: 'Default' },
      { id: 'claude-sonnet', displayName: 'Claude Sonnet', isDefault: true, isDisplayed: true },
      { id: 'claude-haiku', displayName: 'Claude Haiku', isDisplayed: false },
    ],
    status: ProviderStatus.Ready,
    message: 'OK',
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

  it('renders initialModels filtering out default, supports search, select/deselect all, toggle and save', async () => {
    const initialModels: ModelInfo[] = [
      { id: 'default', displayName: 'Default' },
      { id: 'claude-sonnet', displayName: 'Claude Sonnet', isDefault: true, isDisplayed: true },
      { id: 'claude-opus', displayName: 'Claude Opus', isDisplayed: false },
    ];
    const updatedModels: ModelInfo[] = [
      { id: 'claude-sonnet', displayName: 'Claude Sonnet', isDefault: true, isDisplayed: false },
      { id: 'claude-opus', displayName: 'Claude Opus', isDisplayed: true },
    ];

    const apiSpy = vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string, opts?: any) => {
      if (url === '/api/v1/providers/claude-code/models/settings' && opts?.method === 'PUT') {
        return { ok: true, status: 200, data: { success: true } } as any;
      }
      if (url === '/api/v1/providers/claude-code/models') {
        return { ok: true, status: 200, data: updatedModels } as any;
      }
      return { ok: false, status: 404 } as any;
    });

    const onSaveSuccess = vi.fn();
    const onCancel = vi.fn();
    root = createRoot(container);

    await act(async () => {
      root!.render(
        <ToastProvider>
          <ProviderModelsModal
            provider={baseProvider}
            initialModels={initialModels}
            onSaveSuccess={onSaveSuccess}
            onCancel={onCancel}
          />
        </ToastProvider>
      );
    });

    expect(container.textContent).toContain('Claude Sonnet');
    expect(container.textContent).toContain('Claude Opus');
    expect(container.textContent).not.toContain('default');
    expect(container.textContent).toContain('1 of 2 models configured as active');

    // Search filter
    const searchInput = container.querySelector('input[type="text"]') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(searchInput, 'no-match-xyz');
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(container.textContent).toContain('No models found.');

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(searchInput, '');
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // Select All / Deselect All
    const buttons = Array.from(container.querySelectorAll('button'));
    const selectAllBtn = buttons.find((b) => b.textContent?.includes('Select All'))!;
    const deselectAllBtn = buttons.find((b) => b.textContent?.includes('Deselect All'))!;

    await act(async () => selectAllBtn.click());
    expect(container.textContent).toContain('2 of 2 models configured as active');

    await act(async () => deselectAllBtn.click());
    expect(container.textContent).toContain('0 of 2 models configured as active');

    // Toggle individual checkbox
    const opusToggle = container.querySelector('#model-toggle-claude-opus') as HTMLInputElement;
    await act(async () => {
      opusToggle.click();
    });

    // Save
    const saveBtn = buttons.find((b) => b.textContent?.includes('Save Configuration'))!;
    await act(async () => {
      saveBtn.click();
    });

    expect(apiSpy).toHaveBeenCalledWith('/api/v1/providers/claude-code/models/settings', {
      method: 'PUT',
      body: { modelStates: { 'claude-sonnet': false, 'claude-opus': true } },
    });
    expect(onSaveSuccess).toHaveBeenCalledWith(updatedModels);

    // Cancel button
    const cancelBtn = buttons.find((b) => b.textContent === 'Cancel')!;
    await act(async () => cancelBtn.click());
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('fetches models when initialModels is empty and handles save failure gracefully', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string, opts?: any) => {
      if (url === '/api/v1/providers/claude-code/models' && !opts) {
        return { ok: false, status: 500 } as any;
      }
      if (url === '/api/v1/providers/claude-code/models/settings') {
        return { ok: false, status: 500, error: 'DB error' } as any;
      }
      return { ok: false, status: 500 } as any;
    });

    const onSaveSuccess = vi.fn();
    root = createRoot(container);

    await act(async () => {
      root!.render(
        <ToastProvider>
          <ProviderModelsModal
            provider={baseProvider}
            initialModels={[]}
            onSaveSuccess={onSaveSuccess}
            onCancel={vi.fn()}
          />
        </ToastProvider>
      );
    });

    // Falls back to provider.supportedModels when fetch fails
    expect(container.textContent).toContain('Claude Sonnet');
    expect(container.textContent).toContain('Claude Haiku');

    const saveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Save Configuration')
    )!;
    await act(async () => {
      saveBtn.click();
    });

    expect(onSaveSuccess).not.toHaveBeenCalled();
  });
});
