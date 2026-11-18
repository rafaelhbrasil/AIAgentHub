// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { App } from '../src/App';
import { AuthContext } from '../src/context/AuthContext';
import { ModalProvider } from '../src/context/ModalContext';
import { ToastProvider } from '../src/context/ToastContext';
import { ThemeProvider } from '../src/context/ThemeContext';
import { signalRService } from '../src/services/signalrService';
import * as apiClient from '../src/services/apiClient';

describe('App Component', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  const baseAuth = {
    isSetupCompleted: true,
    canResetWithoutCode: false,
    isRecoveryModeEnabled: false,
    isAuthenticated: true,
    username: 'admin',
    isLoading: false,
    checkAuthAndSetup: vi.fn().mockResolvedValue(undefined),
    login: vi.fn().mockResolvedValue({ success: true }),
    logout: vi.fn().mockResolvedValue(undefined),
    setIsSetupCompleted: vi.fn(),
    setIsAuthenticated: vi.fn(),
    setUsername: vi.fn(),
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/');
    container = document.createElement('div');
    document.body.appendChild(container);
    vi.spyOn(signalRService, 'start').mockImplementation(() => {});
    vi.spyOn(signalRService, 'stop').mockImplementation(() => {});
    vi.spyOn(apiClient, 'apiFetch').mockResolvedValue({ ok: true, status: 200, data: [] } as any);
  });

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    container.remove();
  });

  const renderApp = async (authOverrides: Partial<typeof baseAuth> = {}) => {
    const authValue = { ...baseAuth, ...authOverrides };
    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ThemeProvider>
          <ToastProvider>
            <AuthContext.Provider value={authValue}>
              <ModalProvider>
                <App />
              </ModalProvider>
            </AuthContext.Provider>
          </ToastProvider>
        </ThemeProvider>
      );
    });
  };

  it('renders loading overlay when isLoading is true', async () => {
    await renderApp({ isLoading: true, isAuthenticated: false });
    expect(container.textContent).toContain('Initializing AI Agent Hub...');
  });

  it('renders SignInPage and opens SetupWizardModal when unauthenticated and setup incomplete', async () => {
    await renderApp({ isAuthenticated: false, isSetupCompleted: false });
    expect(container.textContent).toContain('Sign In to AI Agent Hub');
    expect(container.textContent).toContain('Initial Server Setup');
    expect(signalRService.stop).toHaveBeenCalled();
  });

  it('starts SignalR when authenticated and navigates across tabs and popstate', async () => {
    await renderApp({ isAuthenticated: true, isSetupCompleted: true });
    expect(signalRService.start).toHaveBeenCalled();
    expect(container.textContent).toContain('Managed Workspaces');

    // Navigate via header links
    const navTo = async (pathText: string) => {
      const btn = Array.from(container.querySelectorAll('a, button')).find((el) =>
        el.textContent?.includes(pathText)
      ) as HTMLElement | undefined;
      if (btn) {
        await act(async () => btn.click());
      }
    };

    await navTo('Providers');
    expect(container.textContent).toContain('AI Providers');

    await navTo('MCPs & Skills');
    expect(container.textContent).toContain('Model Context Protocol');

    await navTo('Workspaces');
    expect(container.textContent).toContain('Workspaces');

    // Popstate navigation to settings
    await act(async () => {
      window.history.pushState({}, '', '/settings');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(container.textContent).toContain('Settings');

    // Popstate back to dashboard
    await act(async () => {
      window.history.pushState({}, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(container.textContent).toContain('Managed Workspaces');
  });
});
