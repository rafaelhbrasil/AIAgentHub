// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Header, NavTab } from '../src/components/common/Header';
import { ThemeProvider } from '../src/context/ThemeContext';
import { AuthContext } from '../src/context/AuthContext';
import * as apiClient from '../src/services/apiClient';

describe('Header Component', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.restoreAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  const renderHeaderWithContext = async (
    activeTab: NavTab,
    onNavigate: (tab: NavTab) => void,
    authValue: any
  ) => {
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ThemeProvider>
          <AuthContext.Provider value={authValue}>
            <Header activeTab={activeTab} onNavigate={onNavigate} />
          </AuthContext.Provider>
        </ThemeProvider>
      );
    });
    return root;
  };

  it('renders app title, server status, and navigates desktop tabs', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        version: '0.4.0',
        informationalVersion: '0.4.0+build123',
        environment: 'Development',
      },
    } as any);

    const onNavigate = vi.fn();
    const logout = vi.fn();

    const authValue = {
      isAuthenticated: true,
      user: { id: 'u1', username: 'alice' },
      username: 'alice',
      login: vi.fn(),
      logout,
      refreshUser: vi.fn(),
    };

    const root = await renderHeaderWithContext('dashboard', onNavigate, authValue);

    expect(container.textContent).toContain('AI Agent Hub');
    expect(container.textContent).toContain('alice');
    expect(container.textContent).toContain('HTTPS :5432');

    // Click workspaces tab
    const workspacesBtn = container.querySelector('button[data-tab="workspaces"]') as HTMLButtonElement;
    expect(workspacesBtn).not.toBeNull();
    await act(async () => {
      workspacesBtn.click();
    });
    expect(onNavigate).toHaveBeenCalledWith('workspaces');

    // Click theme toggle button
    const themeBtn = container.querySelector('.theme-toggle-btn') as HTMLButtonElement;
    expect(themeBtn).not.toBeNull();
    await act(async () => {
      themeBtn.click();
    });

    // Click logout button
    const logoutBtn = container.querySelector('#logoutBtn') as HTMLButtonElement;
    expect(logoutBtn).not.toBeNull();
    await act(async () => {
      logoutBtn.click();
    });
    expect(logout).toHaveBeenCalled();

    act(() => root.unmount());
    container.remove();
  });

  it('handles mobile drawer menu toggle and navigation', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockResolvedValue({
      ok: false,
      status: 500,
      error: 'Failed',
    } as any);

    const onNavigate = vi.fn();
    const logout = vi.fn();

    const authValue = {
      isAuthenticated: true,
      user: { id: 'u1', username: 'bob' },
      username: 'bob',
      login: vi.fn(),
      logout,
      refreshUser: vi.fn(),
    };

    const root = await renderHeaderWithContext('providers', onNavigate, authValue);

    // Click burger menu to open drawer
    const burgerBtn = container.querySelector('.burger-menu-btn') as HTMLButtonElement;
    expect(burgerBtn).not.toBeNull();
    await act(async () => {
      burgerBtn.click();
    });

    expect(container.querySelector('.mobile-nav-drawer')).not.toBeNull();

    // Click mobile workspaces nav button
    const mobileWorkspacesBtn = Array.from(container.querySelectorAll('.mobile-nav-btn')).find((b) =>
      b.textContent?.includes('Workspaces')
    );
    expect(mobileWorkspacesBtn).not.toBeUndefined();
    await act(async () => {
      (mobileWorkspacesBtn as HTMLButtonElement).click();
    });
    expect(onNavigate).toHaveBeenCalledWith('workspaces');

    // Reopen drawer to click mobile sign out button
    await act(async () => {
      burgerBtn.click();
    });

    const mobileSignOutBtn = Array.from(container.querySelectorAll('.mobile-nav-btn')).find((b) =>
      b.textContent?.includes('Sign Out')
    );
    expect(mobileSignOutBtn).not.toBeUndefined();
    await act(async () => {
      (mobileSignOutBtn as HTMLButtonElement).click();
    });
    expect(logout).toHaveBeenCalled();

    act(() => root.unmount());
    container.remove();
  });

  it('renders minimal view when unauthenticated', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockResolvedValue({ ok: true, status: 200, data: {} } as any);

    const onNavigate = vi.fn();
    const authValue = {
      isAuthenticated: false,
      user: null,
      username: '',
      login: vi.fn(),
      logout: vi.fn(),
      refreshUser: vi.fn(),
    };

    const root = await renderHeaderWithContext('dashboard', onNavigate, authValue);

    expect(container.textContent).toContain('AI Agent Hub');
    expect(container.querySelector('#mainNav')).toBeNull();
    expect(container.querySelector('#userMenu')).toBeNull();

    act(() => root.unmount());
    container.remove();
  });

  it('renders system theme icon when theme mode is system', async () => {
    localStorage.setItem('aiagenthub_theme', 'system');
    const root = await renderHeaderWithContext('workspaces', vi.fn(), {
      isAuthenticated: true,
      username: 'admin',
      logout: vi.fn(),
    });
    expect(container.querySelector('.theme-toggle-btn')).not.toBeNull();
    act(() => root.unmount());
    container.remove();
    localStorage.removeItem('aiagenthub_theme');
  });
});
