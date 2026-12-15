import { describe, it, expect } from 'vitest';
import { getServerEndpointInfo } from './formatting';

describe('getServerEndpointInfo', () => {
  it('returns explicit HTTPS port when present', () => {
    const loc = { protocol: 'https:', port: '5001' };

    const result = getServerEndpointInfo(loc);

    expect(result).toEqual({ protocol: 'HTTPS', port: '5001', isHttps: true });
  });

  it('returns explicit HTTP port when present', () => {
    const loc = { protocol: 'http:', port: '5433' };

    const result = getServerEndpointInfo(loc);

    expect(result).toEqual({ protocol: 'HTTP', port: '5433', isHttps: false });
  });

  it('defaults to port 443 when HTTPS port is empty', () => {
    const loc = { protocol: 'https:', port: '' };

    const result = getServerEndpointInfo(loc);

    expect(result).toEqual({ protocol: 'HTTPS', port: '443', isHttps: true });
  });

  it('defaults to port 80 when HTTP port is empty', () => {
    const loc = { protocol: 'http:', port: '' };

    const result = getServerEndpointInfo(loc);

    expect(result).toEqual({ protocol: 'HTTP', port: '80', isHttps: false });
  });

  it('handles uppercase protocol and empty fallback safely', () => {
    const httpsUpper = getServerEndpointInfo({ protocol: 'HTTPS:', port: '8443' });
    const emptyProto = getServerEndpointInfo({ protocol: '', port: '' });

    expect(httpsUpper).toEqual({ protocol: 'HTTPS', port: '8443', isHttps: true });
    expect(emptyProto).toEqual({ protocol: 'HTTP', port: '80', isHttps: false });
  });
});
