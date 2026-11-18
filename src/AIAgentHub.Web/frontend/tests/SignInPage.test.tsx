// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { SignInPage } from '../src/components/auth/SignInPage';
import { AuthContext } from '../src/context/AuthContext';
import { ModalProvider } from '../src/context/ModalContext';
import { Modal } from '../src/components/common/Modal';
import { ToastProvider } from '../src/context/ToastContext';

describe('SignInPage', () => {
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

  it('validates empty username, handles login failure and success, and opens recovery modal when setup is complete', async () => {
    const login = vi
      .fn()
      .mockResolvedValueOnce({ success: false, error: 'Bad credentials' })
      .mockResolvedValueOnce({ success: true });

    const authCtx = {
      isSetupCompleted: true,
      canResetWithoutCode: false,
      isRecoveryModeEnabled: false,
      isAuthenticated: false,
      username: 'admin',
      isLoading: false,
      checkAuthAndSetup: vi.fn(),
      login,
      logout: vi.fn(),
      setIsSetupCompleted: vi.fn(),
      setIsAuthenticated: vi.fn(),
      setUsername: vi.fn(),
    };

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ToastProvider>
          <AuthContext.Provider value={authCtx}>
            <ModalProvider>
              <SignInPage />
              <Modal />
            </ModalProvider>
          </AuthContext.Provider>
        </ToastProvider>
      );
    });

    const form = container.querySelector('form')!;
    const userInput = container.querySelector('#loginUsername') as HTMLInputElement;
    const passInput = container.querySelector('#loginPassword') as HTMLInputElement;

    // Empty username does not call login
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(login).not.toHaveBeenCalled();

    // Invalid credentials
    await act(async () => {
      setInputValue(userInput, 'admin');
      setInputValue(passInput, 'wrong');
    });
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(login).toHaveBeenCalledWith('admin', 'wrong');

    // Valid credentials
    await act(async () => setInputValue(passInput, 'correct'));
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(login).toHaveBeenCalledWith('admin', 'correct');

    // Open recovery modal via link
    const recoverLink = container.querySelector('#recoverLink') as HTMLAnchorElement;
    expect(recoverLink).not.toBeNull();
    await act(async () => {
      recoverLink.click();
    });
    expect(container.textContent).toContain('Reset to Setup Mode using Recovery Code');
  });

  it('shows setup wizard button when setup is not yet completed', async () => {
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

    root = createRoot(container);
    await act(async () => {
      root!.render(
        <ToastProvider>
          <AuthContext.Provider value={authCtx}>
            <ModalProvider>
              <SignInPage />
              <Modal />
            </ModalProvider>
          </AuthContext.Provider>
        </ToastProvider>
      );
    });

    const setupBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Run Setup Wizard')
    )!;
    expect(setupBtn).toBeDefined();
    await act(async () => setupBtn.click());
    expect(container.textContent).toContain('Initial Server Setup');
  });
});
