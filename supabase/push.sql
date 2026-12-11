-- Wakeel Pro: hearing reminders as phone notifications (Web Push). Run once; safe to run again.
-- Each row is one phone or browser that switched reminders on. The push-reminders Edge Function reads it with
-- the service key; a person can see, change and remove only their own rows.

create table if not exists public.push_subscriptions (
  endpoint text primary key check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- The browser's public key (65 bytes) and auth secret (16 bytes), base64url.
  p256dh text not null check (length(p256dh) between 80 and 100),
  auth text not null check (length(auth) between 16 and 30),
  lang text not null default 'en' check (lang in ('en', 'ur')),
  evening_hour smallint not null default 20 check (evening_hour between 17 and 23),
  morning_hour smallint not null default 7 check (morning_hour between 5 and 11),
  enabled boolean not null default true,
  -- Reminders already delivered, e.g. '2026-12-14:eve' (the function keeps the last 20).
  sent text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "own phones: read" on public.push_subscriptions;
create policy "own phones: read" on public.push_subscriptions for select using (user_id = auth.uid());
drop policy if exists "own phones: change" on public.push_subscriptions;
create policy "own phones: change" on public.push_subscriptions for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "own phones: remove" on public.push_subscriptions;
create policy "own phones: remove" on public.push_subscriptions for delete using (user_id = auth.uid());

revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;
grant update (lang, evening_hour, morning_hour, enabled, updated_at) on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;

-- Switch reminders on for this phone. The push service's endpoint identifies the phone: if someone else signed
-- in on it before, their row goes (the phone now belongs to whoever is signed in). At most 10 phones a person.
create or replace function public.push_register(p_endpoint text, p_p256dh text, p_auth text, p_lang text default 'en', p_evening int default 20, p_morning int default 7)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first';
  end if;
  -- Only the browsers' own push services (keep in step with PUSH_HOSTS in functions/_shared/pushPlan.ts).
  if p_endpoint is null or p_endpoint !~ '^https://([a-z0-9-]+\.)*(fcm\.googleapis\.com|android\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)/' then
    raise exception 'not a browser push address';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, lang, evening_hour, morning_hour)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth, case when p_lang = 'ur' then 'ur' else 'en' end, p_evening, p_morning);
  delete from public.push_subscriptions
  where user_id = auth.uid()
    and endpoint in (
      select endpoint from public.push_subscriptions where user_id = auth.uid() order by created_at desc offset 10
    );
end;
$$;

revoke all on function public.push_register(text, text, text, text, int, int) from public, anon;
grant execute on function public.push_register(text, text, text, text, int, int) to authenticated;
