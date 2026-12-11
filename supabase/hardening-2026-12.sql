-- Wakeel Pro: hardening, December 2026. Run after role-guard.sql, safety.sql and patch-saves.sql. Safe to re-run.
--
-- 1. Every part of the shared chamber data must be a list: a non-senior's save that sends any part in another
--    shape is refused, and parts are compared exactly as sent.
-- 2. Rights are read from settings only when settings is a list, so a stored odd shape grants nothing.
-- Mirrors src/lib/roleGuard.ts. Keep both in step.

create or replace function public.role_allows(p_role text, p_action text, p_old jsonb, p_user uuid)
returns boolean language plpgsql immutable as $$
declare v_custom jsonb; v_settings jsonb;
begin
  if p_role = 'senior' then return true; end if;
  if p_action in ('chamber.manage', 'studio') then return false; end if;
  v_settings := p_old -> 'settings';
  if v_settings is not null and jsonb_typeof(v_settings) = 'array' and jsonb_typeof(v_settings -> 0) = 'object' then
    if p_user is not null then
      v_custom := v_settings #> array['0', 'memberAccess', p_user::text];
      if v_custom is not null and jsonb_typeof(v_custom) = 'array' then
        return v_custom ? p_action;
      end if;
    end if;
    v_custom := v_settings #> array['0', 'access', p_role];
    if v_custom is not null and jsonb_typeof(v_custom) = 'array' then
      return v_custom ? p_action;
    end if;
  end if;
  if p_role = 'junior' then return p_action <> 'billing'; end if;
  if p_role = 'clerk' then return p_action in ('documents.upload', 'diary.write'); end if;
  return false;
end $$;

create or replace function public.data_change_problem(p_role text, p_old jsonb, p_new jsonb, p_user uuid)
returns text language plpgsql immutable as $$
declare
  k text; need text; o jsonb; n jsonb;
begin
  if p_role = 'senior' then return null; end if;
  if jsonb_typeof(p_new) <> 'object' then return 'data'; end if;
  p_old := case when jsonb_typeof(p_old) = 'object' then p_old else '{}'::jsonb end;
  for k in
    select key from (select jsonb_object_keys(p_old) as key union select jsonb_object_keys(p_new)) s order by key
  loop
    -- A missing part counts as an empty list; anything else must be a list to be sent at all.
    n := coalesce(p_new -> k, '[]'::jsonb);
    if jsonb_typeof(n) <> 'array' then return k; end if;
    o := coalesce(p_old -> k, '[]'::jsonb);
    if o = n then continue; end if;
    need := case k
      when 'cases' then 'cases.edit'
      when 'clients' then 'cases.edit'
      when 'causeList' then 'cases.edit'
      when 'deadlines' then 'cases.edit'
      when 'diary' then 'diary.write'
      when 'notifications' then 'diary.write'
      when 'docs' then 'documents.upload'
      when 'books' then 'library'
      when 'precedents' then 'precedents'
      when 'tasks' then 'ANY'
      when 'settings' then 'SENIOR'
      when 'userTemplates' then 'drafting'
      else null
    end;
    if need is null or need = 'SENIOR' then return k; end if;
    if need = 'ANY' then continue; end if;
    if public.role_allows(p_role, need, p_old, p_user) then continue; end if;
    if k = 'cases' and public.role_allows(p_role, 'diary.write', p_old, p_user)
       and public.cases_outcome_only(public.json_list(o), n) then continue; end if;
    return k;
  end loop;
  return null;
end $$;

-- Quick self-check (each line should return true):
--   select public.data_change_problem('clerk', '{}', '{"settings":{"0":{"memberAccess":{}}}}', null) = 'settings';
--   select public.data_change_problem('clerk', '{}', '{"cases":{"a":1}}', null) = 'cases';
--   select public.data_change_problem('clerk', '{}', '{"tasks":"x"}', null) = 'tasks';
--   select public.data_change_problem('clerk', '{}', '{"cases":[]}', null) is null;
--   select public.data_change_problem('clerk', '{}', '{"diary":[{"id":"d"}]}', null) is null;
--   select public.data_change_problem('senior', '{}', '{"settings":{"0":{}}}', null) is null;
--   select not public.role_allows('clerk', 'cases.edit', '{"settings":{"0":{"access":{"clerk":["cases.edit"]}}}}', null);

-- 3. Two-step sign-in, checked by the server too. Someone who has switched it on must have entered their code in
--    this session (aal2) before any chamber data is readable or writable; people who never switched it on are
--    unaffected. The app already asks for the code before opening a chamber (src/components/shell/CloudProvider.tsx).
create or replace function public.mfa_ok()
returns boolean language sql stable security definer set search_path = public, auth as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
$$;
revoke all on function public.mfa_ok() from public, anon;
grant execute on function public.mfa_ok() to authenticated;

-- Every server action on a chamber asks one of these two first.
create or replace function public.member_role(p_chamber uuid)
returns text language sql stable security definer set search_path = public as $$
  select role from public.members where chamber_id = p_chamber and user_id = auth.uid() and public.mfa_ok()
$$;
create or replace function public.is_member(p_chamber uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where chamber_id = p_chamber and user_id = auth.uid()) and public.mfa_ok()
$$;

-- And a restrictive rule on every table with row security, so no direct read or write skips the code either.
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' and rowsecurity loop
    execute format('drop policy if exists two_step_sign_in on public.%I', t.tablename);
    execute format('create policy two_step_sign_in on public.%I as restrictive for all to authenticated '
                   'using ((select public.mfa_ok())) with check ((select public.mfa_ok()))', t.tablename);
  end loop;
end $$;

-- Self-check (signed-in session without two-step sign-in switched on): select public.mfa_ok();  -- true

-- 4. Limits against abuse. Today the largest chamber record is about 17 KB, so these are far above real use.
--    One half of a chamber's data (cases, clients...) may be at most 40 MB as text; one account may create at most
--    5 chambers in a day and 20 in all. The app shows the server's message if a limit is reached.
create or replace function public.check_doc_size()
returns trigger language plpgsql as $$
begin
  if octet_length(new.data::text) > 40 * 1024 * 1024 then
    raise exception 'This chamber''s data has reached the 40 MB limit. Please contact support.' using errcode = '54000';
  end if;
  return new;
end $$;
drop trigger if exists chamber_data_size on public.chamber_data;
create trigger chamber_data_size before insert or update of data on public.chamber_data
  for each row execute function public.check_doc_size();
drop trigger if exists chamber_billing_size on public.chamber_billing;
create trigger chamber_billing_size before insert or update of data on public.chamber_billing
  for each row execute function public.check_doc_size();

create or replace function public.check_chamber_count()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.chambers where created_by = new.created_by and created_at > now() - interval '1 day') >= 5
     or (select count(*) from public.chambers where created_by = new.created_by) >= 20 then
    raise exception 'Too many chambers created from this account. Please contact support.' using errcode = '54000';
  end if;
  return new;
end $$;
drop trigger if exists chambers_count on public.chambers;
create trigger chambers_count before insert on public.chambers
  for each row execute function public.check_chamber_count();
