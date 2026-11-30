-- Wakeel Pro: daily limit on opening locked judgment texts (supabase/functions/caselaw-key, scripts/lock-caselaw.mjs).
-- Run in the Supabase SQL editor AFTER admin.sql. Safe to run more than once.
--
-- Each signed-in person may open up to caselaw_daily_limit() different judgments a day (Pakistan time). A judgment
-- already opened on a device is kept there and does not count again. App admins get a higher limit.
-- Only counts are stored (person, day, number), never which judgments were read.

create or replace function public.caselaw_daily_limit(p_admin boolean)
returns int language sql immutable as $$
  select case when p_admin then 5000 else 300 end
$$;

create table if not exists public.caselaw_reads (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  n int not null default 0,
  primary key (user_id, day)
);
alter table public.caselaw_reads enable row level security;
revoke all on table public.caselaw_reads from public, anon, authenticated;
grant all on table public.caselaw_reads to service_role;
-- No policies: nobody but the Edge Function (service role) reads or writes it.

-- Count p_n more judgments for p_user today, if that stays within the limit. Returns { ok, used, limit }.
create or replace function public.caselaw_take(p_user uuid, p_n int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_day date := (now() at time zone 'Asia/Karachi')::date;
  v_limit int := public.caselaw_daily_limit(exists (select 1 from public.app_admins where user_id = p_user));
  v_used int;
begin
  if p_user is null or p_n < 1 or p_n > 25 then raise exception 'bad request'; end if;
  delete from public.caselaw_reads where day < v_day - 7;
  insert into public.caselaw_reads (user_id, day, n) values (p_user, v_day, 0) on conflict do nothing;
  select n into v_used from public.caselaw_reads where user_id = p_user and day = v_day for update;
  if v_used + p_n > v_limit then
    return jsonb_build_object('ok', false, 'used', v_used, 'limit', v_limit);
  end if;
  update public.caselaw_reads set n = n + p_n where user_id = p_user and day = v_day;
  return jsonb_build_object('ok', true, 'used', v_used + p_n, 'limit', v_limit);
end $$;
revoke all on function public.caselaw_take(uuid, int) from public, anon, authenticated;
grant execute on function public.caselaw_take(uuid, int) to service_role;
