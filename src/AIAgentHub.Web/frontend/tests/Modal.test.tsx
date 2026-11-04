// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Modal } from '../src/components/common/Modal';
import { ModalProvider, useModal } from '../src/context/ModalContext';

const TestModalTrigger: React.FC = () => {
  const { showModal, hideModal } = useModal();
  return (
    <div>
      <button
        id="open-modal-btn"
        onClick={() =>
          showModal(
            'Test Dialog Title',
            <div id="modal-test-content">Dialog Body Content</div>,
            <button id="modal-action-btn" onClick={hideModal}>Action</button>,
            'lg'
          )
        }
      >
        Open
      </button>
    </div>
  );
};

describe('Modal & ModalContext', () => {
  it('throws error when useModal is called outside ModalProvider', () => {
    let caughtError: any = null;
    const ComponentWithoutProvider: React.FC = () => {
      try {
        useModal();
      } catch (err) {
        caughtError = err;
      }
      return null;
    };

    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => {
      root.render(<ComponentWithoutProvider />);
    });

    expect(caughtError?.message).toBe('useModal must be used within a ModalProvider');

    act(() => root.unmount());
    container.remove();
  });

  it('renders null when no modal is active', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <ModalProvider>
          <Modal />
        </ModalProvider>
      );
    });

    expect(container.querySelector('#modalContainer')).toBeNull();

    act(() => root.unmount());
    container.remove();
  });

  it('opens modal, renders content, footer and custom size, and handles close button and backdrop click', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <ModalProvider>
          <TestModalTrigger />
          <Modal />
        </ModalProvider>
      );
    });

    const openBtn = container.querySelector('#open-modal-btn') as HTMLButtonElement;
    await act(async () => {
      openBtn.click();
    });

    expect(container.querySelector('#modalContainer')).not.toBeNull();
    expect(container.textContent).toContain('Test Dialog Title');
    expect(container.querySelector('#modal-test-content')).not.toBeNull();
    expect(container.querySelector('#modal-action-btn')).not.toBeNull();
    expect(container.querySelector('.modal-lg')).not.toBeNull();

    // Close button click
    const closeBtn = container.querySelector('#modalCloseBtn') as HTMLButtonElement;
    await act(async () => {
      closeBtn.click();
    });
    expect(container.querySelector('#modalContainer')).toBeNull();

    // Reopen and test backdrop click
    await act(async () => {
      openBtn.click();
    });
    expect(container.querySelector('#modalContainer')).not.toBeNull();

    const backdrop = container.querySelector('.modal-backdrop') as HTMLButtonElement;
    await act(async () => {
      backdrop.click();
    });
    expect(container.querySelector('#modalContainer')).toBeNull();

    act(() => root.unmount());
    container.remove();
  });

  it('handles Escape keydown to close modal and restores body styles', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <ModalProvider>
          <TestModalTrigger />
          <Modal />
        </ModalProvider>
      );
    });

    const openBtn = container.querySelector('#open-modal-btn') as HTMLButtonElement;
    await act(async () => {
      openBtn.click();
    });

    expect(document.body.style.overflow).toBe('hidden');
    expect(document.body.style.touchAction).toBe('none');

    // Press Escape
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(container.querySelector('#modalContainer')).toBeNull();
    expect(document.body.style.overflow).toBe('');

    act(() => root.unmount());
    container.remove();
  });
});
