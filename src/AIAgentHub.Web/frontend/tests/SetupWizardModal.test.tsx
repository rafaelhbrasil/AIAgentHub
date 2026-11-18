// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { SetupWizardModal } from '../src/components/auth/SetupWizardModal';
import { AuthContext } from '../src/context/AuthContext';
import { ToastProvider } from '../src/context/ToastContext';
import * as apiClient from '../src/services/apiClient';

describe('SetupWizardModal', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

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

  it('validates username, password length, confirmation match, handles error, and completes with recovery code', async () => {
    const authCtx = {
      isSetupCompleted: false,
      canResetWithoutCode: false,
      isRecoveryModeEnabled: false,
      isAuthenticated: false,
      username: 'admin',
      isLoading: false,
      checkAuthAndSetup: vi.fn(),
      login: vi.fn(),
      logout: vi.fn(),
      setIsSetupCompleted: vi.fn(),
      setIsAuthenticated: vi.fn(),
      setUsername: vi.fn(),
    };

    const apiSpy = vi
      .spyOn(apiClient, 'apiFetch')
      .mockResolvedValueOnce({ ok: false, status: 400, data: { message: 'Already initialized' } } as any)
      .mockResolvedValueOnce({ ok: true, status: 200, data: { recoveryCode: '1111-2222-3333-4444' } } as any);

    const onComplete = vi.fn();
    root = createRoot(container);

    await act(async () => {
      root!.render(
        <ToastProvider>
          <AuthContext.Provider value={authCtx}>
            <SetupWizardModal onComplete={onComplete} />
          </AuthContext.Provider>
        </ToastProvider>
      );
    });

    const userInput = container.querySelector('#setupUsername') as HTMLInputElement;
    const passInput = container.querySelector('#setupPassword') as HTMLInputElement;
    const confirmInput = container.querySelector('#setupConfirmPassword') as HTMLInputElement;
    const form = container.querySelector('form')!;

    // Empty username
    await act(async () => setInputValue(userInput, '   '));
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(apiSpy).not.toHaveBeenCalled();

    // Short password
    await act(async () => {
      setInputValue(userInput, 'admin');
      setInputValue(passInput, '123');
    });
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(apiSpy).not.toHaveBeenCalled();

    // Mismatched confirm password
    await act(async () => {
      setInputValue(passInput, 'secret123');
      setInputValue(confirmInput, 'different');
    });
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(apiSpy).not.toHaveBeenCalled();

    // Matching password -> server rejects first
    await act(async () => setInputValue(confirmInput, 'secret123'));
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(apiSpy).toHaveBeenCalledTimes(1);
    expect(container.textContent).not.toContain('1111-2222-3333-4444');

    // Second submit succeeds
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(container.textContent).toContain('1111-2222-3333-4444');

    const enterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Enter AI Agent Hub')
    )!;
    await act(async () => enterBtn.click());

    expect(authCtx.setIsSetupCompleted).toHaveBeenCalledWith(true);
    expect(authCtx.setIsAuthenticated).toHaveBeenCalledWith(true);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
