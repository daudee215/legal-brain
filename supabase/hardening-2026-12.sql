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
