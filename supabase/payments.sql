-- Wakeel Pro: paying for a plan by hand (bank transfer, Easypaisa, JazzCash), approved by the operator.
-- Works before any merchant account: the lawyer pays to the account shown, types the transaction ID,
-- and the operator approves it on /app/admin/, which sets the plan and extends paid_until.
-- Prices and the accounts to pay into are set by the operator on the admin page, not in code.
-- Needs admin.sql (require_admin, is_app_admin), plans.sql and referrals.sql (credit_referral). Safe to run again until
-- stage1-2026-12.sql, which replaces parts of it and works without referrals.sql, has been run.

-- All or nothing, and never over a newer version: stop if later files have already replaced parts of this one.
begin;
do $$ begin
  if to_regprocedure('public.payment_ref_key(text)') is not null then
    raise exception 'Not run: later files have replaced parts of this one, and running it again would undo them. To change something, put the new version in a new file and run that.';
  end if;
end $$;

alter table public.chambers add column if not exists paid_until timestamptz;

-- ── Settings the operator edits: prices and where to pay ─────────────────────
create table if not exists public.billing_settings (
  id int primary key default 1 check (id = 1),
  -- { "solo": 1500, "chamber": 4000, "firm": 12000 } PKR per month; a plan with no price can't be bought yet
  prices jsonb not null default '{}'::jsonb,
  -- free text shown to lawyers: account title, IBAN, Easypaisa / JazzCash numbers
  pay_to text not null default '',
  -- months a lawyer may pay for at once, with the discount in percent: { "1": 0, "6": 5, "12": 15 }
  terms jsonb not null default '{"1": 0, "6": 0, "12": 0}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.billing_settings (id) values (1) on conflict (id) do nothing;
alter table public.billing_settings enable row level security;
revoke all on table public.billing_settings from public, anon, authenticated;

create or replace function public.billing_info()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('prices', prices, 'payTo', pay_to, 'terms', terms) from public.billing_settings where id = 1
$$;
revoke all on function public.billing_info() from public, anon;
grant execute on function public.billing_info() to authenticated;

create or replace function public.admin_set_billing(p_prices jsonb, p_pay_to text, p_terms jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare k text; v jsonb;
begin
  perform public.require_admin();
  if jsonb_typeof(p_prices) <> 'object' or jsonb_typeof(p_terms) <> 'object' then raise exception 'prices and terms must be objects'; end if;
  for k, v in select * from jsonb_each(p_prices) loop
    if k not in ('solo', 'chamber', 'firm') or jsonb_typeof(v) <> 'number' or (v::text)::numeric <= 0 then
      raise exception 'bad price for %', k;
    end if;
  end loop;
  for k, v in select * from jsonb_each(p_terms) loop
    if k !~ '^(1|3|6|12)$' or jsonb_typeof(v) <> 'number' or (v::text)::numeric < 0 or (v::text)::numeric > 50 then
      raise exception 'bad term %', k;
    end if;
  end loop;
  update public.billing_settings
     set prices = p_prices, pay_to = left(coalesce(p_pay_to, ''), 2000), terms = p_terms, updated_at = now(), updated_by = auth.uid()
   where id = 1;
end $$;
revoke all on function public.admin_set_billing(jsonb, text, jsonb) from public, anon;
grant execute on function public.admin_set_billing(jsonb, text, jsonb) to authenticated;

-- ── Payment requests ─────────────────────────────────────────────────────────
create table if not exists public.payments (
  id bigint generated always as identity primary key,
  chamber_id uuid not null references public.chambers(id) on delete cascade,
  user_id uuid not null,
  plan text not null check (plan in ('solo', 'chamber', 'firm')),
  months int not null check (months in (1, 3, 6, 12)),
  amount_pkr int not null check (amount_pkr > 0),
  method text not null check (method in ('bank', 'easypaisa', 'jazzcash', 'other')),
  reference text not null check (length(reference) between 4 and 60),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text not null default '',
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid
);
create index if not exists payments_chamber on public.payments (chamber_id, created_at desc);
create index if not exists payments_pending on public.payments (status) where status = 'pending';
-- One transaction ID can only be claimed once.
create unique index if not exists payments_reference on public.payments (method, lower(reference)) where status <> 'rejected';
alter table public.payments enable row level security;
revoke all on table public.payments from public, anon, authenticated;
grant select on table public.payments to service_role;

/** Price in whole rupees for a plan over some months, after the term discount. Null when not for sale. */
create or replace function public.plan_price(p_plan text, p_months int)
returns int language sql stable security definer set search_path = public as $$
  select case when (s.prices ? p_plan) and (s.terms ? p_months::text) then
    round((s.prices ->> p_plan)::numeric * p_months * (100 - (s.terms ->> p_months::text)::numeric) / 100)::int
  end
  from public.billing_settings s where s.id = 1
$$;

/** A senior says "I paid": the amount is worked out here, never taken from the browser. */
create or replace function public.submit_payment(p_chamber uuid, p_plan text, p_months int, p_method text, p_reference text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_amount int; v_id bigint; v_ref text := trim(coalesce(p_reference, ''));
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if public.member_role(p_chamber) is distinct from 'senior' then raise exception 'only a senior can pay for the chamber' using errcode = '42501'; end if;
  if p_method not in ('bank', 'easypaisa', 'jazzcash', 'other') then raise exception 'unknown payment method'; end if;
  if length(v_ref) < 4 then raise exception 'type the transaction ID from your receipt'; end if;
  v_amount := public.plan_price(p_plan, p_months);
  if v_amount is null then raise exception 'this plan is not on sale for % months yet', p_months; end if;
  if (select count(*) from public.payments where chamber_id = p_chamber and status = 'pending') >= 3 then
    raise exception 'you already have payments waiting to be checked';
  end if;
  begin
    insert into public.payments (chamber_id, user_id, plan, months, amount_pkr, method, reference)
    values (p_chamber, auth.uid(), p_plan, p_months, v_amount, p_method, left(v_ref, 60))
    returning id into v_id;
  exception when unique_violation then
    raise exception 'this transaction ID has already been used';
  end;
  return v_id;
end $$;
revoke all on function public.submit_payment(uuid, text, int, text, text) from public, anon;
grant execute on function public.submit_payment(uuid, text, int, text, text) to authenticated;

/** The chamber's paid-until date and its own payments, newest first, for any member to see. */
create or replace function public.my_payments(p_chamber uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.is_member(p_chamber) then jsonb_build_object(
    'paidUntil', (select paid_until from public.chambers where id = p_chamber),
    'payments', coalesce((select jsonb_agg(jsonb_build_object(
      'id', id, 'plan', plan, 'months', months, 'amount', amount_pkr, 'method', method, 'reference', reference,
      'status', status, 'note', note, 'createdAt', created_at, 'decidedAt', decided_at) order by created_at desc)
      from (select * from public.payments where chamber_id = p_chamber order by created_at desc limit 50) p), '[]'::jsonb))
  end
$$;
revoke all on function public.my_payments(uuid) from public, anon;
grant execute on function public.my_payments(uuid) to authenticated;

-- ── Operator ─────────────────────────────────────────────────────────────────
create or replace function public.admin_payments(p_status text default 'pending')
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'chamberId', p.chamber_id, 'chamber', c.name, 'currentPlan', c.plan, 'paidUntil', c.paid_until,
      'payer', coalesce(m.name, ''), 'email', coalesce(m.email, ''),
      'plan', p.plan, 'months', p.months, 'amount', p.amount_pkr, 'method', p.method, 'reference', p.reference,
      'status', p.status, 'note', p.note, 'createdAt', p.created_at, 'decidedAt', p.decided_at,
      -- approving this one gives that chamber free days (referrals.sql); both seniors' emails so the operator can
      -- spot one person on both sides
      'referrer', (select r.name from public.chambers r where r.id = c.referred_by and c.referral_credited_at is null),
      'referrerEmails', (select string_agg(m2.email, ', ') from public.members m2
                          where m2.chamber_id = c.referred_by and m2.role = 'senior' and c.referral_credited_at is null),
      'referralDays', case when p.status = 'pending' then public.referral_days(c.id, p.id) end) order by p.created_at desc)
    from (select * from public.payments where p_status = 'all' or status = p_status order by created_at desc limit 200) p
    join public.chambers c on c.id = p.chamber_id
    left join public.members m on m.chamber_id = p.chamber_id and m.user_id = p.user_id
  ), '[]'::jsonb);
end $$;
revoke all on function public.admin_payments(text) from public, anon;
grant execute on function public.admin_payments(text) to authenticated;

/** Approve: the chamber gets the plan, and paid_until moves forward by the months paid
 *  (from today, or from the current end date if it is still in the future). Reject keeps a note for the lawyer.
 *  A referred chamber's first approved payment also gives its referrer a free month (referrals.sql). */
create or replace function public.admin_decide_payment(p_id bigint, p_approve boolean, p_note text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.payments; v_until timestamptz; v_referrer uuid;
begin
  perform public.require_admin();
  select * into p from public.payments where id = p_id for update;
  if not found then raise exception 'payment not found'; end if;
  if p.status <> 'pending' then raise exception 'this payment was already %', p.status; end if;
  update public.payments
     set status = case when p_approve then 'approved' else 'rejected' end,
         note = left(coalesce(p_note, ''), 500), decided_at = now(), decided_by = auth.uid()
   where id = p_id;
  if p_approve then
    update public.chambers
       set plan = p.plan,
           paid_until = greatest(coalesce(paid_until, now()), now()) + make_interval(months => p.months)
     where id = p.chamber_id
     returning paid_until into v_until;
    v_referrer := public.credit_referral(p.chamber_id, p_id);
  end if;
  return jsonb_build_object('id', p_id, 'paidUntil', v_until, 'referrerCredited', v_referrer);
end $$;
revoke all on function public.admin_decide_payment(bigint, boolean, text) from public, anon;
grant execute on function public.admin_decide_payment(bigint, boolean, text) to authenticated;

commit;
