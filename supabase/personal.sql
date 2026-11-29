-- Wakeel Pro: things that belong to one person, not to their chamber.
-- Bookmarked judgments, hidden dashboard cards, and (later) private hearings, tasks and AI credits.
-- Each person can read and write only their own row. Chamber seniors cannot see it.
-- Safe to run more than once. Run after schema.sql.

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
