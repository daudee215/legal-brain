import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanCode, pendingReferral, referralLink, rememberReferral } from '../../src/lib/cloud/referrals';

afterEach(() => {
  window.localStorage.clear();
  vi.useRealTimers();
});

describe('referral codes on this device', () => {
  it('accepts only 8-character codes, in any case', () => {
    expect(cleanCode(' ab12cd34 ')).toBe('AB12CD34');
    for (const bad of ['', 'AB12CD3', 'AB12CD345', 'ZZZZZZZZ', "x' or 1=1", null, undefined]) expect(cleanCode(bad)).toBeNull();
  });

  it('remembers the code from the link and forgets it after 30 days', () => {
    vi.useFakeTimers({ now: new Date('2026-12-11T10:00:00Z') });
    rememberReferral('?plan=solo&ref=ab12cd34');
    expect(pendingReferral()).toBe('AB12CD34');
    vi.setSystemTime(new Date('2027-01-11T10:00:00Z'));
    expect(pendingReferral()).toBeNull();
  });

  it('ignores a page without a code, and keeps an earlier one', () => {
    rememberReferral('?ref=AB12CD34');
    rememberReferral('?plan=firm');
    expect(pendingReferral()).toBe('AB12CD34');
  });

  it('builds the sign-up link', () => {
    expect(referralLink('AB12CD34', 'https://wakeelpropk.com')).toBe('https://wakeelpropk.com/signup/?ref=AB12CD34');
  });
});

describe('referral rules (supabase/referrals.sql, payments.sql)', () => {
  const sql = readFileSync('supabase/referrals.sql', 'utf8');
  const fn = (name: string) => sql.slice(sql.indexOf(`function public.${name}(`)).split('end $$;')[0];

  it('a month is given only when a payment is approved, once per referred chamber', () => {
    expect(readFileSync('supabase/payments.sql', 'utf8')).toMatch(/if p_approve then[\s\S]*public\.credit_referral\(p\.chamber_id, p_id\)/);
    expect(fn('credit_referral')).toMatch(/referral_credited_at is null/);
    expect(sql).toMatch(/revoke all on function public\.credit_referral\(uuid, bigint\) from public, anon, authenticated;/);
  });

  it('a claim is limited to the new chamber\'s senior, within 7 days, once, and never your own chamber', () => {
    const claim = fn('claim_referral');
    expect(claim).toMatch(/member_role\(p_chamber\) is distinct from 'senior'/);
    expect(claim).toMatch(/v_ref = p_chamber/);
    expect(claim).toMatch(/members where chamber_id = v_ref and user_id = auth\.uid\(\)/);
    expect(claim).toMatch(/referred_by is null and created_at > now\(\) - interval '7 days'/);
  });

  it('members cannot set who referred them directly', () => {
    expect(readFileSync('supabase/security-2026-12.sql', 'utf8')).toMatch(/grant update \(name, plan\) on public\.chambers to authenticated;/);
  });
});
