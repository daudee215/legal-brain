import { describe, expect, it } from 'vitest';
import { internalHref } from '../../src/lib/safeLink';

describe('internal links only', () => {
  it('keeps app links and drops other sites', () => {
    expect(internalHref('/app/case/?id=1')).toBe('/app/case/?id=1');
    for (const bad of ['//evil.example', '/\\evil.example', 'https://evil.example', 'javascript:alert(1)', '', undefined]) expect(internalHref(bad)).toBeUndefined();
  });
});
