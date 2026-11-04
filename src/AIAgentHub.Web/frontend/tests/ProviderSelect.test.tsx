import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ProviderSelect } from '../src/components/common/ProviderSelect';
import { ProviderDto } from '../src/types/provider';

describe('ProviderSelect', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.restoreAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  it('renders loading state when isLoading is true', async () => {
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ProviderSelect
          id="test-provider-select"
          value=""
          onChange={vi.fn()}
          availableProviders={[]}
          isLoading={true}
        />
      );
    });

    expect(container.textContent).toContain('Loading available providers...');
    act(() => root.unmount());
    container.remove();
  });

  it('renders warning empty state when no providers and navigates on link click', async () => {
    const onCancel = vi.fn();
    const pushStateSpy = vi.spyOn(window.history, 'pushState').mockImplementation(() => {});
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent').mockImplementation(() => true);

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ProviderSelect
          id="test-provider-select"
          value=""
          onChange={vi.fn()}
          availableProviders={[]}
          isLoading={false}
          onCancel={onCancel}
          emptyStateSuffix="page to configure one."
        />
      );
    });

    expect(container.textContent).toContain('No operational AI providers are currently available');
    expect(container.textContent).toContain('page to configure one.');

    const link = container.querySelector('a');
    expect(link).not.toBeNull();
    await act(async () => {
      link?.click();
    });

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(pushStateSpy).toHaveBeenCalledWith({}, '', '/providers');
    expect(dispatchSpy).toHaveBeenCalled();

    act(() => root.unmount());
    container.remove();
  });

  it('renders select dropdown with options and handles change events', async () => {
    const onChange = vi.fn();
    const providers: ProviderDto[] = [
      { id: 'prov-a', displayName: 'Provider A Display', description: '', isInstalled: true, capabilities: 1, supportedModels: [], status: 'Ready' },
      { id: 'prov-b', displayName: 'Provider B Display', description: '', isInstalled: true, capabilities: 1, supportedModels: [], status: 'Ready' },
    ];

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ProviderSelect
          id="test-provider-select"
          value="prov-a"
          onChange={onChange}
          availableProviders={providers}
          isLoading={false}
        />
      );
    });

    const select = container.querySelector('#test-provider-select') as HTMLSelectElement;
    expect(select).not.toBeNull();
    expect(select.value).toBe('prov-a');
    expect(select.options).toHaveLength(2);

    await act(async () => {
      select.value = 'prov-b';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(onChange).toHaveBeenCalledWith('prov-b');

    act(() => root.unmount());
    container.remove();
  });
});
