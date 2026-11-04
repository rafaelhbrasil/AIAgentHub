import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../services/apiClient';
import { ModelInfo, ProviderDto } from '../../types/provider';
import { isProviderOperational } from '../../utils/providerSort';
import { ProviderSelect } from '../common/ProviderSelect';

interface CreateConversationModalProps {
  defaultProviderId: string;
  defaultModelId?: string;
  onSubmit: (title: string, providerId: string, modelId?: string) => Promise<void>;
  onCancel: () => void;
}

export const CreateConversationModal: React.FC<CreateConversationModalProps> = ({
  defaultProviderId,
  defaultModelId,
  onSubmit,
  onCancel,
}) => {
  const [title, setTitle] = useState<string>('');
  const [availableProviders, setAvailableProviders] = useState<ProviderDto[]>([]);
  const [providerId, setProviderId] = useState<string>(defaultProviderId || '');
  const [modelId, setModelId] = useState<string>(defaultModelId || '');
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [isLoadingProviders, setIsLoadingProviders] = useState<boolean>(true);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    const fetchProviders = async () => {
      setIsLoadingProviders(true);
      try {
        const res = await apiFetch<ProviderDto[]>('/api/v1/providers');
        if (res.ok && res.data) {
          const operational = res.data.filter(isProviderOperational);
          setAvailableProviders(operational);
          if (operational.length > 0) {
            const hasDefault = operational.some((p) => p.id === defaultProviderId);
            setProviderId(hasDefault ? defaultProviderId : operational[0].id);
          } else {
            setProviderId('');
          }
        }
      } finally {
        setIsLoadingProviders(false);
      }
    };
    fetchProviders();
  }, [defaultProviderId]);

  useEffect(() => {
    const loadModels = async () => {
      if (!providerId) {
        setModels([]);
        return;
      }
      const res = await apiFetch<ModelInfo[]>(`/api/v1/providers/${providerId}/models`);
      if (res.ok && res.data) {
        setModels(res.data.filter((m) => m.isDisplayed !== false));
      } else {
        setModels([]);
      }
    };
    loadModels();
  }, [providerId]);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || !providerId) return;

    setIsSubmitting(true);
    try {
      await onSubmit(cleanTitle, providerId, modelId || undefined);
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderProviderSelect = () => (
    <ProviderSelect
      id="convProviderSelect"
      value={providerId}
      onChange={(val) => {
        setProviderId(val);
        setModelId('');
      }}
      availableProviders={availableProviders}
      isLoading={isLoadingProviders}
      onCancel={onCancel}
      emptyStateSuffix="page first."
    />
  );

  return (
    <form onSubmit={handleSubmit}>
      <div className="form-group">
        <label className="form-label" htmlFor="convTopicInput">Conversation Topic</label>
        <input
          type="text"
          id="convTopicInput"
          className="form-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Implement user authentication, Fix bug in API..."
          autoFocus
          required
        />
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="convProviderSelect">AI Assistant Provider</label>
        {renderProviderSelect()}
      </div>

      {models.length > 0 && (
        <div className="form-group">
          <label className="form-label" htmlFor="convModelSelect">Model (Optional)</label>
          <select
            id="convModelSelect"
            className="form-select"
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
          >
            <option value="">Default Model</option>
            {models
              .filter((m) => m.id && m.id.toLowerCase() !== 'default')
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.displayName || m.id}
                </option>
              ))}
          </select>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '20px' }}>
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </button>
        <button
          type="submit"
          className="btn btn-primary"
          id="confirmCreateConvBtn"
          disabled={isSubmitting || !title.trim() || !providerId || availableProviders.length === 0}
        >
          {isSubmitting ? 'Creating...' : 'Create Conversation'}
        </button>
      </div>
    </form>
  );
};
