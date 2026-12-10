-- "Report a problem / suggest": a signed-in lawyer sends a short note from any page; the operator reads it on
-- /app/admin/, marks it seen or done, and can write a reply the lawyer sees next time they open the form.
-- Run once in the SQL editor (after admin.sql). Safe to run again.

create table if not exists public.feedback (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid references auth.users (id) on delete cascade,
  chamber_id uuid references public.chambers (id) on delete set null,
  kind text not null check (kind in ('problem', 'idea', 'question')),
  message text not null check (char_length(message) between 3 and 2000),
  page text not null default '',
  status text not null default 'new' check (status in ('new', 'seen', 'done')),
  reply text not null default '',
  replied_at timestamptz
);
create index if not exists feedback_at on public.feedback (at desc);
create index if not exists feedback_user on public.feedback (user_id, at desc);
alter table public.feedback enable row level security;
revoke all on table public.feedback from public, anon, authenticated;

create or replace function public.submit_feedback(p_kind text, p_message text, p_page text, p_chamber uuid)
returns bigint language plpgsql volatile security definer set search_path = public as $$
declare v_id bigint; v_recent int; v_msg text := btrim(coalesce(p_message, ''));
begin
  if auth.uid() is null then raise exception 'Sign in to send feedback'; end if;
  if p_kind not in ('problem', 'idea', 'question') then raise exception 'unknown kind %', p_kind; end if;
  if char_length(v_msg) < 3 then raise exception 'Please write a few words'; end if;
  select count(*) into v_recent from public.feedback where user_id = auth.uid() and at > now() - interval '1 hour';
  if v_recent >= 10 then raise exception 'Thanks, we have your messages. Please try again in an hour.'; end if;
  insert into public.feedback (user_id, chamber_id, kind, message, page)
    values (auth.uid(), case when p_chamber is not null and public.is_member(p_chamber) then p_chamber end,
            p_kind, left(v_msg, 2000), left(coalesce(p_page, ''), 300))
    returning id into v_id;
  return v_id;
end $$;
revoke all on function public.submit_feedback(text, text, text, uuid) from public, anon;
grant execute on function public.submit_feedback(text, text, text, uuid) to authenticated;

-- The signed-in person's own last messages, with any reply.
create or replace function public.my_feedback()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'at', f.at, 'kind', f.kind, 'message', f.message,
           'status', f.status, 'reply', f.reply, 'repliedAt', f.replied_at) order by f.at desc), '[]'::jsonb)
  from (select * from public.feedback where user_id = auth.uid() order by at desc limit 10) f;
$$;
revoke all on function public.my_feedback() from public, anon;
grant execute on function public.my_feedback() to authenticated;

create or replace function public.admin_feedback(p_status text default 'open')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  perform public.require_admin();
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'at', f.at, 'kind', f.kind, 'message', f.message, 'page', f.page,
           'status', f.status, 'reply', f.reply, 'repliedAt', f.replied_at, 'email', u.email,
           'name', coalesce((select m.name from public.members m where m.user_id = f.user_id order by m.chamber_id = f.chamber_id desc limit 1), ''),
           'chamber', coalesce(c.name, '')) order by f.at desc), '[]'::jsonb)
    into v
    from (select * from public.feedback
           where case coalesce(p_status, 'open') when 'open' then status <> 'done' when 'all' then true else status = p_status end
           order by at desc limit 200) f
    left join auth.users u on u.id = f.user_id
    left join public.chambers c on c.id = f.chamber_id;
  return v;
end $$;
revoke all on function public.admin_feedback(text) from public, anon;
grant execute on function public.admin_feedback(text) to authenticated;

create or replace function public.admin_set_feedback(p_id bigint, p_status text, p_reply text)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.require_admin();
  if p_status not in ('new', 'seen', 'done') then raise exception 'unknown status %', p_status; end if;
  update public.feedback
     set status = p_status,
         reply = left(btrim(coalesce(p_reply, '')), 2000),
         replied_at = case when btrim(coalesce(p_reply, '')) <> '' and btrim(coalesce(p_reply, '')) <> reply then now() else replied_at end
   where id = p_id;
  if not found then raise exception 'no such message'; end if;
end $$;
revoke all on function public.admin_set_feedback(bigint, text, text) from public, anon;
grant execute on function public.admin_set_feedback(bigint, text, text) to authenticated;

-- The open count, for the admin page's header.
create or replace function public.admin_feedback_open()
returns int language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_admin();
  return (select count(*) from public.feedback where status = 'new');
end $$;
revoke all on function public.admin_feedback_open() from public, anon;
grant execute on function public.admin_feedback_open() to authenticated;
