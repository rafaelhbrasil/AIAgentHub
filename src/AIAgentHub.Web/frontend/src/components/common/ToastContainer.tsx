import React from 'react';
import { useToast } from '../../context/ToastContext';

const TOAST_ICONS: Record<string, string> = {
  success: '✔️',
  error: '❌',
  warning: '⚠️',
  info: 'ℹ️',
};

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div id="toastContainer" className="toast-container">
      {toasts.map((toast) => (
        <button
          type="button"
          key={toast.id}
          className={`toast ${toast.type}`}
          aria-label="Dismiss notification"
          onClick={() => removeToast(toast.id)}
          style={{ cursor: 'pointer', textAlign: 'left', font: 'inherit' }}
        >
          <span>{TOAST_ICONS[toast.type] || 'ℹ️'}</span>
          <span>{toast.message}</span>
        </button>
      ))}
    </div>
  );
};
