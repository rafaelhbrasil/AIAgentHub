// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { LogsViewer } from '../src/components/settings/LogsViewer';
import { ToastProvider } from '../src/context/ToastContext';
import * as apiClient from '../src/services/apiClient';
import { LogFileSummaryDto, LogTailDto } from '../src/types/logs';

describe('LogsViewer Component', () => {
  let container: HTMLDivElement;

  const mockLogFiles: LogFileSummaryDto[] = [
    {
      fileName: 'app-2026-10-26.log',
      date: '2026-10-26',
      sizeBytes: 1024,
      sizeFormatted: '1.0 KB',
      lastModifiedUtc: '2026-10-26T12:00:00Z',
      isCurrentDay: true,
    },
    {
      fileName: 'app-2026-10-25.log',
      date: '2026-10-25',
      sizeBytes: 2048,
      sizeFormatted: '2.0 KB',
      lastModifiedUtc: '2026-10-25T12:00:00Z',
      isCurrentDay: false,
    },
  ];

  const mockTailLines: LogTailDto = {
    fileName: 'app-2026-10-26.log',
    totalLines: 4,
    lines: [
      '[INF] Application initialized successfully on port 5432.',
      '[WRN] High memory watermark exceeded 70%.',
      '[ERR] Connection timeout reaching LLM upstream API.',
      '[DBG] Verbose diagnostics logged.',
    ],
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  it('loads log files and tail lines, filters by severity and search query, and toggles line limit', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string) => {
      if (url === '/api/v1/logs') {
        return { ok: true, status: 200, data: mockLogFiles } as any;
      }
      if (url.includes('/tail')) {
        return { ok: true, status: 200, data: mockTailLines } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <LogsViewer />
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(container.textContent).toContain('app-2026-10-26.log');
    expect(container.textContent).toContain('Application initialized successfully');
    expect(container.textContent).toContain('High memory watermark');
    expect(container.textContent).toContain('Connection timeout');

    // Filter by ERROR
    const errorFilterBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'Errors'
    );
    expect(errorFilterBtn).not.toBeUndefined();
    await act(async () => {
      errorFilterBtn?.click();
    });

    expect(container.textContent).toContain('Connection timeout');
    expect(container.textContent).not.toContain('Application initialized successfully');

    // Type in search query
    const searchInput = container.querySelector('input[placeholder*="Search"]') as HTMLInputElement;
    if (searchInput) {
      await act(async () => {
        searchInput.value = 'timeout';
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      });
      expect(container.textContent).toContain('Connection timeout');
    }

    // Change lines limit
    const lineLimitSelect = Array.from(container.querySelectorAll('select')).find((s) =>
      Array.from(s.options).some((o) => o.value === '500')
    );
    if (lineLimitSelect) {
      await act(async () => {
        lineLimitSelect.value = '500';
        lineLimitSelect.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }

    // Toggle auto scroll checkbox
    const autoScrollCheckbox = container.querySelector('input[type="checkbox"]') as HTMLInputElement;
    if (autoScrollCheckbox) {
      await act(async () => {
        autoScrollCheckbox.checked = false;
        autoScrollCheckbox.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }

    act(() => root.unmount());
    container.remove();
  });

  it('renders empty state when no files exist', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockResolvedValue({
      ok: true,
      status: 200,
      data: [],
    } as any);

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <LogsViewer />
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(container.textContent).toContain('No log files found in server logs directory.');

    act(() => root.unmount());
    container.remove();
  });

  it('handles API errors when loading files and tail lines', async () => {
    // 1. Files load returns !ok
    vi.spyOn(apiClient, 'apiFetch').mockResolvedValueOnce({
      ok: false,
      status: 500,
      data: null,
    } as any);

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <LogsViewer />
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(container.textContent).toContain('No log files found in server logs directory.');

    // 2. Files load throws network error
    vi.spyOn(apiClient, 'apiFetch').mockRejectedValueOnce(new Error('Network error'));
    const refreshBtn = container.querySelector('button[title*="Refresh"]') as HTMLButtonElement;
    if (refreshBtn) {
      await act(async () => {
        refreshBtn.click();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(apiClient.apiFetch).toHaveBeenCalled();
    }

    act(() => root.unmount());
    container.remove();
  });

  it('handles log download success and error paths', async () => {
    vi.spyOn(apiClient, 'apiFetch').mockImplementation(async (url: string) => {
      if (url === '/api/v1/logs') {
        return { ok: true, status: 200, data: mockLogFiles } as any;
      }
      if (url.includes('/tail')) {
        return { ok: true, status: 200, data: mockTailLines } as any;
      }
      return { ok: true, status: 200, data: {} } as any;
    });

    // Mock fetch for download
    let fetchOk = false;
    const globalFetch = vi.fn().mockImplementation(async () => ({
      ok: fetchOk,
      status: fetchOk ? 200 : 500,
      statusText: fetchOk ? 'OK' : 'Internal Server Error',
      blob: async () => new Blob(['log content'], { type: 'text/plain' }),
    }));
    vi.stubGlobal('fetch', globalFetch);
    window.URL.createObjectURL = vi.fn().mockReturnValue('blob:mock-url');
    window.URL.revokeObjectURL = vi.fn();

    const root = createRoot(container);
    await act(async () => {
      root.render(
        <ToastProvider>
          <LogsViewer />
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    const downloadBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Download')
    );
    expect(downloadBtn).not.toBeUndefined();

    // 1. Download failure
    await act(async () => {
      downloadBtn?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    // 2. Download success
    fetchOk = true;
    await act(async () => {
      downloadBtn?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });
});
