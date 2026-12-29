-- Wakeel Pro: referral credits. A chamber that brings in another chamber gets up to one free month, once the new
-- chamber's first payment is approved. Run before payments.sql (its admin_decide_payment calls credit_referral),
-- or on its own at any time once stage1-2026-12.sql has been run. Safe to re-run.
--
-- Rules that make faking it never pay:
--  - only after the new chamber's first real payment (sign-ups alone earn nothing);
--  - only for a referrer chamber that has itself paid at least once;
--  - worth at most what the new chamber paid for one month: a month of the referrer's own plan, or fewer days when
--    the new chamber pays less per month than that plan costs;
--  - at most 365 free days per referrer in any year.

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
  days int not null default 30,
  created_at timestamptz not null default now()
);
alter table public.referral_credits add column if not exists days int not null default 30;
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
    'months', (select coalesce(sum(days), 0) / 30 from public.referral_credits where referrer = p_chamber),
    'days', (select coalesce(sum(days), 0) from public.referral_credits where referrer = p_chamber)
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
-- chamber gives its referrer free days (see the rules at the top). Returns the referrer's chamber id when days were
-- given, else null. A referred chamber is marked done either way, so one sign-up is only ever counted once.
create or replace function public.referral_days(p_chamber uuid, p_payment bigint)
returns int language plpgsql stable security definer set search_path = public as $$
declare v_ref uuid; v_per_month numeric; v_price numeric; v_used int;
begin
  select referred_by into v_ref from public.chambers
   where id = p_chamber and referred_by is not null and referral_credited_at is null;
  if v_ref is null then return 0; end if;
  if not exists (select 1 from public.payments where chamber_id = v_ref and status = 'approved') then return 0; end if;
  select amount_pkr::numeric / greatest(months, 1) into v_per_month from public.payments where id = p_payment;
  select (s.prices ->> c.plan)::numeric into v_price
    from public.chambers c, public.billing_settings s where c.id = v_ref and s.id = 1;
  select coalesce(sum(days), 0) into v_used from public.referral_credits
   where referrer = v_ref and created_at > now() - interval '1 year';
  return greatest(0, least(
    30,
    case when v_price is null or v_price <= 0 then 30 else floor(30 * coalesce(v_per_month, 0) / v_price)::int end,
    365 - v_used));
end $$;
revoke all on function public.referral_days(uuid, bigint) from public, anon, authenticated;

create or replace function public.credit_referral(p_chamber uuid, p_payment bigint)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_ref uuid; v_days int;
begin
  v_days := public.referral_days(p_chamber, p_payment);
  update public.chambers set referral_credited_at = now()
   where id = p_chamber and referred_by is not null and referral_credited_at is null
   returning referred_by into v_ref;
  if v_ref is null or v_days < 1 then return null; end if;
  update public.chambers
     set paid_until = greatest(coalesce(paid_until, now()), now()) + make_interval(days => v_days)
   where id = v_ref;
  if not found then return null; end if; -- the referrer's chamber was deleted
  insert into public.referral_credits (referrer, referred, payment_id, months, days) values (v_ref, p_chamber, p_payment, 0, v_days);
  return v_ref;
end $$;
revoke all on function public.credit_referral(uuid, bigint) from public, anon, authenticated;
