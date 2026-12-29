import { describe, expect, it } from 'vitest';
import { LEGAL, SUPPORT_EMAIL } from '../../src/lib/legal';

const text = (lang: 'en' | 'ur') => LEGAL.privacy[lang].sections.flatMap((s) => s.p);

describe('the Privacy Policy on leaving a chamber', () => {
  // leaveChamber() removes only the membership; delete_my_account removes the chamber of its last member.
  it('promises deletion when the last member deletes their account, not when they leave', () => {
    const en = text('en').find((p) => p.includes('last member'))!;
    expect(en).not.toContain('When the last member of a chamber leaves');
    expect(en).toContain('When the last member of a chamber deletes their account');
    expect(en).toMatch(/only leaves the chamber.*stay on our server/);
    expect(en).toContain(SUPPORT_EMAIL);
  });
  it('says the same in Urdu', () => {
    const ur = text('ur').find((p) => p.includes('آخری رکن'))!;
    expect(ur).not.toContain('آخری رکن نکل جائے');
    expect(ur).toContain('آخری رکن اپنا اکاؤنٹ مٹا دے');
    expect(ur).toContain('ہمارے سرور پر رہتی ہیں');
    expect(ur).toContain(SUPPORT_EMAIL);
  });
});
