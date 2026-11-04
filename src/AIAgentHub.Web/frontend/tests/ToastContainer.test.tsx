// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ToastContainer } from '../src/components/common/ToastContainer';
import { ToastProvider, useToast } from '../src/context/ToastContext';

const TestTrigger: React.FC = () => {
  const { showToast } = useToast();
  return (
    <div>
      <button id="btn-success" onClick={() => showToast('Operation successful', 'success')}>
        Success
      </button>
      <button id="btn-error" onClick={() => showToast('Operation failed', 'error')}>
        Error
      </button>
      <button id="btn-warning" onClick={() => showToast('Operation warning', 'warning')}>
        Warning
      </button>
      <button id="btn-info" onClick={() => showToast('Operation info', 'info')}>
        Info
      </button>
    </div>
  );
};

describe('ToastContainer', () => {
  it('renders nothing when there are no active toasts', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <ToastProvider>
          <ToastContainer />
        </ToastProvider>
      );
    });

    expect(container.querySelector('#toastContainer')).toBeNull();

    act(() => root.unmount());
    container.remove();
  });

  it('renders toast notifications and removes them on click', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <ToastProvider>
          <TestTrigger />
          <ToastContainer />
        </ToastProvider>
      );
    });

    // Trigger success and error toasts
    const btnSuccess = container.querySelector('#btn-success') as HTMLButtonElement;
    const btnError = container.querySelector('#btn-error') as HTMLButtonElement;

    await act(async () => {
      btnSuccess.click();
      btnError.click();
    });

    const toastBox = container.querySelector('#toastContainer');
    expect(toastBox).not.toBeNull();
    expect(container.textContent).toContain('Operation successful');
    expect(container.textContent).toContain('Operation failed');

    // Click on a toast to dismiss it
    const toastItems = container.querySelectorAll('.toast');
    expect(toastItems).toHaveLength(2);

    await act(async () => {
      (toastItems[0] as HTMLButtonElement).click();
    });

    expect(container.textContent).not.toContain('Operation successful');
    expect(container.textContent).toContain('Operation failed');

    act(() => root.unmount());
    container.remove();
  });

  it('auto-dismisses toast notifications after timeout', async () => {
    vi.useFakeTimers();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <ToastProvider>
          <TestTrigger />
          <ToastContainer />
        </ToastProvider>
      );
    });

    const btnWarning = container.querySelector('#btn-warning') as HTMLButtonElement;
    await act(async () => {
      btnWarning.click();
    });
    expect(container.textContent).toContain('Operation warning');

    await act(async () => {
      vi.advanceTimersByTime(4500);
    });
    expect(container.textContent).not.toContain('Operation warning');

    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });
});
