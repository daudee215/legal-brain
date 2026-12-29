-- Wakeel Pro: drafting templates published by the operators to every user ("Publish to all Wakeel Pro users").
-- Run in the Supabase SQL editor AFTER admin.sql (it uses public.is_app_admin()). Safe to run more than once.
--
-- Every signed-in user can read the published templates. Only app admins (public.app_admins) can add,
-- change or remove them. A lawyer's own templates are NOT here: they live in the chamber's data
-- (or the person's private store) like every other record, under the key "userTemplates". Who may save them is decided by
-- data_change_problem in hardening-2026-12.sql (juniors, and anyone the senior gives "drafting"): do not run an older
-- file again for it.

-- ── Table ────────────────────────────────────────────────────────────────────
create table if not exists public.shared_templates (
  id text primary key check (char_length(id) between 1 and 100),
  title text not null check (char_length(title) between 1 and 200),
  category text not null default 'Civil' check (char_length(category) <= 40),
  court text not null default '' check (char_length(court) <= 200),
  -- [{ "key": "petitioner", "label": "Petitioner", "type": "text" | "date" | "textarea" }, …]
  fields jsonb not null default '[]'::jsonb check (jsonb_typeof(fields) = 'array' and jsonb_array_length(fields) <= 200),
  -- The draft text with {{key}} placeholders.
  body text not null check (char_length(body) between 1 and 200000),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
create index if not exists shared_templates_updated on public.shared_templates (updated_at desc);

-- Keep updated_at (and, on insert, created_by) honest on every change.
create or replace function public.shared_templates_touch()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then new.created_by := auth.uid();
  else new.created_by := old.created_by;
  end if;
  return new;
end $$;
drop trigger if exists shared_templates_touch on public.shared_templates;
create trigger shared_templates_touch before insert or update on public.shared_templates
  for each row execute function public.shared_templates_touch();

-- ── Who may do what ──────────────────────────────────────────────────────────
alter table public.shared_templates enable row level security;
revoke all on table public.shared_templates from public, anon, authenticated;
grant select, insert, update, delete on table public.shared_templates to authenticated;

drop policy if exists shared_templates_read on public.shared_templates;
create policy shared_templates_read on public.shared_templates
  for select to authenticated using (true);

drop policy if exists shared_templates_insert on public.shared_templates;
create policy shared_templates_insert on public.shared_templates
  for insert to authenticated with check (public.is_app_admin());

drop policy if exists shared_templates_update on public.shared_templates;
create policy shared_templates_update on public.shared_templates
  for update to authenticated using (public.is_app_admin()) with check (public.is_app_admin());

drop policy if exists shared_templates_delete on public.shared_templates;
create policy shared_templates_delete on public.shared_templates
  for delete to authenticated using (public.is_app_admin());
