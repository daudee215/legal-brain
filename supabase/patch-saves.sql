-- Wakeel Pro: patch saves. Run after role-guard.sql. Safe to re-run.
--
-- A save used to send the whole half of the chamber document (every case with all its hearings), which grows to
-- megabytes for a busy chamber. save_chamber_patch takes only what changed (see src/lib/cloud/patch.ts for the
-- format), rebuilds the new half from the copy at the expected version, and hands it to save_chamber_doc, so the
-- version check and the role rules are exactly those of a full save. The data is still stored the same way, so
-- backups, reminders and status links are unaffected. Apps that predate this keep saving whole halves.

-- Must do exactly what applyPatch in src/lib/cloud/patch.ts does.
create or replace function public.apply_half_patch(p_old jsonb, p_patch jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  v_out jsonb := coalesce(p_old, '{}'::jsonb);
  k text; p jsonb; v_old jsonb; v_put jsonb; v_del jsonb; v_arr jsonb; v_added jsonb;
  v_putmap jsonb; v_oldmap jsonb; v_missing boolean;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then raise exception 'bad patch'; end if;
  for k, p in select key, value from jsonb_each(p_patch) loop
    if jsonb_typeof(p) <> 'object' then raise exception 'bad patch for %', k; end if;
    if p ? 'all' then
      v_arr := p->'all';
      if jsonb_typeof(v_arr) <> 'array' then v_arr := '[]'::jsonb; end if;
      v_out := jsonb_set(v_out, array[k], v_arr, true);
      continue;
    end if;
    v_old := v_out->k;
    if v_old is null or jsonb_typeof(v_old) <> 'array' then v_old := '[]'::jsonb; end if;
    v_put := p->'put';
    if v_put is null or jsonb_typeof(v_put) <> 'array' then v_put := '[]'::jsonb; end if;
    v_del := p->'del';
    if v_del is null or jsonb_typeof(v_del) <> 'array' then v_del := '[]'::jsonb; end if;

    select coalesce(jsonb_object_agg(e->>'id', e), '{}'::jsonb) into v_putmap
      from jsonb_array_elements(v_put) e where jsonb_typeof(e) = 'object' and jsonb_typeof(e->'id') = 'string' and e->>'id' <> '';
    select coalesce(jsonb_object_agg(e->>'id', e), '{}'::jsonb) into v_oldmap
      from jsonb_array_elements(v_old) e where jsonb_typeof(e) = 'object' and jsonb_typeof(e->'id') = 'string' and e->>'id' <> '';

    if p ? 'ids' then
      if jsonb_typeof(p->'ids') <> 'array' then raise exception 'bad patch for %', k; end if;
      select coalesce(jsonb_agg(coalesce(v_putmap->i, v_oldmap->i) order by n), '[]'::jsonb),
             coalesce(bool_or(coalesce(v_putmap->i, v_oldmap->i) is null), false)
        into v_arr, v_missing
        from jsonb_array_elements_text(p->'ids') with ordinality t(i, n);
      if v_missing then raise exception 'bad patch for %: unknown item', k; end if;
    else
      select coalesce(jsonb_agg(case when x.id is not null and v_putmap ? x.id then v_putmap->x.id else x.e end order by x.n), '[]'::jsonb)
        into v_arr
        from (select e, n, case when jsonb_typeof(e) = 'object' and jsonb_typeof(e->'id') = 'string' and e->>'id' <> '' then e->>'id' end as id
                from jsonb_array_elements(v_old) with ordinality t(e, n)) x
        where not (v_del ? coalesce(x.id, ''));
      select coalesce(jsonb_agg(e order by n), '[]'::jsonb) into v_added
        from jsonb_array_elements(v_put) with ordinality t(e, n)
        where jsonb_typeof(e) = 'object' and jsonb_typeof(e->'id') = 'string' and e->>'id' <> '' and not (v_oldmap ? (e->>'id'));
      v_arr := v_arr || v_added;
    end if;
    v_out := jsonb_set(v_out, array[k], v_arr, true);
  end loop;
  return v_out;
end $$;

-- Same answers as save_chamber_doc: the new version, or -1 when someone else saved since p_expected.
create or replace function public.save_chamber_patch(p_chamber uuid, p_kind text, p_patch jsonb, p_expected bigint)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_role text; v_old jsonb; v_ver bigint;
begin
  v_role := public.member_role(p_chamber);
  if v_role is null then raise exception 'not a member of this chamber'; end if;
  if p_kind = 'data' then
    select data, version into v_old, v_ver from public.chamber_data where chamber_id = p_chamber for update;
  elsif p_kind = 'billing' then
    if v_role <> 'senior' then raise exception 'only a senior can change fees'; end if;
    select data, version into v_old, v_ver from public.chamber_billing where chamber_id = p_chamber for update;
  else
    raise exception 'unknown kind %', p_kind;
  end if;
  if not found or v_ver <> p_expected then return -1; end if;
  return public.save_chamber_doc(p_chamber, p_kind, public.apply_half_patch(v_old, p_patch), p_expected);
end $$;

revoke all on function public.save_chamber_patch(uuid, text, jsonb, bigint) from public, anon;
grant execute on function public.save_chamber_patch(uuid, text, jsonb, bigint) to authenticated;
revoke all on function public.apply_half_patch(jsonb, jsonb) from public, anon;
-- It reads no table, so the read-only checker account may call it (scripts/patch-parity.mjs compares it with the app).
do $$ begin
  grant execute on function public.apply_half_patch(jsonb, jsonb) to supabase_read_only_user;
exception when undefined_object then null; end $$;

-- Quick self-check (each line should return true):
--   select public.apply_half_patch('{"a":[{"id":"x","v":1},{"id":"y","v":2}]}', '{"a":{"put":[{"id":"y","v":3},{"id":"z","v":4}],"del":["x"]}}') = '{"a":[{"id":"y","v":3},{"id":"z","v":4}]}';
--   select public.apply_half_patch('{"a":[{"id":"x"},{"id":"y"}]}', '{"a":{"put":[{"id":"n"}],"del":[],"ids":["n","x","y"]}}') = '{"a":[{"id":"n"},{"id":"x"},{"id":"y"}]}';
--   select public.apply_half_patch('{"a":[1,2],"b":[]}', '{"a":{"all":[3]}}') = '{"a":[3],"b":[]}';
