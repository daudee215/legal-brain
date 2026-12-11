import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy } from '../../src/lib/csp';

describe('content security policy', () => {
  it('allows this site and the Supabase project only', () => {
    const p = contentSecurityPolicy('https://abc.supabase.co');
    expect(p).toContain("connect-src 'self' https://abc.supabase.co wss://abc.supabase.co data: blob:");
    expect(p).toContain("object-src 'none'");
    expect(p).toContain("base-uri 'self'");
    expect(p).not.toMatch(/'unsafe-eval'/);
  });
  it('falls back to this site when cloud is not set up', () => {
    expect(contentSecurityPolicy('')).toContain("connect-src 'self' data: blob:");
    expect(contentSecurityPolicy('http://plain.example')).not.toContain('plain.example');
  });
});
