-- Wakeel Pro: referral credits. A chamber that brings in another chamber gets one free month, once the new
-- chamber's first payment is approved. Run before payments.sql (its admin_decide_payment calls credit_referral).
-- Safe to re-run.
--
-- Why only after a real payment: free months for sign-ups alone would invite fake sign-ups. Paying for at least a
-- month to earn one free month is never worth faking.

alter table public.chambers add column if not exists referred_by uuid references public.chambers (id) on delete set null;
alter table public.chambers add column if not exists referral_credited_at timestamptz;
-- Members cannot write these: chamber updates are limited to (name, plan) by security-2026-12.sql.

create table if not exists public.referral_codes (
  chamber_id uuid primary key references public.chambers (id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);
alter table public.referral_codes enable row level security;
revoke all on table public.referral_codes from public, anon, authenticated;

create table if not exists public.referral_credits (
  id bigint generated always as identity primary key,
  referrer uuid references public.chambers (id) on delete set null,
  referred uuid references public.chambers (id) on delete set null,
  payment_id bigint,
  months int not null default 1,
  created_at timestamptz not null default now()
);
alter table public.referral_credits enable row level security;
revoke all on table public.referral_credits from public, anon, authenticated;

-- A senior's referral link code (made on first ask), how many chambers joined with it, and free months earned.
create or replace function public.my_referrals(p_chamber uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if public.member_role(p_chamber) is distinct from 'senior' then raise exception 'only a senior can see referrals'; end if;
  select code into v_code from public.referral_codes where chamber_id = p_chamber;
  while v_code is null loop
    begin
      insert into public.referral_codes (chamber_id, code)
        values (p_chamber, upper(left(replace(gen_random_uuid()::text, '-', ''), 8)))
        returning code into v_code;
    exception when unique_violation then
      select code into v_code from public.referral_codes where chamber_id = p_chamber; -- made meanwhile, or a clash: try again
    end;
  end loop;
  return jsonb_build_object(
    'code', v_code,
    'joined', (select count(*) from public.chambers where referred_by = p_chamber),
    'paid', (select count(*) from public.chambers where referred_by = p_chamber and referral_credited_at is not null),
    'months', (select coalesce(sum(months), 0) from public.referral_credits where referrer = p_chamber)
  );
end $$;
revoke all on function public.my_referrals(uuid) from public, anon;
grant execute on function public.my_referrals(uuid) to authenticated;

-- Record who referred a new chamber. Only its senior, only within 7 days of creating it, only once, never a chamber
-- the same person already belongs to. Returns false (no error) when the code is unknown or not allowed, so sign-up
-- never fails because of a referral link.
create or replace function public.claim_referral(p_chamber uuid, p_code text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_ref uuid;
begin
  if public.member_role(p_chamber) is distinct from 'senior' then return false; end if;
  select chamber_id into v_ref from public.referral_codes where code = upper(trim(coalesce(p_code, '')));
  if v_ref is null or v_ref = p_chamber then return false; end if;
  if exists (select 1 from public.members where chamber_id = v_ref and user_id = auth.uid()) then return false; end if;
  update public.chambers set referred_by = v_ref
   where id = p_chamber and referred_by is null and created_at > now() - interval '7 days';
  return found;
end $$;
revoke all on function public.claim_referral(uuid, text) from public, anon;
grant execute on function public.claim_referral(uuid, text) to authenticated;

-- Called by admin_decide_payment (payments.sql) when a payment is approved: the first approved payment of a referred
-- chamber gives its referrer one month. Returns the referrer's chamber id when a month was given, else null.
create or replace function public.credit_referral(p_chamber uuid, p_payment bigint)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_ref uuid;
begin
  update public.chambers set referral_credited_at = now()
   where id = p_chamber and referred_by is not null and referral_credited_at is null
   returning referred_by into v_ref;
  if v_ref is null then return null; end if;
  update public.chambers
     set paid_until = greatest(coalesce(paid_until, now()), now()) + interval '1 month'
   where id = v_ref;
  if not found then return null; end if; -- the referrer's chamber was deleted
  insert into public.referral_credits (referrer, referred, payment_id, months) values (v_ref, p_chamber, p_payment, 1);
  return v_ref;
end $$;
revoke all on function public.credit_referral(uuid, bigint) from public, anon, authenticated;
