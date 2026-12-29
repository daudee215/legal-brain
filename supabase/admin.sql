-- Wakeel Pro: operator admin panel, error reports, and "delete my account".
-- Run in the Supabase SQL editor after schema.sql, plans.sql and storage.sql. Safe to run again until
-- stage1-2026-12.sql, which replaces is_app_admin, admin_overview and the account deletion functions, has been run.
--
-- After running it, make yourself the operator (once), with YOUR sign-in email:
--   insert into public.app_admins (user_id) select id from auth.users where email = 'you@example.com';
-- The email never goes into the repo: the admin list lives only in the database.

-- All or nothing, and never over a newer version: stop if later files have already replaced parts of this one.
begin;
do $$ begin
  if to_regprocedure('public.payment_ref_key(text)') is not null then
    raise exception 'Not run: later files have replaced parts of this one, and running it again would undo them. To change something, put the new version in a new file and run that.';
  end if;
end $$;

-- ── Operators ────────────────────────────────────────────────────────────────
create table if not exists public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.app_admins enable row level security;
-- No policies and no grants: only the functions below (security definer) can read it.
revoke all on table public.app_admins from public, anon, authenticated;

create or replace function public.is_app_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from public.app_admins where user_id = auth.uid())
$$;
revoke all on function public.is_app_admin() from public, anon;
grant execute on function public.is_app_admin() to authenticated;

create or replace function public.require_admin()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_app_admin() then raise exception 'forbidden: operators only' using errcode = '42501'; end if;
end $$;
revoke all on function public.require_admin() from public, anon, authenticated;

create or replace function public.jlen(p jsonb)
returns int language sql immutable as $$
  select case when jsonb_typeof(p) = 'array' then jsonb_array_length(p) else 0 end
$$;

-- Everything the operator needs to run the business, and nothing from inside the cases:
-- per chamber only counts and sizes, never case titles, client names or documents.
create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = public, storage as $$
declare v jsonb;
begin
  perform public.require_admin();
  select jsonb_build_object(
    'generatedAt', now(),
    'users', (select count(*) from auth.users),
    'usersNew7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'usersActive7d', (select count(*) from auth.users where last_sign_in_at > now() - interval '7 days'),
    'chamberPlans', coalesce((select jsonb_object_agg(plan, n) from (select plan, count(*) n from public.chambers group by plan) p), '{}'::jsonb),
    'signupsByWeek', coalesce((
      select jsonb_agg(jsonb_build_object('week', w, 'n', n) order by w)
      from (select to_char(date_trunc('week', created_at), 'YYYY-MM-DD') w, count(*) n
            from auth.users where created_at > now() - interval '12 weeks' group by 1) s), '[]'::jsonb),
    'chambers', coalesce((
      select jsonb_agg(row_to_json(c)::jsonb order by c."lastSaved" desc nulls last)
      from (
        select ch.id, ch.name, ch.plan, ch.created_at as "createdAt",
          public.plan_seats(ch.plan) as seats,
          (select count(*) from public.members m where m.chamber_id = ch.id) as members,
          (select coalesce(jsonb_agg(jsonb_build_object('name', m.name, 'email', m.email)), '[]'::jsonb)
             from public.members m where m.chamber_id = ch.id and m.role = 'senior') as seniors,
          public.jlen(d.data -> 'cases') as cases,
          public.jlen(d.data -> 'clients') as clients,
          public.jlen(d.data -> 'hearings') as hearings,
          pg_column_size(d.data) + coalesce(pg_column_size(b.data), 0) as "dataBytes",
          d.updated_at as "lastSaved",
          (select count(*) from storage.objects o where o.bucket_id = 'chamber-files' and o.name like ch.id::text || '/%') as files,
          (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o
             where o.bucket_id = 'chamber-files' and o.name like ch.id::text || '/%') as "fileBytes",
          (select max(u.last_sign_in_at) from public.members m join auth.users u on u.id = m.user_id where m.chamber_id = ch.id) as "lastSignIn"
        from public.chambers ch
        left join public.chamber_data d on d.chamber_id = ch.id
        left join public.chamber_billing b on b.chamber_id = ch.id
      ) c), '[]'::jsonb),
    'errors24h', (select count(*) from public.app_errors where at > now() - interval '24 hours')
  ) into v;
  return v;
end $$;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.admin_overview() to authenticated;

-- Move a chamber to another plan by hand (until payments exist). The seat trigger in plans.sql still applies.
create or replace function public.admin_set_plan(p_chamber uuid, p_plan text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if p_plan not in ('solo', 'chamber', 'firm') then raise exception 'unknown plan %', p_plan; end if;
  update public.chambers set plan = p_plan where id = p_chamber;
  if not found then raise exception 'chamber not found'; end if;
end $$;
revoke all on function public.admin_set_plan(uuid, text) from public, anon;
grant execute on function public.admin_set_plan(uuid, text) to authenticated;

-- ── Error reports ────────────────────────────────────────────────────────────
-- What broke, where and on what browser. The app never sends case, client or document contents.
create table if not exists public.app_errors (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid,
  page text not null default '',
  message text not null default '',
  stack text not null default '',
  agent text not null default '',
  release text not null default ''
);
create index if not exists app_errors_at on public.app_errors (at desc);
alter table public.app_errors enable row level security;
revoke all on table public.app_errors from public, anon, authenticated;

create or replace function public.report_error(p_page text, p_message text, p_stack text, p_agent text, p_release text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare v_recent int;
begin
  -- Cap the flood: 20 an hour per signed-in person, 300 an hour from everyone signed out together.
  if auth.uid() is not null then
    select count(*) into v_recent from public.app_errors where user_id = auth.uid() and at > now() - interval '1 hour';
    if v_recent >= 20 then return; end if;
  else
    select count(*) into v_recent from public.app_errors where user_id is null and at > now() - interval '1 hour';
    if v_recent >= 300 then return; end if;
  end if;
  insert into public.app_errors (user_id, page, message, stack, agent, release)
    values (auth.uid(), left(coalesce(p_page, ''), 300), left(coalesce(p_message, ''), 500),
            left(coalesce(p_stack, ''), 3000), left(coalesce(p_agent, ''), 300), left(coalesce(p_release, ''), 60));
  -- Keep 60 days; tidy now and then rather than on every report.
  if random() < 0.02 then delete from public.app_errors where at < now() - interval '60 days'; end if;
end $$;
revoke all on function public.report_error(text, text, text, text, text) from public;
grant execute on function public.report_error(text, text, text, text, text) to anon, authenticated;

create or replace function public.admin_errors(p_limit int default 100)
returns table (id bigint, at timestamptz, page text, message text, stack text, agent text, release text, signed_in boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_admin();
  return query select e.id, e.at, e.page, e.message, e.stack, e.agent, e.release, e.user_id is not null
    from public.app_errors e order by e.at desc limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;
revoke all on function public.admin_errors(int) from public, anon;
grant execute on function public.admin_errors(int) to authenticated;

-- ── Delete my account ────────────────────────────────────────────────────────
-- Columns that point at a person must not stop that person being deleted.
alter table public.chambers alter column created_by drop not null;
alter table public.invites alter column created_by drop not null;
do $$ begin
  alter table public.chambers drop constraint if exists chambers_created_by_fkey;
  alter table public.chambers add constraint chambers_created_by_fkey foreign key (created_by) references auth.users (id) on delete set null;
  alter table public.invites drop constraint if exists invites_created_by_fkey;
  alter table public.invites add constraint invites_created_by_fkey foreign key (created_by) references auth.users (id) on delete set null;
  alter table public.invites drop constraint if exists invites_used_by_fkey;
  alter table public.invites add constraint invites_used_by_fkey foreign key (used_by) references auth.users (id) on delete set null;
  alter table public.chamber_data drop constraint if exists chamber_data_updated_by_fkey;
  alter table public.chamber_data add constraint chamber_data_updated_by_fkey foreign key (updated_by) references auth.users (id) on delete set null;
  alter table public.chamber_billing drop constraint if exists chamber_billing_updated_by_fkey;
  alter table public.chamber_billing add constraint chamber_billing_updated_by_fkey foreign key (updated_by) references auth.users (id) on delete set null;
end $$;

-- What deleting would do, so the app can explain it before the person confirms.
-- One row per chamber: 'delete' (you are the only member: the chamber and its files go),
-- 'leave' (others stay and keep the chamber), or 'blocked' (you are the only senior of a chamber with others in it).
create or replace function public.account_deletion_plan()
returns table (chamber_id uuid, chamber_name text, action text, others int)
language sql stable security definer set search_path = public as $$
  select m.chamber_id, c.name,
    case
      when o.others = 0 then 'delete'
      when m.role = 'senior' and o.seniors = 0 then 'blocked'
      else 'leave'
    end,
    o.others::int
  from public.members m
  join public.chambers c on c.id = m.chamber_id
  cross join lateral (
    select count(*) filter (where x.user_id <> auth.uid()) as others,
           count(*) filter (where x.user_id <> auth.uid() and x.role = 'senior') as seniors
    from public.members x where x.chamber_id = m.chamber_id
  ) o
  where m.user_id = auth.uid()
$$;
revoke all on function public.account_deletion_plan() from public, anon;
grant execute on function public.account_deletion_plan() to authenticated;

-- Delete the caller's account. The app removes the files of chambers that will be deleted first
-- (Storage files can only be removed through the Storage API), then calls this with 'DELETE'.
create or replace function public.delete_my_account(p_confirm text)
returns void language plpgsql volatile security definer set search_path = public, storage as $$
declare r record; v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if p_confirm is distinct from 'DELETE' then raise exception 'confirmation missing'; end if;
  if exists (select 1 from public.account_deletion_plan() where action = 'blocked') then
    raise exception 'make another member senior first';
  end if;
  for r in select * from public.account_deletion_plan() loop
    if r.action = 'delete' then
      if exists (select 1 from storage.objects o where o.bucket_id = 'chamber-files' and o.name like r.chamber_id::text || '/%') then
        raise exception 'chamber files still stored';
      end if;
      delete from public.chambers where id = r.chamber_id; -- members, data, billing, invites, backups, activity, links cascade
    end if;
  end loop;
  if exists (select 1 from storage.objects o where o.bucket_id = 'chamber-files' and o.name like 'users/' || v_uid::text || '/%') then
    raise exception 'private files still stored'; -- the app removes them first; not library-uploads, approved PDFs stay
  end if;
  delete from public.app_admins where user_id = v_uid;
  delete from auth.users where id = v_uid; -- remaining memberships cascade; other references become null
end $$;
revoke all on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;

commit;
