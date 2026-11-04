import React from 'react';
import { ProviderDto } from '../../types/provider';

export interface ProviderSelectProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  availableProviders: ProviderDto[];
  isLoading: boolean;
  onCancel?: () => void;
  emptyStateSuffix?: string;
  className?: string;
}

export const ProviderSelect: React.FC<ProviderSelectProps> = ({
  id,
  value,
  onChange,
  availableProviders,
  isLoading,
  onCancel,
  emptyStateSuffix = 'page to configure one.',
  className = 'form-select',
}) => {
  if (isLoading) {
    return (
      <div style={{ color: 'var(--text-muted)', fontSize: '0.88rem', padding: '6px 0' }}>
        Loading available providers...
      </div>
    );
  }

  if (availableProviders.length === 0) {
    return (
      <div
        style={{
          padding: '10px 14px',
          background: 'rgba(239, 68, 68, 0.1)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          borderRadius: '6px',
          color: '#f87171',
          fontSize: '0.85rem',
          lineHeight: 1.5,
        }}
      >
        ⚠️ No operational AI providers are currently available. Please install and authenticate a provider in the{' '}
        <a
          href="/providers"
          onClick={(e) => {
            e.preventDefault();
            onCancel?.();
            window.history.pushState({}, '', '/providers');
            window.dispatchEvent(new PopStateEvent('popstate'));
          }}
          style={{ color: '#60a5fa', textDecoration: 'underline', fontWeight: 600, cursor: 'pointer' }}
        >
          AI Providers
        </a>{' '}
        {emptyStateSuffix}
      </div>
    );
  }

  return (
    <select
      id={id}
      className={className}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {availableProviders.map((p) => (
        <option key={p.id} value={p.id}>
          {p.displayName}
        </option>
      ))}
    </select>
  );
};
