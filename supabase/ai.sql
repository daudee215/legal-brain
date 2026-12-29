-- Wakeel Pro: AI assistant credits, usage counts and the shared answer cache.
-- Run once, on a new project, in the Supabase SQL editor AFTER schema.sql, plans.sql and admin.sql. Later files replace
-- parts of it: hardening-2026-12b.sql (ai_allowance_for) and stage1-2026-12.sql (ai_spend).
--
-- SETUP (operator, once):
--   1. Run this file in the SQL editor.
--   2. Deploy the Edge Function and set its secrets (steps at the top of supabase/functions/assistant/index.ts):
--        supabase functions deploy assistant --project-ref <project-ref>
--        supabase secrets set ANTHROPIC_API_KEY=<key> --project-ref <project-ref>
--      Optional: ASSISTANT_MODEL (default claude-haiku-5-5), ASSISTANT_EFFORT (default low).
--   Until both are done the app shows "AI is being set up" and charges nothing.
--
-- PRIVACY: every person's balance and usage is theirs alone. Seniors, firm owners and other members can never read
-- them (row-level security: own rows only). Chats are NOT stored here - only counts (tokens, credits) per question.
-- Chat text stays on the person's own device. The answer cache holds only answers to short questions grounded on the
-- public library (judgments and statute summaries), keyed by a hash; nobody but the Edge Function can read it.
--
-- CREDITS: 1 credit per question; 2 credits when the answer is very long (over 1,500 output tokens - see
-- LONG_ANSWER_TOKENS in supabase/functions/assistant/core.ts). A cached answer costs 0 credits. Monthly credits reset to
-- the plan allowance on the 1st of each month (Pakistan time); they do not carry over. Bonus credits granted by an
-- operator are spent after the monthly credits and do not expire.

-- All or nothing, and never over a newer version: stop if later files have already replaced parts of this one.
begin;
do $$ begin
  if to_regprocedure('public.mfa_ok()') is not null then
    raise exception 'Not run: later files have replaced parts of this one, and running it again would undo them. To change something, put the new version in a new file and run that.';
  end if;
end $$;

-- ── Allowances: THE one place to change them ────────────────────────────────
-- Credits per person per month, by the plan of the practice they belong to.
create or replace function public.ai_plan_allowance(p_plan text)
returns int language sql immutable as $$
  select case p_plan
    when 'solo' then 30      -- Solo practice
    when 'chamber' then 50   -- Chamber, per person
    when 'firm' then 80      -- Firm, per person
    else 30                  -- signed in but not in any practice yet
  end
$$;

-- The start of the current month in Pakistan time (credits reset then).
create or replace function public.ai_month_start()
returns timestamptz language sql stable as $$
  select date_trunc('month', now() at time zone 'Asia/Karachi') at time zone 'Asia/Karachi'
$$;

-- A person's allowance: the best plan among the practices they belong to.
create or replace function public.ai_allowance_for(p_user uuid)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(max(public.ai_plan_allowance(c.plan)), public.ai_plan_allowance(null))
  from public.members m join public.chambers c on c.id = m.chamber_id
  where m.user_id = p_user
$$;
revoke all on function public.ai_allowance_for(uuid) from public, anon, authenticated;

-- ── Tables ───────────────────────────────────────────────────────────────────
create table if not exists public.ai_credits (
  user_id uuid primary key references auth.users (id) on delete cascade,
  monthly_allowance int not null default 0,
  balance int not null default 0 check (balance >= 0),
  period_start timestamptz not null default '1970-01-01',
  bonus int not null default 0 check (bonus >= 0)
);

create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now(),
  tokens_in int not null default 0,
  tokens_out int not null default 0,
  credits int not null default 0,
  cached boolean not null default false
);
alter table public.ai_usage add column if not exists cached boolean not null default false;
create index if not exists ai_usage_at on public.ai_usage (at);
create index if not exists ai_usage_user_at on public.ai_usage (user_id, at);

-- Shared answers for public-library questions. key = sha256 of the normalised question, language, model and passage ids.
create table if not exists public.ai_answer_cache (
  key text primary key,
  answer text not null,
  lang text not null,
  model text not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_answer_cache_created on public.ai_answer_cache (created_at);

-- ── Row-level security: own rows, read only. No client writes at all. ──────
alter table public.ai_credits enable row level security;
alter table public.ai_usage enable row level security;
alter table public.ai_answer_cache enable row level security;

revoke all on table public.ai_credits from public, anon, authenticated;
revoke all on table public.ai_usage from public, anon, authenticated;
revoke all on table public.ai_answer_cache from public, anon, authenticated;
grant select on table public.ai_credits to authenticated;
grant select on table public.ai_usage to authenticated;
grant all on table public.ai_credits, public.ai_usage, public.ai_answer_cache to service_role;

drop policy if exists ai_credits_own on public.ai_credits;
create policy ai_credits_own on public.ai_credits for select to authenticated using (user_id = auth.uid());
drop policy if exists ai_usage_own on public.ai_usage;
create policy ai_usage_own on public.ai_usage for select to authenticated using (user_id = auth.uid());
-- ai_answer_cache: no policies, no grants to clients. Only the Edge Function (service role) reads or writes it.

-- ── Credits (called by the Edge Function with the service role only) ───────
create or replace function public.ai_credits_json(r public.ai_credits)
returns jsonb language sql stable as $$
  select jsonb_build_object(
    'balance', r.balance,
    'bonus', r.bonus,
    'allowance', r.monthly_allowance,
    'resets_at', (date_trunc('month', r.period_start at time zone 'Asia/Karachi') + interval '1 month') at time zone 'Asia/Karachi'
  )
$$;

-- Atomically: start a new month if due (balance := allowance), then take p_cost credits (monthly first, then bonus).
-- p_cost = 0 just reports the balance. Returns { ok, balance, bonus, allowance, resets_at }.
create or replace function public.ai_spend(p_user uuid, p_cost int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.ai_credits; v_allow int; v_from_balance int;
begin
  if p_user is null or p_cost < 0 then raise exception 'bad request'; end if;
  insert into public.ai_credits (user_id) values (p_user) on conflict (user_id) do nothing;
  select * into r from public.ai_credits where user_id = p_user for update;
  if r.period_start < public.ai_month_start() then
    v_allow := public.ai_allowance_for(p_user);
    update public.ai_credits set monthly_allowance = v_allow, balance = v_allow, period_start = public.ai_month_start()
      where user_id = p_user returning * into r;
  end if;
  if r.balance + r.bonus < p_cost then
    return public.ai_credits_json(r) || jsonb_build_object('ok', false);
  end if;
  v_from_balance := least(r.balance, p_cost);
  update public.ai_credits set balance = balance - v_from_balance, bonus = bonus - (p_cost - v_from_balance)
    where user_id = p_user returning * into r;
  return public.ai_credits_json(r) || jsonb_build_object('ok', true);
end $$;
revoke all on function public.ai_spend(uuid, int) from public, anon, authenticated;
grant execute on function public.ai_spend(uuid, int) to service_role;

-- After the answer: charge p_final credits in total for a question that reserved p_reserved
-- (refund when the call failed, an extra credit for a very long answer, never below zero), and count it.
create or replace function public.ai_settle(p_user uuid, p_reserved int, p_final int, p_tokens_in int, p_tokens_out int, p_cached boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.ai_credits; v_diff int; v_take int; v_from_balance int; v_charged int;
begin
  select * into r from public.ai_credits where user_id = p_user for update;
  if not found then raise exception 'no credits row'; end if;
  v_diff := p_final - p_reserved;
  v_charged := p_final;
  if v_diff < 0 then
    -- give back to the monthly balance up to the allowance, the rest to bonus
    v_take := least(-v_diff, greatest(r.monthly_allowance - r.balance, 0));
    update public.ai_credits set balance = balance + v_take, bonus = bonus + (-v_diff - v_take) where user_id = p_user returning * into r;
  elsif v_diff > 0 then
    v_take := least(v_diff, r.balance + r.bonus);
    v_charged := p_reserved + v_take;
    v_from_balance := least(r.balance, v_take);
    update public.ai_credits set balance = balance - v_from_balance, bonus = bonus - (v_take - v_from_balance) where user_id = p_user returning * into r;
  end if;
  if p_final > 0 or p_cached then
    insert into public.ai_usage (user_id, tokens_in, tokens_out, credits, cached)
      values (p_user, greatest(p_tokens_in, 0), greatest(p_tokens_out, 0), greatest(v_charged, 0), coalesce(p_cached, false));
  end if;
  return public.ai_credits_json(r) || jsonb_build_object('ok', true);
end $$;
revoke all on function public.ai_settle(uuid, int, int, int, int, boolean) from public, anon, authenticated;
grant execute on function public.ai_settle(uuid, int, int, int, int, boolean) to service_role;

-- ── Answer cache (service role only). Entries older than 30 days are ignored and cleared. ──
create or replace function public.ai_cache_get(p_key text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('answer', answer, 'lang', lang, 'model', model)
  from public.ai_answer_cache where key = p_key and created_at > now() - interval '30 days'
$$;
revoke all on function public.ai_cache_get(text) from public, anon, authenticated;
grant execute on function public.ai_cache_get(text) to service_role;

create or replace function public.ai_cache_put(p_key text, p_answer text, p_lang text, p_model text)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.ai_answer_cache where created_at < now() - interval '30 days';
  insert into public.ai_answer_cache (key, answer, lang, model) values (p_key, p_answer, p_lang, p_model)
    on conflict (key) do update set answer = excluded.answer, lang = excluded.lang, model = excluded.model, created_at = now();
end $$;
revoke all on function public.ai_cache_put(text, text, text, text) from public, anon, authenticated;
grant execute on function public.ai_cache_put(text, text, text, text) to service_role;

-- ── Operator panel (guarded by public.is_app_admin() via require_admin) ────
-- Usage this month across everyone: counts only, never questions or answers.
create or replace function public.ai_admin_usage()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  perform public.require_admin();
  select jsonb_build_object(
    'month_start', public.ai_month_start(),
    'questions', count(*),
    'cached', count(*) filter (where cached),
    'credits', coalesce(sum(credits), 0),
    'tokens_in', coalesce(sum(tokens_in), 0),
    'tokens_out', coalesce(sum(tokens_out), 0),
    'people', count(distinct user_id)
  ) into v
  from public.ai_usage where at >= public.ai_month_start();
  return v;
end $$;
revoke all on function public.ai_admin_usage() from public, anon;
grant execute on function public.ai_admin_usage() to authenticated;

-- Give a person extra (bonus) credits by their sign-in email. They do not expire at the monthly reset.
create or replace function public.ai_admin_grant(p_email text, p_credits int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_bonus int;
begin
  perform public.require_admin();
  if p_credits is null or p_credits < 1 or p_credits > 10000 then raise exception 'credits must be between 1 and 10000'; end if;
  select id into v_user from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if v_user is null then raise exception 'no user with that email'; end if;
  insert into public.ai_credits (user_id, bonus) values (v_user, p_credits)
    on conflict (user_id) do update set bonus = public.ai_credits.bonus + excluded.bonus
    returning bonus into v_bonus;
  return jsonb_build_object('email', lower(trim(p_email)), 'bonus', v_bonus);
end $$;
revoke all on function public.ai_admin_grant(text, int) from public, anon;
grant execute on function public.ai_admin_grant(text, int) to authenticated;

commit;
