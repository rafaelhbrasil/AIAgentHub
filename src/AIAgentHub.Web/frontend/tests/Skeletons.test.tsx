// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { DashboardSkeletons, ProviderSkeletons } from '../src/components/common/Skeletons';

describe('Skeletons Components', () => {
  it('renders DashboardSkeletons correctly with stat cards and row placeholders', () => {
    const html = renderToString(<DashboardSkeletons />);
    expect(html).toContain('grid-cols-3');
    expect(html).toContain('skeleton-stat');
    expect(html).toContain('skeleton-badge');
    expect(html).toContain('skeleton-card');
  });

  it('renders ProviderSkeletons correctly with title, refresh button, and provider cards', () => {
    const html = renderToString(<ProviderSkeletons />);
    expect(html).toContain('AI Providers');
    expect(html).toContain('Refresh All Providers');
    expect(html).toContain('grid-cols-3');
    expect(html).toContain('skeleton-card');
    expect(html).toContain('skeleton-badge');
  });
});
