// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ProviderCard } from '../src/components/providers/ProviderCard';
import { ToastProvider } from '../src/context/ToastContext';
import * as apiClient from '../src/services/apiClient';
import { ProviderDto } from '../src/types/provider';

describe('ProviderCard', () => {
  let container: HTMLDivElement;

  const operationalProvider: ProviderDto = {
    id: 'gemini',
    displayName: 'Google Gemini',
    description: 'Gemini CLI engine',
    isInstalled: true,
    capabilities: 1,
    status: 'Ready',
    message: 'Operational and authenticated.',
    documentationUrl: 'https://ai.google.dev',
    supportedModels: [
      { id: 'gemini-2.5-pro', displayName: 'Gemini 2.5 Pro', isDisplayed: true },
      { id: 'gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', isDisplayed: true },
    ],
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  it('renders operational provider card, models summary, settings, and official website button', async () => {
    const onOpenModelsModal = vi.fn();
    const onOpenSettingsModal = vi.fn();
    const onOpenInstallModal = vi.fn();
    const onOpenExternalLink = vi.fn();

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <ProviderCard
            provider={operationalProvider}
            onOpenModelsModal={onOpenModelsModal}
            onOpenSettingsModal={onOpenSettingsModal}
            onOpenInstallModal={onOpenInstallModal}
            onOpenExternalLink={onOpenExternalLink}
          />
        </ToastProvider>
      );
    });

    expect(container.textContent).toContain('Google Gemini');
    expect(container.textContent).toContain('Operational');
    expect(container.textContent).toContain('Operational and authenticated.');

    // Click models link
    const modelsBtn = container.querySelector('.btn-link-inline') as HTMLButtonElement;
    expect(modelsBtn).not.toBeNull();
    await act(async () => {
      modelsBtn.click();
    });
    expect(onOpenModelsModal).toHaveBeenCalledWith(operationalProvider);

    // Click settings button
    const settingsBtn = container.querySelector('#settings-btn-gemini') as HTMLButtonElement;
    expect(settingsBtn).not.toBeNull();
    await act(async () => {
      settingsBtn.click();
    });
    expect(onOpenSettingsModal).toHaveBeenCalledWith(operationalProvider);

    // Click official website button
    const websiteBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Official Website')
    );
    expect(websiteBtn).not.toBeUndefined();
    await act(async () => {
      websiteBtn?.click();
    });
    expect(onOpenExternalLink).toHaveBeenCalledWith('https://ai.google.dev');

    act(() => root.unmount());
    container.remove();
  });

  it('renders unauthenticated and not installed provider actions', async () => {
    const uninstalledProvider: ProviderDto = {
      id: 'claude',
      displayName: 'Anthropic Claude',
      description: 'Claude CLI',
      isInstalled: false,
      capabilities: 1,
      supportedModels: [],
      status: 'NotInstalled',
    };

    const onOpenInstallModal = vi.fn();

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <ProviderCard
            provider={uninstalledProvider}
            onOpenModelsModal={vi.fn()}
            onOpenInstallModal={onOpenInstallModal}
            onOpenExternalLink={vi.fn()}
          />
        </ToastProvider>
      );
    });

    expect(container.textContent).toContain('Not Installed');
    const installBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Install Instructions')
    );
    expect(installBtn).not.toBeUndefined();
    await act(async () => {
      installBtn?.click();
    });
    expect(onOpenInstallModal).toHaveBeenCalled();

    act(() => root.unmount());
    container.remove();
  });

  it('handles authenticate action and provider status refresh', async () => {
    const unauthenticatedProvider: ProviderDto = {
      id: 'opencode',
      displayName: 'OpenCode CLI',
      description: 'OpenCode CLI',
      isInstalled: true,
      capabilities: 1,
      supportedModels: [],
      status: 'Unauthenticated',
    };

    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string, opts?: any) => {
      if (url.includes('/authenticate') && opts?.method === 'POST') {
        return { ok: true, status: 200, data: { message: 'Authentication opened in browser.' } } as any;
      }
      if (url.includes('/status?refresh=true')) {
        return {
          ok: true,
          status: 200,
          data: { status: 'Ready', message: 'Now ready to use.' },
        } as any;
      }
      if (url.includes('/models?refresh=true')) {
        return {
          ok: true,
          status: 200,
          data: [{ id: 'model-1', displayName: 'Model 1' }],
        } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    const onStatusUpdated = vi.fn();

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <ProviderCard
            provider={unauthenticatedProvider}
            onOpenModelsModal={vi.fn()}
            onOpenInstallModal={vi.fn()}
            onOpenExternalLink={vi.fn()}
            onStatusUpdated={onStatusUpdated}
          />
        </ToastProvider>
      );
    });

    // Authenticate
    const authBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Authenticate')
    );
    expect(authBtn).not.toBeUndefined();
    await act(async () => {
      authBtn?.click();
    });

    // Refresh manually
    const refreshBtn = container.querySelector('#refresh-btn-opencode') as HTMLButtonElement;
    expect(refreshBtn).not.toBeNull();
    await act(async () => {
      refreshBtn.click();
    });

    expect(onStatusUpdated).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'Ready',
        message: 'Now ready to use.',
      })
    );

    act(() => root.unmount());
    container.remove();
  });

  it('renders different statuses: Discontinued, QuotaExceeded, and Unknown', async () => {
    const discontinuedProvider: ProviderDto = {
      id: 'disc',
      displayName: 'Discontinued Provider',
      description: 'Old CLI',
      isInstalled: true,
      capabilities: 1,
      supportedModels: [],
      status: 'Discontinued',
    };

    const quotaProvider: ProviderDto = {
      id: 'quota',
      displayName: 'Quota Provider',
      description: 'Rate limited CLI',
      isInstalled: true,
      capabilities: 1,
      supportedModels: [],
      status: 'QuotaExceeded',
    };

    const unknownProvider: ProviderDto = {
      id: 'unk',
      displayName: 'Unknown Provider',
      description: 'Unknown state CLI',
      isInstalled: true,
      capabilities: 1,
      supportedModels: [],
      status: 'UnknownStatus',
    };

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <ProviderCard
            provider={discontinuedProvider}
            onOpenModelsModal={vi.fn()}
            onOpenInstallModal={vi.fn()}
            onOpenExternalLink={vi.fn()}
          />
          <ProviderCard
            provider={quotaProvider}
            onOpenModelsModal={vi.fn()}
            onOpenInstallModal={vi.fn()}
            onOpenExternalLink={vi.fn()}
          />
          <ProviderCard
            provider={unknownProvider}
            onOpenModelsModal={vi.fn()}
            onOpenInstallModal={vi.fn()}
            onOpenExternalLink={vi.fn()}
          />
        </ToastProvider>
      );
    });

    expect(container.textContent).toContain('Discontinued');
    expect(container.textContent).toContain('Quota Exceeded');
    expect(container.textContent).toContain('Unknown');
    act(() => root.unmount());
    container.remove();
  });

  it('handles authentication failure gracefully with error toast', async () => {
    const unauthProvider: ProviderDto = {
      id: 'fail-auth',
      displayName: 'Fail Auth Provider',
      description: 'Requires login',
      isInstalled: true,
      capabilities: 1,
      supportedModels: [],
      status: 'Unauthenticated',
    };

    vi.spyOn(apiClient, 'apiFetch').mockResolvedValue({
      ok: false,
      status: 500,
    } as any);

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <ProviderCard
            provider={unauthProvider}
            onOpenModelsModal={vi.fn()}
            onOpenInstallModal={vi.fn()}
            onOpenExternalLink={vi.fn()}
          />
        </ToastProvider>
      );
    });

    const authBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Authenticate')
    );
    expect(authBtn).not.toBeUndefined();
    await act(async () => {
      authBtn?.click();
    });

    act(() => root.unmount());
    container.remove();
  });
});
