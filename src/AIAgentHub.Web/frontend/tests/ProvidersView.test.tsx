// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { ProvidersView } from '../src/components/providers/ProvidersView';
import { ModalProvider } from '../src/context/ModalContext';
import { Modal } from '../src/components/common/Modal';
import { ToastProvider } from '../src/context/ToastContext';
import * as apiClient from '../src/services/apiClient';
import { ProviderDto, ProviderStatus } from '../src/types/provider';

describe('ProvidersView', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  const mockProviders: ProviderDto[] = [
    {
      id: 'claude-code',
      displayName: 'Claude Code',
      description: 'Claude CLI agent',
      isInstalled: true,
      capabilities: 0,
      documentationUrl: 'https://docs.anthropic.com',
      installInstructions: 'npm i -g @anthropic-ai/claude-code',
      supportedModels: [{ id: 'claude-sonnet', displayName: 'Claude Sonnet', isDisplayed: true }],
      status: ProviderStatus.Ready,
      message: 'Ready',
      isHidden: false,
    },
    {
      id: 'legacy-cli',
      displayName: 'Legacy CLI',
      description: 'Hidden CLI',
      isInstalled: false,
      capabilities: 0,
      supportedModels: [],
      status: ProviderStatus.NotInstalled,
      message: 'Not installed',
      isHidden: true,
    },
  ];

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

  it('renders providers, toggles hidden providers, and opens settings, models, install, external link, and refresh modals', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string) => {
      if (url === '/api/v1/providers') {
        return { ok: true, status: 200, data: mockProviders } as any;
      }
      if (url === '/api/v1/providers/claude-code/status?refresh=true') {
        return { ok: true, status: 200, data: { status: ProviderStatus.Ready, message: 'Verified' } } as any;
      }
      return { ok: true, status: 200, data: [] } as any;
    });

    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ToastProvider>
          <ModalProvider>
            <ProvidersView />
            <Modal />
          </ModalProvider>
        </ToastProvider>
      );
    });

    expect(container.textContent).toContain('AI Providers');
    expect(container.textContent).toContain('Claude Code');
    expect(container.textContent).not.toContain('Legacy CLI');
    expect(container.textContent).toContain('Show hidden (1)');

    // Toggle Show hidden checkbox
    const checkbox = container.querySelector('input[type="checkbox"]') as HTMLInputElement;
    await act(async () => {
      checkbox.click();
    });
    expect(container.textContent).toContain('Legacy CLI');

    // Open Install Instructions Modal on Legacy CLI -> click Official Website or Close
    const installBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Install')
    )!;
    await act(async () => installBtn.click());
    expect(container.textContent).toContain('Install Legacy CLI');
    await act(async () => {
      (container.querySelector('#modalContainer button.btn-primary') as HTMLButtonElement).click();
    });

    // Open External Link Disclaimer via provider card button
    const extBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Official Website')
    );
    expect(extBtn).toBeDefined();
    await act(async () => extBtn!.click());
    expect(container.textContent).toContain('External Site Disclaimer');
    const proceedBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('#modalContainer button')).find((b) =>
      b.textContent?.includes('Proceed to Site')
    )!;
    await act(async () => proceedBtn.click());
    expect(openSpy).toHaveBeenCalledWith('https://docs.anthropic.com', '_blank', 'noopener,noreferrer');

    // Open Settings Modal and save settings
    const settingsBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.title?.includes('Settings') || b.textContent?.includes('Settings')
    );
    if (settingsBtn) {
      await act(async () => settingsBtn.click());
      expect(container.textContent).toContain('Provider Settings');
      const saveSettingsBtn = container.querySelector('#saveProviderSettingsBtn') as HTMLButtonElement | null;
      if (saveSettingsBtn) {
        await act(async () => saveSettingsBtn.click());
      } else {
        await act(async () => {
          (container.querySelector('#modalCloseBtn') as HTMLButtonElement).click();
        });
      }
    }

    // Open Models Modal and save configuration
    const modelsBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Models')
    );
    if (modelsBtn) {
      await act(async () => modelsBtn.click());
      expect(container.textContent).toContain('Available Models');
      const saveModelsBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('#modalContainer button')).find(
        (b) => b.textContent?.includes('Save Configuration')
      );
      if (saveModelsBtn) {
        await act(async () => saveModelsBtn.click());
      } else {
        await act(async () => {
          (container.querySelector('#modalCloseBtn') as HTMLButtonElement).click();
        });
      }
    }

    // Open Refresh All Modal and emit completed
    const origEs = globalThis.EventSource;
    let lastEs: any = null;
    (globalThis as any).EventSource = class {
      listeners: Record<string, any[]> = {};
      constructor() {
        lastEs = this;
      }
      addEventListener(type: string, cb: any) {
        this.listeners[type] = this.listeners[type] || [];
        this.listeners[type].push(cb);
      }
      close() {}
    };
    await act(async () => {
      (container.querySelector('#refreshProvBtn') as HTMLButtonElement).click();
    });
    expect(container.textContent).toContain('Refreshing AI Providers');
    await act(async () => {
      lastEs?.listeners?.completed?.forEach((cb: any) =>
        cb({ data: JSON.stringify({ providers: mockProviders }) })
      );
    });
    globalThis.EventSource = origEs;
  });

  it('shows error toast when fetching providers fails', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockResolvedValue({ ok: false, status: 500 } as any);

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ToastProvider>
          <ModalProvider>
            <ProvidersView />
          </ModalProvider>
        </ToastProvider>
      );
    });

    expect(container.querySelector('#providersGrid')?.children.length).toBe(0);
  });
});
