-- Wakeel Pro: lawyers contribute books, judgments and laws to the shared library and earn AI credits.
-- Run in the Supabase SQL editor AFTER admin.sql and ai.sql. Safe to run more than once.
--
-- How it works:
--   1. A signed-in user uploads a PDF to the private bucket "library-uploads" under <their user id>/…
--      and adds a row to library_submissions (status 'pending'). The same file (by its SHA-256) or the same
--      title + kind that is already pending or published is refused as a duplicate.
--   2. An app admin (public.app_admins) opens it, checks it is free to share (copyright), and approves or rejects it.
--   3. Approving publishes it to every signed-in user and adds bonus AI credits to the uploader (ai_credits.bonus,
--      which never expires). Rejecting keeps it private to the uploader, with the admin's reason.
--
-- Only material that is lawful to share may be approved: judgments (public records), Acts and other government
-- publications, public-domain books and openly licensed works. Never textbooks, commentaries or law reports.

-- ── Credits per approved upload: THE one place to change them ───────────────
create or replace function public.library_reward(p_kind text)
returns int language sql immutable as $$
  select case p_kind
    when 'book' then 20       -- a public-domain or openly licensed book
    when 'statute' then 10    -- an Act, Ordinance, Rules or Gazette notification
    when 'judgment' then 5    -- a court judgment or order
    else 5
  end
$$;

-- ── Table ────────────────────────────────────────────────────────────────────
create table if not exists public.library_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('book', 'statute', 'judgment')),
  title text not null check (char_length(btrim(title)) between 3 and 300),
  -- author, issuing body, or the court
  issuer text not null default '' check (char_length(issuer) <= 200),
  year int check (year is null or year between 1800 and 2100),
  -- why it may be shared: 'government' | 'publicRecord' | 'publicDomain' | 'open'
  basis text not null check (basis in ('government', 'publicRecord', 'publicDomain', 'open')),
  source_url text not null default '' check (char_length(source_url) <= 500),
  note text not null default '' check (char_length(note) <= 1000),
  file_path text not null check (char_length(file_path) <= 300),
  file_bytes bigint not null default 0,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  title_key text generated always as (kind || ':' || lower(regexp_replace(btrim(title), '[^[:alnum:]]+', ' ', 'g'))) stored,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_note text not null default '' check (char_length(review_note) <= 1000),
  credits int not null default 0,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null
);
create index if not exists library_submissions_status on public.library_submissions (status, created_at desc);
create index if not exists library_submissions_user on public.library_submissions (user_id, created_at desc);
-- No two live copies of the same file, or of the same title of the same kind (rejected ones don't count).
create unique index if not exists library_submissions_sha on public.library_submissions (sha256) where status <> 'rejected';
create unique index if not exists library_submissions_title on public.library_submissions (title_key) where status <> 'rejected';

-- New rows always start pending, belong to whoever adds them, and live in their own folder.
create or replace function public.library_submissions_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := auth.uid();
    new.status := 'pending';
    new.review_note := '';
    new.credits := 0;
    new.reviewed_at := null;
    new.reviewed_by := null;
    new.created_at := now();
    if new.user_id is null or split_part(new.file_path, '/', 1) <> new.user_id::text then
      raise exception 'the file must be in your own upload folder';
    end if;
    if (select count(*) from public.library_submissions
        where user_id = new.user_id and created_at > now() - interval '1 day') >= 20 then
      raise exception 'You can send up to 20 uploads a day. Please try again tomorrow.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists library_submissions_guard on public.library_submissions;
create trigger library_submissions_guard before insert on public.library_submissions
  for each row execute function public.library_submissions_guard();

-- ── Who may see and do what ──────────────────────────────────────────────────
alter table public.library_submissions enable row level security;
revoke all on table public.library_submissions from public, anon, authenticated;
grant select, insert, delete on table public.library_submissions to authenticated;

drop policy if exists library_submissions_read on public.library_submissions;
create policy library_submissions_read on public.library_submissions for select to authenticated
  using (status = 'approved' or user_id = auth.uid() or public.is_app_admin());

drop policy if exists library_submissions_insert on public.library_submissions;
create policy library_submissions_insert on public.library_submissions for insert to authenticated
  with check (user_id = auth.uid());

-- The uploader may withdraw their own upload while it is still waiting; admins may remove any.
drop policy if exists library_submissions_delete on public.library_submissions;
create policy library_submissions_delete on public.library_submissions for delete to authenticated
  using ((user_id = auth.uid() and status = 'pending') or public.is_app_admin());

-- Approved uploads, without who sent them (contributors stay anonymous to other users).
create or replace view public.library_published with (security_invoker = true) as
  select id, kind, title, issuer, year, basis, source_url, file_path, file_bytes, reviewed_at as published_at
  from public.library_submissions where status = 'approved';
grant select on public.library_published to authenticated;

-- Is this file or title already in the library or waiting for review? (Anyone may ask; it reveals nothing else.)
create or replace function public.library_duplicate(p_sha256 text, p_kind text, p_title text)
returns text language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.library_submissions where sha256 = lower(p_sha256) and status <> 'rejected') then 'file'
    when exists (select 1 from public.library_submissions where status <> 'rejected'
                 and title_key = p_kind || ':' || lower(regexp_replace(btrim(p_title), '[^[:alnum:]]+', ' ', 'g'))) then 'title'
    else null
  end
$$;
revoke all on function public.library_duplicate(text, text, text) from public, anon;
grant execute on function public.library_duplicate(text, text, text) to authenticated;

-- ── Admin review ─────────────────────────────────────────────────────────────
-- Waiting uploads with the uploader's email, oldest first.
create or replace function public.library_admin_queue()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  perform public.require_admin();
  select coalesce(jsonb_agg(to_jsonb(s) - 'title_key' || jsonb_build_object('email', u.email, 'reward', public.library_reward(s.kind)) order by s.created_at), '[]'::jsonb)
    into v
  from public.library_submissions s left join auth.users u on u.id = s.user_id
  where s.status = 'pending';
  return v;
end $$;
revoke all on function public.library_admin_queue() from public, anon;
grant execute on function public.library_admin_queue() to authenticated;

-- Approve (publish + credits) or reject (with a reason). p_credits null = the standard reward for its kind.
create or replace function public.library_admin_review(p_id uuid, p_approve boolean, p_note text default '', p_credits int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s public.library_submissions; v_credits int;
begin
  perform public.require_admin();
  select * into s from public.library_submissions where id = p_id for update;
  if not found then raise exception 'upload not found'; end if;
  if s.status <> 'pending' then raise exception 'this upload was already reviewed'; end if;
  if p_approve then
    v_credits := coalesce(p_credits, public.library_reward(s.kind));
    if v_credits < 0 or v_credits > 1000 then raise exception 'credits must be between 0 and 1000'; end if;
    update public.library_submissions
      set status = 'approved', credits = v_credits, review_note = left(coalesce(p_note, ''), 1000), reviewed_at = now(), reviewed_by = auth.uid()
      where id = p_id;
    if v_credits > 0 then
      insert into public.ai_credits (user_id, bonus) values (s.user_id, v_credits)
        on conflict (user_id) do update set bonus = public.ai_credits.bonus + excluded.bonus;
    end if;
  else
    if coalesce(btrim(p_note), '') = '' then raise exception 'please give the uploader a reason'; end if;
    v_credits := 0;
    update public.library_submissions
      set status = 'rejected', review_note = left(p_note, 1000), reviewed_at = now(), reviewed_by = auth.uid()
      where id = p_id;
  end if;
  return jsonb_build_object('id', p_id, 'status', case when p_approve then 'approved' else 'rejected' end, 'credits', v_credits);
end $$;
revoke all on function public.library_admin_review(uuid, boolean, text, int) from public, anon;
grant execute on function public.library_admin_review(uuid, boolean, text, int) to authenticated;

-- Take a published upload down again (copyright complaint). Credits already given are kept.
create or replace function public.library_admin_unpublish(p_id uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  update public.library_submissions
    set status = 'rejected', review_note = left(coalesce(p_note, 'Taken down'), 1000), reviewed_at = now(), reviewed_by = auth.uid()
    where id = p_id and status = 'approved';
end $$;
revoke all on function public.library_admin_unpublish(uuid, text) from public, anon;
grant execute on function public.library_admin_unpublish(uuid, text) to authenticated;

-- ── Files: bucket "library-uploads" (private, PDFs up to 25 MB) ─────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('library-uploads', 'library-uploads', false, 26214400, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Who may read a file: its uploader, an admin, or anyone once its upload is approved.
create or replace function public.can_read_library_file(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select split_part(p_name, '/', 1) = auth.uid()::text
      or public.is_app_admin()
      or exists (select 1 from public.library_submissions where file_path = p_name and status = 'approved')
$$;
grant execute on function public.can_read_library_file(text) to authenticated;

drop policy if exists library_files_read on storage.objects;
create policy library_files_read on storage.objects for select to authenticated
  using (bucket_id = 'library-uploads' and public.can_read_library_file(name));

drop policy if exists library_files_insert on storage.objects;
create policy library_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'library-uploads' and split_part(name, '/', 1) = auth.uid()::text);

drop policy if exists library_files_delete on storage.objects;
create policy library_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'library-uploads' and (public.is_app_admin()
    or (split_part(name, '/', 1) = auth.uid()::text
        and not exists (select 1 from public.library_submissions where file_path = name and status = 'approved'))));
