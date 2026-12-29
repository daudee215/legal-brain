-- Wakeel Pro: hardening, part 2 (December 2026). Run after hardening-2026-12.sql. Safe to run again until
-- stage1-2026-12.sql, which replaces send_my_digest, has been run.
--
-- 1. Table rights: signed-in people reach data only through the row rules, never by emptying or altering tables.
-- 2. Invites: the server picks the code and caps how long an invite lasts.
-- 3. Accepting an invite never changes the role of someone already in the chamber, and an invite from someone who
--    is no longer a senior there no longer works.
-- 4. A chamber always keeps a senior while it has other members.
-- 5. "Email me today's digest" at most 3 times a day.
-- 6. AI credits: a chamber's plan counts once it is paid, or in its first 30 days (the trial); otherwise the
--    standard allowance.

-- All or nothing, and never over a newer version: stop if later files have already replaced parts of this one.
begin;
do $$ begin
  if to_regprocedure('public.payment_ref_key(text)') is not null then
    raise exception 'Not run: later files have replaced parts of this one, and running it again would undo them. To change something, put the new version in a new file and run that.';
  end if;
end $$;

-- 1 ---------------------------------------------------------------------------------------------------------------
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke truncate, references, trigger on public.%I from anon, authenticated', t.tablename);
  end loop;
end $$;

-- 2 ---------------------------------------------------------------------------------------------------------------
create or replace function public.invite_defaults()
returns trigger language plpgsql set search_path = public, extensions as $$
begin
  new.code := encode(extensions.gen_random_bytes(12), 'hex');
  new.created_at := now();
  new.expires_at := least(coalesce(new.expires_at, now() + interval '14 days'), now() + interval '30 days');
  new.used_by := null;
  new.used_at := null;
  new.note := left(coalesce(new.note, ''), 200);
  return new;
end $$;
drop trigger if exists invites_defaults on public.invites;
create trigger invites_defaults before insert on public.invites for each row execute function public.invite_defaults();

-- 3 ---------------------------------------------------------------------------------------------------------------
create or replace function public.accept_invite(p_code text, p_my_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_inv public.invites; v_email text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if length(trim(coalesce(p_my_name, ''))) not between 1 and 80 then raise exception 'please give your name'; end if;
  select * into v_inv from public.invites where code = p_code for update;
  if not found then raise exception 'invite not found'; end if;
  if v_inv.used_at is not null then raise exception 'invite already used'; end if;
  if v_inv.expires_at < now() then raise exception 'invite expired'; end if;
  if not exists (select 1 from public.members where chamber_id = v_inv.chamber_id and user_id = v_inv.created_by and role = 'senior') then
    raise exception 'invite expired';
  end if;
  select email into v_email from auth.users where id = auth.uid();
  insert into public.members (chamber_id, user_id, role, name, email)
    values (v_inv.chamber_id, auth.uid(), v_inv.role, trim(p_my_name), coalesce(v_email, ''))
    on conflict (chamber_id, user_id) do nothing;
  update public.invites set used_by = auth.uid(), used_at = now() where code = p_code;
  return v_inv.chamber_id;
end $$;

-- 4 ---------------------------------------------------------------------------------------------------------------
create or replace function public.keep_a_senior()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.role <> 'senior' or (tg_op = 'UPDATE' and new.role = 'senior') then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  -- The whole chamber is being deleted, or this was its only member: nothing to keep.
  if not exists (select 1 from public.chambers where id = old.chamber_id)
     or not exists (select 1 from public.members where chamber_id = old.chamber_id and user_id <> old.user_id) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if not exists (select 1 from public.members where chamber_id = old.chamber_id and user_id <> old.user_id and role = 'senior') then
    raise exception 'Make another member senior first: a chamber needs a senior.' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists members_keep_senior on public.members;
create trigger members_keep_senior before delete or update of role on public.members
  for each row execute function public.keep_a_senior();

-- 5 ---------------------------------------------------------------------------------------------------------------
create table if not exists public.digest_requests (
  user_id uuid not null,
  at timestamptz not null default now()
);
alter table public.digest_requests enable row level security; -- no rules: only the server's own functions use it
revoke all on public.digest_requests from anon, authenticated;
create index if not exists digest_requests_user_at on public.digest_requests (user_id, at);

create or replace function public.send_my_digest(p_chamber uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_email text; v_name text; d record;
begin
  select email, name into v_email, v_name from public.members where chamber_id = p_chamber and user_id = auth.uid() and public.mfa_ok();
  if v_email is null then raise exception 'not a member of this chamber'; end if;
  if (select count(*) from public.digest_requests where user_id = auth.uid() and at > now() - interval '1 day') >= 3 then
    return 'limit';
  end if;
  delete from public.digest_requests where at < now() - interval '2 days';
  insert into public.digest_requests (user_id) values (auth.uid());
  select * into d from public.digest_for(p_chamber, v_name);
  if d.subject is null then return 'nothing'; end if;
  if not public.send_resend(v_email, d.subject, d.html) then return 'no-key'; end if;
  return 'sent';
end $$;

-- 6 ---------------------------------------------------------------------------------------------------------------
create or replace function public.ai_allowance_for(p_user uuid)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(max(public.ai_plan_allowance(c.plan)), public.ai_plan_allowance(null))
  from public.members m join public.chambers c on c.id = m.chamber_id
  where m.user_id = p_user
    and (c.paid_until > now() or c.created_at > now() - interval '30 days')
$$;

-- Quick self-check (each should return true):
--   select not has_table_privilege('authenticated', 'public.chamber_data', 'TRUNCATE');
--   select count(*) = 1 from pg_trigger where tgname = 'invites_defaults';
--   select count(*) = 1 from pg_trigger where tgname = 'members_keep_senior';

commit;
