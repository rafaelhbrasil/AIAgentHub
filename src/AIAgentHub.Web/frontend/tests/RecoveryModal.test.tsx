// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { RecoveryModal } from '../src/components/auth/RecoveryModal';
import { AuthContext } from '../src/context/AuthContext';
import { ToastProvider } from '../src/context/ToastContext';
import * as apiClient from '../src/services/apiClient';

describe('RecoveryModal', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  const createAuthContextValue = (canResetWithoutCode: boolean) => ({
    isSetupCompleted: true,
    canResetWithoutCode,
    isRecoveryModeEnabled: canResetWithoutCode,
    isAuthenticated: false,
    username: 'admin',
    isLoading: false,
    checkAuthAndSetup: vi.fn().mockResolvedValue(undefined),
    login: vi.fn().mockResolvedValue({ success: true }),
    logout: vi.fn().mockResolvedValue(undefined),
    setIsSetupCompleted: vi.fn(),
    setIsAuthenticated: vi.fn(),
    setUsername: vi.fn(),
  });

  const setInputValue = (input: HTMLInputElement, value: string) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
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

  it('validates empty recovery code, handles API failure, and resets on valid code', async () => {
    const authCtx = createAuthContextValue(false);
    const onResetSuccess = vi.fn();
    const onCancel = vi.fn();

    const apiSpy = vi
      .spyOn(apiClient, 'apiFetch')
      .mockResolvedValueOnce({ ok: false, status: 400, data: { message: 'Code mismatch' } } as any)
      .mockResolvedValueOnce({ ok: true, status: 200, data: { success: true } } as any);

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ToastProvider>
          <AuthContext.Provider value={authCtx}>
            <RecoveryModal onResetSuccess={onResetSuccess} onCancel={onCancel} />
          </AuthContext.Provider>
        </ToastProvider>
      );
    });

    const resetBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Reset System')
    )!;

    // Empty submit does not call API
    await act(async () => resetBtn.click());
    expect(apiSpy).not.toHaveBeenCalled();

    // Enter code and submit (invalid response)
    const input = container.querySelector('#recoveryCodeInput') as HTMLInputElement;
    await act(async () => setInputValue(input, 'AAAA-BBBB-CCCC-DDDD'));
    await act(async () => resetBtn.click());
    expect(apiSpy).toHaveBeenCalledWith('/api/v1/auth/recover', {
      method: 'POST',
      body: { recoveryCode: 'AAAA-BBBB-CCCC-DDDD' },
    });
    expect(onResetSuccess).not.toHaveBeenCalled();

    // Second submit succeeds
    await act(async () => resetBtn.click());
    expect(authCtx.setIsSetupCompleted).toHaveBeenCalledWith(false);
    expect(authCtx.setIsAuthenticated).toHaveBeenCalledWith(false);
    expect(onResetSuccess).toHaveBeenCalledTimes(1);

    // Cancel triggers callback
    const cancelBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Cancel')!;
    await act(async () => cancelBtn.click());
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('supports two-step emergency wipe flow when canResetWithoutCode is enabled', async () => {
    const authCtx = createAuthContextValue(true);
    const onResetSuccess = vi.fn();

    const apiSpy = vi
      .spyOn(apiClient, 'apiFetch')
      .mockResolvedValueOnce({ ok: false, status: 500, error: 'Wipe failed' } as any)
      .mockResolvedValueOnce({ ok: true, status: 200, data: { success: true } } as any);

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ToastProvider>
          <AuthContext.Provider value={authCtx}>
            <RecoveryModal onResetSuccess={onResetSuccess} onCancel={vi.fn()} />
          </AuthContext.Provider>
        </ToastProvider>
      );
    });

    const startWipeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Reset System Without Code')
    )!;
    await act(async () => startWipeBtn.click());
    expect(container.textContent).toContain('FORCE DATA WIPE WARNING');

    // Cancel back to step 0 and re-enter step 1
    await act(async () => {
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Cancel')!.click();
    });
    expect(container.querySelector('#recoveryCodeInput')).not.toBeNull();

    await act(async () => {
      Array.from(container.querySelectorAll('button'))
        .find((b) => b.textContent?.includes('Reset System Without Code'))!
        .click();
    });

    // Proceed to step 2
    await act(async () => {
      Array.from(container.querySelectorAll('button'))
        .find((b) => b.textContent?.includes('I Understand, Proceed'))!
        .click();
    });
    expect(container.textContent).toContain('FINAL CONFIRMATION REQUIRED');

    // Cancel on step 2 returns to step 0
    await act(async () => {
      Array.from(container.querySelectorAll('button')).find((b) => b.textContent === 'Cancel')!.click();
    });
    await act(async () => {
      Array.from(container.querySelectorAll('button'))
        .find((b) => b.textContent?.includes('Reset System Without Code'))!
        .click();
    });
    await act(async () => {
      Array.from(container.querySelectorAll('button'))
        .find((b) => b.textContent?.includes('I Understand, Proceed'))!
        .click();
    });

    // First confirm fails, second succeeds
    const confirmBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('CONFIRM DATA WIPE')
    )!;
    await act(async () => confirmBtn.click());
    expect(onResetSuccess).not.toHaveBeenCalled();

    await act(async () => confirmBtn.click());
    expect(apiSpy).toHaveBeenCalledWith('/api/v1/auth/recover-wipe', { method: 'POST' });
    expect(authCtx.checkAuthAndSetup).toHaveBeenCalled();
    expect(onResetSuccess).toHaveBeenCalledTimes(1);
  });
});
