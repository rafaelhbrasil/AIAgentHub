// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import * as apiClient from '../src/services/apiClient';

describe('AuthContext', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/workspaces/ws-1');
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

  it('throws when useAuth is used outside AuthProvider', () => {
    let caught: unknown = null;
    const BadConsumer = () => {
      try {
        useAuth();
      } catch (e) {
        caught = e;
      }
      return null;
    };

    root = createRoot(container);
    act(() => root!.render(<BadConsumer />));
    expect((caught as Error)?.message).toBe('useAuth must be used within an AuthProvider');
  });

  it('handles unauthenticated session redirect, login error variants, login success with returnUrl, and logout', async () => {
    let capturedAuth: ReturnType<typeof useAuth> | null = null;
    const Probe = () => {
      capturedAuth = useAuth();
      return <div data-auth={String(capturedAuth.isAuthenticated)}>{capturedAuth.username}</div>;
    };

    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string, opts?: any) => {
      if (url === '/api/v1/auth/setup/status') {
        return {
          ok: true,
          status: 200,
          data: { isSetupCompleted: true, canResetWithoutCode: true, isRecoveryModeEnabled: true },
        } as any;
      }
      if (url === '/api/v1/auth/session') {
        return { ok: false, status: 401 } as any;
      }
      if (url === '/api/v1/auth/logout') {
        return { ok: true, status: 200, data: { success: true } } as any;
      }
      if (url === '/api/v1/auth/login') {
        const body = opts?.body;
        if (body?.password === '401') return { ok: false, status: 401, data: { message: 'Wrong password' } } as any;
        if (body?.password === '500') return { ok: false, status: 500, data: { message: 'Server boom' } } as any;
        if (body?.password === 'net') return { ok: false, status: 0, error: 'Timeout' } as any;
        if (body?.password === '429') return { ok: false, status: 429 } as any;
        return { ok: true, status: 200, data: { username: 'rafael' } } as any;
      }
      return { ok: true, status: 200 } as any;
    });

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <AuthProvider>
          <Probe />
        </AuthProvider>
      );
    });

    expect(capturedAuth!.isAuthenticated).toBe(false);
    expect(capturedAuth!.canResetWithoutCode).toBe(true);
    expect(window.location.pathname).toBe('/login');
    expect(window.location.search).toContain('returnUrl=');

    // Error variants
    expect(await capturedAuth!.login('admin', '401')).toEqual({ success: false, error: 'Wrong password', status: 401 });
    expect(await capturedAuth!.login('admin', '500')).toEqual({ success: false, error: 'Server boom', status: 500 });
    expect(await capturedAuth!.login('admin', 'net')).toEqual({ success: false, error: 'Network error: Timeout', status: 0 });
    expect(await capturedAuth!.login('admin', '429')).toEqual({ success: false, error: 'Server error (HTTP 429).', status: 429 });

    // Login success restores returnUrl
    let loginResult: any;
    await act(async () => {
      loginResult = await capturedAuth!.login('admin', 'ok');
    });
    expect(loginResult).toEqual({ success: true });
    expect(capturedAuth!.isAuthenticated).toBe(true);
    expect(capturedAuth!.username).toBe('rafael');
    expect(window.location.pathname).toBe('/workspaces/ws-1');

    // Logout resets state
    await act(async () => {
      await capturedAuth!.logout();
    });
    expect(capturedAuth!.isAuthenticated).toBe(false);
    expect(window.location.pathname).toBe('/');
  });

  it('handles incomplete setup and authenticated session on mount', async () => {
    let capturedAuth: ReturnType<typeof useAuth> | null = null;
    const Probe = () => {
      capturedAuth = useAuth();
      return null;
    };

    vi.spyOn(apiClient, 'apiFetch')
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { isSetupCompleted: false, canResetWithoutCode: false, isRecoveryModeEnabled: false },
      } as any)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { isSetupCompleted: true, canResetWithoutCode: false, isRecoveryModeEnabled: false },
      } as any)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { isAuthenticated: true, username: 'superadmin' },
      } as any);

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <AuthProvider>
          <Probe />
        </AuthProvider>
      );
    });
    expect(capturedAuth!.isSetupCompleted).toBe(false);
    expect(capturedAuth!.isAuthenticated).toBe(false);

    await act(async () => {
      await capturedAuth!.checkAuthAndSetup();
    });
    expect(capturedAuth!.isAuthenticated).toBe(true);
    expect(capturedAuth!.username).toBe('superadmin');
  });
});
