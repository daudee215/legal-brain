-- Wakeel Pro: things that belong to one person, not to their chamber.
-- Bookmarked judgments, hidden dashboard cards and the schedule choice (user_private), and private cases,
-- notes, tasks, files and Law Books (user_private_data, plus a private storage folder per person).
-- Each person can read and write only their own row. Chamber seniors cannot see it.
-- Safe to run more than once. Run after schema.sql and storage.sql.

create table if not exists public.user_private (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_private enable row level security;

drop policy if exists "own row: read" on public.user_private;
create policy "own row: read" on public.user_private
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "own row: add" on public.user_private;
create policy "own row: add" on public.user_private
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "own row: change" on public.user_private;
create policy "own row: change" on public.user_private
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.user_private from anon;
grant select, insert, update on public.user_private to authenticated;

-- Keep one row small: bookmarks and settings, not documents.
alter table public.user_private drop constraint if exists user_private_size;
alter table public.user_private add constraint user_private_size check (pg_column_size(data) < 512 * 1024);

-- ── Private items in a chamber ───────────────────────────────────────────────
-- Cases, notes, tasks and files a person chose not to share with their chamber, and their Law Books shelf.
-- One row per person per chamber. Only that person can read or write it: chamber seniors cannot.
-- Kept apart from user_private (bookmarks and settings) so that row stays small.
create table if not exists public.user_private_data (
  user_id uuid not null references auth.users (id) on delete cascade,
  chamber_id uuid not null references public.chambers (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, chamber_id)
);

alter table public.user_private_data enable row level security;

drop policy if exists "own rows: read" on public.user_private_data;
create policy "own rows: read" on public.user_private_data
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "own rows: add" on public.user_private_data;
create policy "own rows: add" on public.user_private_data
  for insert to authenticated with check (user_id = auth.uid() and public.is_member(chamber_id));

drop policy if exists "own rows: change" on public.user_private_data;
create policy "own rows: change" on public.user_private_data
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member(chamber_id));

drop policy if exists "own rows: remove" on public.user_private_data;
create policy "own rows: remove" on public.user_private_data
  for delete to authenticated using (user_id = auth.uid());

revoke all on public.user_private_data from anon;
grant select, insert, update, delete on public.user_private_data to authenticated;

-- Records only (file bytes live in storage): 5 MB is thousands of private cases with their hearings.
alter table public.user_private_data drop constraint if exists user_private_data_size;
alter table public.user_private_data add constraint user_private_data_size check (pg_column_size(data) < 5 * 1024 * 1024);

-- ── Private files ────────────────────────────────────────────────────────────
-- In the same bucket as chamber files (supabase/storage.sql), under users/<user id>/…, readable only by that user.
-- These policies sit beside the chamber ones; Postgres allows an action when any policy allows it.
drop policy if exists user_files_read on storage.objects;
create policy user_files_read on storage.objects for select to authenticated
  using (bucket_id = 'chamber-files' and (storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = auth.uid()::text);

drop policy if exists user_files_insert on storage.objects;
create policy user_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'chamber-files' and (storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = auth.uid()::text);

drop policy if exists user_files_update on storage.objects;
create policy user_files_update on storage.objects for update to authenticated
  using (bucket_id = 'chamber-files' and (storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = auth.uid()::text);

drop policy if exists user_files_delete on storage.objects;
create policy user_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'chamber-files' and (storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = auth.uid()::text);
