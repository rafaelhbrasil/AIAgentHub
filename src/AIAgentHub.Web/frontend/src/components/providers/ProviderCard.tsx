import React, { useState, useEffect } from 'react';
import { ProviderDto, ModelInfo, ProviderStatusDto } from '../../types/provider';
import { formatModelsSummary } from '../../utils/formatting';
import {
  isDiscontinuedStatus,
  isReadyStatus,
  isNotInstalledStatus,
  isUnauthenticatedStatus,
  isQuotaExceededStatus,
} from '../../utils/providerSort';
import { apiFetch } from '../../services/apiClient';
import { useToast } from '../../context/ToastContext';

interface ProviderCardProps {
  provider: ProviderDto;
  onOpenModelsModal: (provider: ProviderDto) => void;
  onOpenSettingsModal?: (provider: ProviderDto) => void;
  onOpenInstallModal: (provider: ProviderDto) => void;
  onOpenExternalLink: (url: string) => void;
  onStatusUpdated?: (updatedProvider: ProviderDto) => void;
}

function getProviderStatusPresentation(status: string | undefined): {
  statusText: string;
  statusClass: string;
  messageBg: string;
  messageColor: string;
} {
  if (isDiscontinuedStatus(status)) {
    return {
      statusText: 'Discontinued',
      statusClass: 'badge badge-error',
      messageBg: 'rgba(239, 68, 68, 0.1)',
      messageColor: '#ef4444',
    };
  }
  if (isReadyStatus(status)) {
    return {
      statusText: 'Operational',
      statusClass: 'badge badge-ready',
      messageBg: 'rgba(34, 197, 94, 0.1)',
      messageColor: '#22c55e',
    };
  }
  if (isNotInstalledStatus(status)) {
    return {
      statusText: 'Not Installed',
      statusClass: 'badge badge-notinstalled',
      messageBg: 'rgba(239, 68, 68, 0.1)',
      messageColor: '#ef4444',
    };
  }
  if (isUnauthenticatedStatus(status)) {
    return {
      statusText: 'Not Authenticated',
      statusClass: 'badge badge-warning',
      messageBg: 'rgba(251, 191, 36, 0.1)',
      messageColor: '#fbbf24',
    };
  }
  if (isQuotaExceededStatus(status)) {
    return {
      statusText: 'Quota Exceeded',
      statusClass: 'badge badge-error',
      messageBg: 'rgba(239, 68, 68, 0.1)',
      messageColor: '#ef4444',
    };
  }
  return {
    statusText: 'Unknown',
    statusClass: 'badge',
    messageBg: 'rgba(251, 191, 36, 0.1)',
    messageColor: '#fbbf24',
  };
}

export const ProviderCard: React.FC<ProviderCardProps> = ({
  provider,
  onOpenModelsModal,
  onOpenSettingsModal,
  onOpenInstallModal,
  onOpenExternalLink,
  onStatusUpdated,
}) => {
  const { showToast } = useToast();
  const [currentProvider, setCurrentProvider] = useState<ProviderDto>(provider);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  useEffect(() => {
    setCurrentProvider(provider);
  }, [provider]);

  const isNotInstalled = isNotInstalledStatus(currentProvider.status);
  const isUnauthenticated = isUnauthenticatedStatus(currentProvider.status);
  const message = currentProvider.message || '';
  const { statusText, statusClass, messageBg, messageColor } =
    getProviderStatusPresentation(currentProvider.status);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const [statusRes, modelsRes] = await Promise.all([
        apiFetch<ProviderStatusDto>(`/api/v1/providers/${currentProvider.id}/status?refresh=true`),
        apiFetch<ModelInfo[]>(`/api/v1/providers/${currentProvider.id}/models?refresh=true`),
      ]);

      const updated: ProviderDto = {
        ...currentProvider,
        status: statusRes.ok && statusRes.data ? statusRes.data.status : currentProvider.status,
        message: statusRes.ok && statusRes.data ? statusRes.data.message : currentProvider.message,
        quotaResetsAt: statusRes.ok && statusRes.data ? statusRes.data.quotaResetsAt : currentProvider.quotaResetsAt,
        documentationUrl:
          (statusRes.ok && statusRes.data?.documentationUrl) || currentProvider.documentationUrl,
        supportedModels: modelsRes.ok && modelsRes.data ? modelsRes.data : currentProvider.supportedModels,
      };

      setCurrentProvider(updated);
      onStatusUpdated?.(updated);
      showToast(`${currentProvider.displayName} refreshed.`, 'info');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleAuthenticate = async () => {
    const res = await apiFetch<{ message?: string }>(`/api/v1/providers/${currentProvider.id}/authenticate`, {
      method: 'POST',
    });
    if (res.ok) {
      showToast(res.data?.message || 'Launched authentication.', 'success');
      setTimeout(handleRefresh, 3000);
    } else {
      showToast('Authentication failed.', 'error');
    }
  };

  return (
    <div className="card glass" id={`provider-card-${currentProvider.id}`}>
      <div className="card-title">
        <span>{currentProvider.displayName}</span>
        <span className={statusClass} id={`provider-status-${currentProvider.id}`}>
          {isRefreshing ? 'Checking...' : statusText}
        </span>
      </div>
      <div className="card-subtitle">{currentProvider.description}</div>

      <div style={{ margin: '12px 0', fontSize: '0.85rem' }}>
        <strong>Models:</strong>{' '}
        <button
          type="button"
          className="btn-link-inline"
          onClick={() => onOpenModelsModal(currentProvider)}
        >
          {formatModelsSummary(currentProvider.supportedModels)}
        </button>
      </div>

      {message && (
        <div
          style={{
            padding: '10px',
            borderRadius: '4px',
            fontSize: '0.85rem',
            marginBottom: '12px',
            background: messageBg,
            color: messageColor,
          }}
        >
          {message}
        </div>
      )}

      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        {isNotInstalled && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onOpenInstallModal(currentProvider)}
          >
            📥 Install Instructions
          </button>
        )}
        {isUnauthenticated && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleAuthenticate}
          >
            🔑 Authenticate
          </button>
        )}
        <button
          type="button"
          className="btn btn-secondary"
          id={`refresh-btn-${currentProvider.id}`}
          onClick={handleRefresh}
          disabled={isRefreshing}
        >
          {isRefreshing ? (
            <>
              <span className="spinner-sm" style={{ marginRight: '6px' }} /> Checking...
            </>
          ) : (
            '🔄 Refresh'
          )}
        </button>
        {onOpenSettingsModal && (
          <button
            type="button"
            className="btn btn-secondary"
            id={`settings-btn-${currentProvider.id}`}
            onClick={() => onOpenSettingsModal(currentProvider)}
            title="Provider parameters & model visibility"
          >
            ⚙️ Settings
          </button>
        )}
        {currentProvider.documentationUrl && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onOpenExternalLink(currentProvider.documentationUrl!)}
          >
            🌐 Official Website
          </button>
        )}
      </div>
    </div>
  );
};
