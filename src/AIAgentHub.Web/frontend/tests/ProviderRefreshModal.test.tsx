// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { ProviderRefreshModal } from '../src/components/providers/ProviderRefreshModal';
import { ProviderDto, ProviderStatus } from '../src/types/provider';

type Listener = (event: MessageEvent) => void;

class MockEventSource {
  static instances: MockEventSource[] = [];
  url: string;
  listeners: Record<string, Listener[]> = {};
  onerror: ((err: Event) => void) | null = null;
  closed = false;

  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }

  addEventListener(type: string, cb: Listener) {
    if (!this.listeners[type]) {
      this.listeners[type] = [];
    }
    this.listeners[type].push(cb);
  }

  emit(type: string, payload: unknown) {
    const evt = { data: JSON.stringify(payload) } as MessageEvent;
    (this.listeners[type] || []).forEach((cb) => cb(evt));
  }

  emitRaw(type: string, rawData: string) {
    const evt = { data: rawData } as MessageEvent;
    (this.listeners[type] || []).forEach((cb) => cb(evt));
  }

  close() {
    this.closed = true;
  }
}

describe('ProviderRefreshModal', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;
  const originalEventSource = globalThis.EventSource;

  beforeEach(() => {
    MockEventSource.instances = [];
    (globalThis as unknown as { EventSource: typeof MockEventSource }).EventSource = MockEventSource;
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    container.remove();
    globalThis.EventSource = originalEventSource;
    vi.restoreAllMocks();
  });

  it('streams init, provider_completed badges, and completed events to completion', async () => {
    const onComplete = vi.fn();
    const onClose = vi.fn();
    root = createRoot(container);

    await act(async () => {
      root!.render(<ProviderRefreshModal onComplete={onComplete} onClose={onClose} />);
    });

    const es = MockEventSource.instances[0];
    expect(es.url).toBe('/api/v1/providers/refresh-stream');
    expect(container.textContent).toContain('Detecting installed providers...');
    const closeBtn = container.querySelector('#closeRefreshModalBtn') as HTMLButtonElement;
    expect(closeBtn.disabled).toBe(true);
    expect(closeBtn.textContent).toBe('Please wait...');

    await act(async () => {
      es.emit('init', {
        totalInstalled: 5,
        providers: [
          { id: 'p1', displayName: 'Claude Code' },
          { id: 'p2', displayName: 'Codex CLI' },
          { id: 'p3', displayName: 'Gemini CLI' },
          { id: 'p4', displayName: 'Old CLI' },
          { id: 'p5', displayName: 'Broken CLI' },
        ],
      });
    });

    expect(container.textContent).toContain('Checking 5 providers in parallel...');
    expect(container.textContent).toContain('0 / 5 (0%)');
    expect(container.textContent).toContain('Checking...');

    const statuses = [
      { id: 'p1', status: ProviderStatus.Ready, count: 1, pct: 20, label: 'Operational' },
      { id: 'p2', status: ProviderStatus.Unauthenticated, count: 2, pct: 40, label: 'Not authenticated' },
      { id: 'p3', status: ProviderStatus.QuotaExceeded, count: 3, pct: 60, label: 'Quota Exceeded' },
      { id: 'p4', status: ProviderStatus.Discontinued, count: 4, pct: 80, label: 'Discontinued' },
      { id: 'p5', status: ProviderStatus.NotInstalled, count: 5, pct: 100, label: 'Failed' },
    ];

    for (const s of statuses) {
      await act(async () => {
        es.emit('provider_completed', {
          completedCount: s.count,
          percentage: s.pct,
          provider: { id: s.id, status: s.status, message: 'done' },
        });
      });
      expect(container.textContent).toContain(s.label);
    }

    const updatedProviders: ProviderDto[] = [
      {
        id: 'p1',
        displayName: 'Claude Code',
        description: '',
        isInstalled: true,
        capabilities: 0,
        supportedModels: [],
        status: ProviderStatus.Ready,
        message: 'OK',
      },
    ];

    await act(async () => {
      es.emit('completed', { providers: updatedProviders });
    });

    expect(es.closed).toBe(true);
    expect(onComplete).toHaveBeenCalledWith(updatedProviders);
    expect(container.textContent).toContain('Refresh completed successfully.');
    expect(closeBtn.disabled).toBe(false);
    expect(closeBtn.textContent).toBe('Close');

    await act(async () => {
      closeBtn.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('handles zero installed providers, malformed payloads, and stream errors', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const onComplete = vi.fn();
    const onClose = vi.fn();
    root = createRoot(container);

    await act(async () => {
      root!.render(<ProviderRefreshModal onComplete={onComplete} onClose={onClose} />);
    });

    const es = MockEventSource.instances[0];

    await act(async () => {
      es.emit('init', { totalInstalled: 0, providers: [] });
    });
    expect(container.textContent).toContain('No installed providers detected.');

    await act(async () => {
      es.emitRaw('init', '{bad-json');
      es.emitRaw('provider_completed', '{bad-json');
      es.emitRaw('completed', '{bad-json');
    });
    expect(errSpy).toHaveBeenCalledWith('Error parsing init event', expect.any(Error));
    expect(errSpy).toHaveBeenCalledWith('Error parsing provider_completed event', expect.any(Error));
    expect(errSpy).toHaveBeenCalledWith('Error parsing completed event', expect.any(Error));
    expect(es.closed).toBe(true);

    await act(async () => {
      es.onerror?.(new Event('error'));
    });
    expect(warnSpy).toHaveBeenCalled();
    expect((container.querySelector('#closeRefreshModalBtn') as HTMLButtonElement).disabled).toBe(false);

    // Unmount closes stream cleanly
    await act(async () => {
      root!.unmount();
    });
    root = null;
    es.emit('init', { totalInstalled: 1, providers: [{ id: 'x', displayName: 'X' }] });
    expect(onComplete).not.toHaveBeenCalled();
  });
});
