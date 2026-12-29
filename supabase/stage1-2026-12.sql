-- Wakeel Pro: server changes of December 2026 (stage 1). The app works with and without them.
--
-- Run it last, after every file in the order in docs/backups.md (hardening-2026-12b.sql comes just before it).
-- referrals.sql may be run before it, after it, or not at all. Safe to run again. All or nothing: if any line fails,
-- nothing is changed. Has a project got it? select to_regprocedure('public.email_ready()') is not null;
--
-- 1. Two-step sign-in: files, the account, the operator page and reminder phones.
-- 2. The operator page gets the true total of stored files.
-- 3. Payments: one transaction ID once, records kept when an account goes, and refunds.
-- 4. Going back to a restore point waits for a save that is under way.
-- 5. Morning emails: private cases included, one bad record costs one email, and the app can ask whether email is set up.
-- 6. AI credits go up as soon as the plan does.
-- 7. A clerk changes a case's stage, status or result only with a new hearing. RELEASE THE APP FIRST: the app must
--    already merge two people's hearings (src/lib/cloud/merge.ts) and follow the same rule (src/lib/roleGuard.ts), or a
--    clerk's save can be refused.
-- 8. Client status links: juniors and clerks see their own; a senior can count and end one person's links.
-- 9. Hearing reminders on phones: the operator is told when they stop. Silent until the push-reminders function of the
--    same date is deployed; the two may go live in either order.
-- 10. A chamber can be deleted by its only member, and what a former member kept private there stays theirs.
--    The app does not offer the first yet.
--
-- RELEASE THE APP FIRST for part 1 too: delete_my_account refuses while the person's private files are still stored,
-- and only the present app removes them before it asks.
--
-- The files whose functions are replaced here stop with a message if they are run again after this one.
-- To change something later, put the new version in a new file and run that.
-- Checked on a throwaway database by tests/unit/stage1SqlDb.test.ts.

begin;

do $$ begin
  if to_regprocedure('public.mfa_ok()') is null or to_regclass('public.digest_requests') is null
     or to_regclass('public.payments') is null or to_regclass('public.push_subscriptions') is null
     or to_regclass('public.user_private_data') is null or to_regclass('public.ai_credits') is null then
    raise exception 'Not run: run the earlier files first, in the order in docs/backups.md.';
  end if;
end $$;

-- 1. Two-step sign-in ------------------------------------------------------------------------------------------------
-- Same rule as every table in "public" (hardening-2026-12.sql), for stored files. People who never switched two-step
-- sign-in on are not affected: public.mfa_ok() is true for them.
drop policy if exists two_step_sign_in on storage.objects;
create policy two_step_sign_in on storage.objects as restrictive for all to authenticated
  using ((select public.mfa_ok())) with check ((select public.mfa_ok()));

create or replace function public.is_app_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from public.app_admins where user_id = auth.uid()) and public.mfa_ok()
$$;

-- As in admin.sql, with the code asked for first.
create or replace function public.account_deletion_plan()
returns table (chamber_id uuid, chamber_name text, action text, others int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.mfa_ok() then raise exception 'Enter your two-step sign-in code first.' using errcode = '42501'; end if;
  return query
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
  where m.user_id = auth.uid();
end $$;

create or replace function public.delete_my_account(p_confirm text)
returns void language plpgsql volatile security definer set search_path = public, storage as $$
declare r record; v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if not public.mfa_ok() then raise exception 'Enter your two-step sign-in code first.' using errcode = '42501'; end if;
  if p_confirm is distinct from 'DELETE' then raise exception 'confirmation missing'; end if;
  if exists (select 1 from public.account_deletion_plan() where action = 'blocked') then
    raise exception 'make another member senior first';
  end if;
  for r in select * from public.account_deletion_plan() loop
    if r.action = 'delete' then
      if exists (select 1 from storage.objects o where o.bucket_id = 'chamber-files' and o.name like r.chamber_id::text || '/%') then
        raise exception 'chamber files still stored';
      end if;
      -- members, data, billing, invites, backups, activity, links cascade; payment records stay (part 3)
      delete from public.chambers where id = r.chamber_id;
    end if;
  end loop;
  -- Not checked: PDFs sent to the shared library (bucket library-uploads), because approved ones must stay.
  if exists (select 1 from storage.objects o where o.bucket_id = 'chamber-files' and o.name like 'users/' || v_uid::text || '/%') then
    raise exception 'private files still stored';
  end if;
  delete from public.app_admins where user_id = v_uid;
  delete from auth.users where id = v_uid; -- remaining memberships cascade; other references become null
end $$;

-- A new phone for reminders (push_register in push.sql). A trigger, so push.sql can still be run again.
create or replace function public.need_two_step()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.mfa_ok() then raise exception 'Enter your two-step sign-in code first.' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists push_two_step on public.push_subscriptions;
create trigger push_two_step before insert on public.push_subscriptions for each row execute function public.need_two_step();

-- 2. Operator page: every stored file --------------------------------------------------------------------------------
-- As in admin.sql, plus storedFiles and storedBytes: all buckets, private files, Law Books and library uploads
-- included. That total is what the project's storage limit applies to. And how the phone reminders are doing (part 9).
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
    'storedFiles', (select count(*) from storage.objects),
    'storedBytes', (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o),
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
    'reminders', (select jsonb_build_object('lastRun', h.last_run, 'lastGood', h.last_good, 'note', h.note) from public.push_health h),
    'errors24h', (select count(*) from public.app_errors where at > now() - interval '24 hours')
  ) into v;
  return v;
end $$;

-- 3. Payments --------------------------------------------------------------------------------------------------------
-- A transaction ID as it is compared: Urdu and Arabic digits become 0-9, then only A-Z and 0-9 count, whatever the
-- case, spaces, dashes or payment method.
create or replace function public.payment_ref_key(p text)
returns text language sql immutable as $$
  select upper(regexp_replace(translate(coalesce(p, ''),
    E'\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9' -- Urdu 0-9, then Arabic 0-9
     '\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669',
    '01234567890123456789'), '[^A-Za-z0-9]', '', 'g'))
$$;
revoke all on function public.payment_ref_key(text) from public, anon, authenticated;

do $$ declare v text; begin
  select string_agg(d.ids, '; ') into v from (
    select string_agg(id::text, ' and ' order by id) as ids from public.payments
     where status <> 'rejected' and public.payment_ref_key(reference) <> ''
     group by public.payment_ref_key(reference) having count(*) > 1) d;
  if v is not null then
    raise exception 'Not run: these payments have the same transaction ID: %. Check them, set the extra ones to ''rejected'', then run this file again.', v;
  end if;
end $$;
drop index if exists public.payments_reference;
create unique index if not exists payments_reference_once on public.payments (public.payment_ref_key(reference))
  where status <> 'rejected' and public.payment_ref_key(reference) <> '';

-- The record of a payment outlives the chamber and the account: who paid is written on it, and the link to the chamber
-- becomes empty. The new columns may be empty, so a backup made before this file still goes back in.
alter table public.payments add column if not exists chamber_name text;
alter table public.payments add column if not exists payer_name text;
alter table public.payments add column if not exists payer_email text;
-- What approving changed, so a refund can take exactly that back.
alter table public.payments add column if not exists plan_before text;
alter table public.payments add column if not exists paid_from timestamptz;
alter table public.payments add column if not exists paid_to timestamptz;
alter table public.payments add column if not exists refunded_at timestamptz;
alter table public.payments add column if not exists refunded_by uuid;
alter table public.payments alter column chamber_id drop not null;
alter table public.payments drop constraint if exists payments_chamber_id_fkey;
alter table public.payments add constraint payments_chamber_id_fkey
  foreign key (chamber_id) references public.chambers (id) on delete set null;
alter table public.payments drop constraint if exists payments_status_check;
alter table public.payments add constraint payments_status_check check (status in ('pending', 'approved', 'rejected', 'refunded'));

update public.payments p set chamber_name = c.name from public.chambers c where c.id = p.chamber_id and p.chamber_name is null;
update public.payments p set payer_name = m.name, payer_email = m.email
  from public.members m where m.chamber_id = p.chamber_id and m.user_id = p.user_id and p.payer_email is null;
update public.payments p set payer_email = u.email from auth.users u where u.id = p.user_id and p.payer_email is null;

create or replace function public.submit_payment(p_chamber uuid, p_plan text, p_months int, p_method text, p_reference text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_amount int; v_id bigint; v_ref text := left(trim(coalesce(p_reference, '')), 60); c text; m public.members;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if public.member_role(p_chamber) is distinct from 'senior' then raise exception 'only a senior can pay for the chamber' using errcode = '42501'; end if;
  if p_method not in ('bank', 'easypaisa', 'jazzcash', 'other') then raise exception 'unknown payment method'; end if;
  if length(public.payment_ref_key(v_ref)) < 4 then raise exception 'type the transaction ID from your receipt'; end if;
  v_amount := public.plan_price(p_plan, p_months);
  if v_amount is null then raise exception 'this plan is not on sale for % months yet', p_months; end if;
  if public.plan_seats(p_plan) < (select count(*) from public.members where chamber_id = p_chamber) then
    raise exception 'This plan has fewer places than your chamber has members. Choose a bigger plan, or remove members first.';
  end if;
  if (select count(*) from public.payments where chamber_id = p_chamber and status = 'pending') >= 3 then
    raise exception 'you already have payments waiting to be checked';
  end if;
  select name into c from public.chambers where id = p_chamber;
  select * into m from public.members where chamber_id = p_chamber and user_id = auth.uid();
  begin
    insert into public.payments (chamber_id, user_id, plan, months, amount_pkr, method, reference, chamber_name, payer_name, payer_email)
    values (p_chamber, auth.uid(), p_plan, p_months, v_amount, p_method, v_ref, c, m.name, m.email)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'This transaction ID has already been used. If this is your first time using it, please contact support.';
  end;
  return v_id;
end $$;

-- What approving a waiting payment gives the chamber that referred this one. Empty until referrals.sql has been run.
create or replace function public.payment_referral(p_chamber uuid, p_payment bigint)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if to_regprocedure('public.referral_days(uuid, bigint)') is null then return '{}'::jsonb; end if;
  return coalesce((
    select jsonb_build_object(
      'referrer', (select r.name from public.chambers r where r.id = c.referred_by),
      'referrerEmails', (select string_agg(m.email, ', ') from public.members m where m.chamber_id = c.referred_by and m.role = 'senior'),
      'referralDays', public.referral_days(c.id, p_payment))
    from public.chambers c where c.id = p_chamber and c.referred_by is not null and c.referral_credited_at is null), '{}'::jsonb);
end $$;
revoke all on function public.payment_referral(uuid, bigint) from public, anon, authenticated;

-- As in payments.sql, and: payments of deleted chambers are listed too, and usedBefore names earlier payments
-- (rejected ones included) with the same transaction ID, or one inside the other.
create or replace function public.admin_payments(p_status text default 'pending')
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'chamberId', p.chamber_id, 'chamber', coalesce(c.name, p.chamber_name, ''), 'chamberGone', c.id is null,
      'currentPlan', c.plan, 'paidUntil', c.paid_until,
      'payer', coalesce(m.name, p.payer_name, ''), 'email', coalesce(m.email, p.payer_email, ''),
      'plan', p.plan, 'months', p.months, 'amount', p.amount_pkr, 'method', p.method, 'reference', p.reference,
      'status', p.status, 'note', p.note, 'createdAt', p.created_at, 'decidedAt', p.decided_at, 'refundedAt', p.refunded_at,
      'usedBefore', coalesce((
        select jsonb_agg(jsonb_build_object('id', q.id, 'chamber', coalesce(qc.name, q.chamber_name, ''), 'reference', q.reference,
                                            'status', q.status, 'createdAt', q.created_at) order by q.id desc)
          from public.payments q left join public.chambers qc on qc.id = q.chamber_id
         where p.status = 'pending' and q.id < p.id
           and (public.payment_ref_key(q.reference) = p.key
                or length(public.payment_ref_key(q.reference)) >= 6 and length(p.key) >= 6
                   and (position(public.payment_ref_key(q.reference) in p.key) > 0
                        or position(p.key in public.payment_ref_key(q.reference)) > 0))), '[]'::jsonb))
      || case when p.status = 'pending' then public.payment_referral(p.chamber_id, p.id) else '{}'::jsonb end
      order by p.created_at desc)
    from (select *, public.payment_ref_key(reference) as key from public.payments
           where p_status = 'all' or status = p_status order by created_at desc limit 200) p
    left join public.chambers c on c.id = p.chamber_id
    left join public.members m on m.chamber_id = p.chamber_id and m.user_id = p.user_id
  ), '[]'::jsonb);
end $$;

-- As in payments.sql, and: it notes what it changed, refuses a payment whose chamber is gone, and works without
-- referrals.sql.
create or replace function public.admin_decide_payment(p_id bigint, p_approve boolean, p_note text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.payments; c public.chambers; v_from timestamptz; v_until timestamptz; v_referrer uuid;
begin
  perform public.require_admin();
  select * into p from public.payments where id = p_id for update;
  if not found then raise exception 'payment not found'; end if;
  if p.status <> 'pending' then raise exception 'this payment was already %', p.status; end if;
  if p_approve then
    select * into c from public.chambers where id = p.chamber_id for update;
    if not found then raise exception 'This chamber has been deleted, so there is no plan to switch on. Reject the payment and return the money.'; end if;
    v_from := greatest(coalesce(c.paid_until, now()), now());
    update public.chambers set plan = p.plan, paid_until = v_from + make_interval(months => p.months)
     where id = p.chamber_id returning paid_until into v_until;
  end if;
  update public.payments
     set status = case when p_approve then 'approved' else 'rejected' end,
         note = left(coalesce(p_note, ''), 500), decided_at = now(), decided_by = auth.uid(),
         plan_before = c.plan, paid_from = v_from, paid_to = v_until
   where id = p_id;
  if p_approve and to_regprocedure('public.credit_referral(uuid, bigint)') is not null then
    v_referrer := public.credit_referral(p.chamber_id, p_id);
  end if;
  return jsonb_build_object('id', p_id, 'paidUntil', v_until, 'referrerCredited', v_referrer);
end $$;

-- After the money has been sent back: undo one approval. What is left of the time it added comes off paid_until, never
-- days that another payment paid for. The plan goes back to what it was, unless a later payment covers it, and free days
-- given for it are taken back, unless a later payment has earned them. The transaction ID stays used.
create or replace function public.admin_refund_payment(p_id bigint, p_note text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.payments; v_back interval; v_until timestamptz; v_plan text; v_referrer uuid; v_days int; v_kept int; v_next bigint;
begin
  perform public.require_admin();
  select * into p from public.payments where id = p_id for update;
  if not found then raise exception 'payment not found'; end if;
  if p.status <> 'approved' then raise exception 'only an approved payment can be marked as refunded'; end if;
  update public.payments
     set status = 'refunded', note = coalesce(nullif(left(trim(coalesce(p_note, '')), 500), ''), note), refunded_at = now(), refunded_by = auth.uid()
   where id = p_id;
  -- Payments approved before this file have no paid_from and paid_to: take the months off.
  v_back := case when p.paid_to <= now() then interval '0'
                 else coalesce(p.paid_to - greatest(p.paid_from, now()), make_interval(months => p.months)) end;
  update public.chambers set paid_until = paid_until - v_back where id = p.chamber_id;
  -- The payments after it now start, and end, that much sooner.
  update public.payments set paid_from = paid_from - v_back, paid_to = paid_to - v_back
   where chamber_id = p.chamber_id and status = 'approved' and paid_from >= p.paid_to;
  select id into v_next from public.payments
   where chamber_id = p.chamber_id and status = 'approved' and decided_at > p.decided_at order by decided_at, id limit 1;
  -- If the next one is refunded too, the plan goes back to what it was before this one.
  update public.payments set plan_before = p.plan_before where id = v_next and plan_before = p.plan and p.plan_before is not null;
  begin
    update public.chambers set plan = p.plan_before
     where id = p.chamber_id and plan = p.plan and p.plan_before <> p.plan and v_next is null;
  exception when raise_exception then
    null; -- the team no longer fits the old plan (check_plan_change): the plan stays, and the answer says so
  end;
  if to_regclass('public.referral_credits') is not null then
    delete from public.referral_credits where payment_id = p_id returning referrer, days into v_referrer, v_days;
    -- The next payment that is kept, already made or still to come, counts as this chamber's first.
    update public.chambers set referral_credited_at = null
     where id = p.chamber_id and (v_days is not null
       or not exists (select 1 from public.payments where chamber_id = p.chamber_id and status = 'approved'));
    if v_referrer is not null and v_next is not null then
      v_kept := public.referral_days(p.chamber_id, v_next);
      update public.chambers set referral_credited_at = now() where id = p.chamber_id;
      if v_kept > 0 then
        insert into public.referral_credits (referrer, referred, payment_id, months, days) values (v_referrer, p.chamber_id, v_next, 0, v_kept);
      end if;
      v_days := v_days - v_kept;
    end if;
    update public.chambers set paid_until = paid_until - make_interval(days => v_days) where id = v_referrer;
  end if;
  select paid_until, plan into v_until, v_plan from public.chambers where id = p.chamber_id;
  return jsonb_build_object('id', p_id, 'paidUntil', v_until, 'plan', v_plan, 'planBefore', p.plan_before, 'referrerDaysTaken', coalesce(v_days, 0));
end $$;
revoke all on function public.admin_refund_payment(bigint, text) from public, anon;
grant execute on function public.admin_refund_payment(bigint, text) to authenticated;

-- 4. Restore points --------------------------------------------------------------------------------------------------
-- As in safety.sql, with both rows locked first: a save under way finishes and is part of the "before a restore" copy.
create or replace function public.restore_backup(p_backup uuid)
returns bigint language plpgsql security definer set search_path = public as $$
declare b public.chamber_backups; v_new bigint; v_name text;
begin
  select * into b from public.chamber_backups where id = p_backup;
  if not found then raise exception 'restore point not found'; end if;
  if public.member_role(b.chamber_id) is distinct from 'senior' then raise exception 'only the senior advocate can do this'; end if;
  perform 1 from public.chamber_data where chamber_id = b.chamber_id for update;
  perform 1 from public.chamber_billing where chamber_id = b.chamber_id for update;
  perform public.take_backups(b.chamber_id, 'before-restore', true);
  if b.kind = 'data' then
    update public.chamber_data set data = b.data, version = version + 1, updated_at = now(), updated_by = auth.uid()
      where chamber_id = b.chamber_id returning version into v_new;
  else
    update public.chamber_billing set data = b.data, version = version + 1, updated_at = now(), updated_by = auth.uid()
      where chamber_id = b.chamber_id returning version into v_new;
  end if;
  select name into v_name from public.members where chamber_id = b.chamber_id and user_id = auth.uid();
  insert into public.chamber_activity (chamber_id, user_id, user_name, role, kind, lines)
    values (b.chamber_id, auth.uid(), coalesce(v_name, ''), 'senior', b.kind,
            jsonb_build_array(jsonb_build_object('k', '', 'op', 'restored', 'label', to_char(b.taken_at at time zone 'Asia/Karachi', 'YYYY-MM-DD HH24:MI'))));
  return v_new;
end $$;

-- 5. Morning emails --------------------------------------------------------------------------------------------------
-- Is the email key set on the server? Only yes or no, so the app can say so before anyone relies on the emails.
create or replace function public.email_ready()
returns boolean language sql stable security definer set search_path = public, vault as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'resend_api_key' and coalesce(decrypted_secret, '') <> '')
$$;
revoke all on function public.email_ready() from public, anon;
grant execute on function public.email_ready() to authenticated;

-- As in reminders.sql, and: the person's own private cases are listed too, marked "Only you", and a time that cannot be
-- read is shown as "Time not set". It can show private cases, so only the server's own functions may call it.
drop function if exists public.digest_for(uuid, text);
create or replace function public.digest_for(p_chamber uuid, p_user uuid, p_name text)
returns table (subject text, html text) language plpgsql stable security definer set search_path = public as $$
declare
  v_chamber text;
  v_data jsonb;
  v_mine jsonb;
  v_today date := (now() at time zone 'Asia/Karachi')::date;
  v_tomorrow date := (now() at time zone 'Asia/Karachi')::date + 1;
  v_rows text := '';
  v_n_today int := 0;
  v_n_tomorrow int := 0;
  r record;
begin
  select c.name, d.data into v_chamber, v_data
    from public.chambers c join public.chamber_data d on d.chamber_id = c.id where c.id = p_chamber;
  if v_data is null then return; end if;
  select public.json_list(data -> 'cases') into v_mine from public.user_private_data where chamber_id = p_chamber and user_id = p_user;
  v_mine := coalesce(v_mine, '[]'::jsonb);

  for r in
    select c ->> 'title' as title, c ->> 'caseNo' as case_no, c ->> 'nextHearing' as nh, c ->> 'courtId' as court, mine
    from (
      select c, false as mine from jsonb_array_elements(public.json_list(v_data -> 'cases')) c
       where not exists (select 1 from jsonb_array_elements(v_mine) p where p ->> 'id' = c ->> 'id') -- never the same case twice
      union all
      select c, true from jsonb_array_elements(v_mine) c
    ) x
    where coalesce(c ->> 'status', '') not in ('decided', 'disposed')
      and left(coalesce(c ->> 'nextHearing', ''), 10) in (v_today::text, v_tomorrow::text)
    order by c ->> 'nextHearing'
  loop
    if left(r.nh, 10) = v_today::text then v_n_today := v_n_today + 1; else v_n_tomorrow := v_n_tomorrow + 1; end if;
    v_rows := v_rows || format(
      '<tr><td style="padding:8px 10px;border-top:1px solid #e5ded3;white-space:nowrap"><b>%s</b><br><span style="color:#777;font-size:12px">%s</span></td><td style="padding:8px 10px;border-top:1px solid #e5ded3"><b>%s</b><br><span style="color:#777;font-size:12px">%s &middot; %s%s</span></td></tr>',
      case when substr(r.nh, 12, 5) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then to_char(to_timestamp(substr(r.nh, 12, 5), 'HH24:MI'), 'FMHH12:MI AM') else 'Time not set' end,
      case when left(r.nh, 10) = v_today::text then 'Today' else 'Tomorrow' end,
      public.html_escape(r.title),
      public.html_escape(r.case_no),
      public.html_escape(upper(coalesce(r.court, ''))),
      case when r.mine then ' &middot; Only you' else '' end
    );
  end loop;

  if v_n_today + v_n_tomorrow = 0 then return; end if;

  subject := case
    when v_n_today > 0 then format('%s hearing%s today%s', v_n_today, case when v_n_today = 1 then '' else 's' end,
                                   case when v_n_tomorrow > 0 then format(', %s tomorrow', v_n_tomorrow) else '' end)
    else format('%s hearing%s tomorrow', v_n_tomorrow, case when v_n_tomorrow = 1 then '' else 's' end)
  end;
  html := format(
    '<div style="font-family:Georgia,serif;max-width:560px;margin:0 auto;color:#2a2a2a"><div style="padding:0 0 12px;margin:0 0 18px;border-bottom:2px solid #c9a27a"><img src="https://wakeelpropk.com/brand/lockup-bronze.png" alt="Wakeel Pro" height="44" style="display:block;height:44px;width:auto;border:0"></div><h2 style="margin:0 0 4px">Good morning%s</h2><p style="margin:0 0 14px;color:#555">%s &mdash; your hearings from Wakeel Pro.</p><table style="width:100%%;border-collapse:collapse;font-size:14px">%s</table><p style="margin-top:18px;font-size:12px;color:#888">Open <a href="https://wakeelpropk.com/app/today/">Today</a> to record outcomes. Chamber: %s. The senior advocate can turn these emails off in Chamber Studio.</p></div>',
    case when coalesce(p_name, '') = '' then '' else ', ' || public.html_escape(split_part(p_name, ' ', 1)) end,
    subject, v_rows, public.html_escape(v_chamber)
  );
  return next;
end $$;
revoke all on function public.digest_for(uuid, uuid, text) from public, anon, authenticated;

-- As in reminders.sql, and: a person whose email cannot be made is skipped instead of stopping everyone's, and the
-- operator page's error list says when emails were switched on but could not go out. No case details in either.
create or replace function public.send_morning_digests()
returns int language plpgsql security definer set search_path = public as $$
declare m record; d record; n int := 0; v_failed int := 0; v_waiting int;
begin
  if not public.email_ready() then
    select count(*) into v_waiting from public.chamber_data where coalesce(data #>> '{settings,0,emailReminders}', 'false') = 'true';
    if v_waiting > 0 then
      insert into public.app_errors (page, message)
        values ('morning emails', format('Not sent: the email key is not set on the server. Chambers with morning emails switched on: %s.', v_waiting));
    end if;
    return 0;
  end if;
  for m in
    select mem.chamber_id, mem.user_id, mem.name, mem.email
    from public.members mem join public.chamber_data cd on cd.chamber_id = mem.chamber_id
    where coalesce(cd.data #>> '{settings,0,emailReminders}', 'false') = 'true' and coalesce(mem.email, '') <> ''
  loop
    begin
      select * into d from public.digest_for(m.chamber_id, m.user_id, m.name);
      if d.subject is not null and public.send_resend(m.email, d.subject, d.html) then n := n + 1; end if;
    exception when others then
      v_failed := v_failed + 1;
      raise warning 'morning email skipped for one member of chamber %', m.chamber_id;
    end;
  end loop;
  if v_failed > 0 then
    insert into public.app_errors (page, message) values ('morning emails', format('Could not be made for %s member(s).', v_failed));
  end if;
  return n;
end $$;

-- As in hardening-2026-12b.sql, and: private cases are included, and "not switched on" is answered first, so the test
-- button tells the truth on a day without hearings too.
create or replace function public.send_my_digest(p_chamber uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_email text; v_name text; d record;
begin
  select email, name into v_email, v_name from public.members where chamber_id = p_chamber and user_id = auth.uid() and public.mfa_ok();
  if v_email is null then raise exception 'not a member of this chamber'; end if;
  if not public.email_ready() then return 'no-key'; end if;
  if (select count(*) from public.digest_requests where user_id = auth.uid() and at > now() - interval '1 day') >= 3 then
    return 'limit';
  end if;
  delete from public.digest_requests where at < now() - interval '2 days';
  insert into public.digest_requests (user_id) values (auth.uid());
  select * into d from public.digest_for(p_chamber, auth.uid(), v_name);
  if d.subject is null then return 'nothing'; end if;
  if not public.send_resend(v_email, d.subject, d.html) then return 'no-key'; end if;
  return 'sent';
end $$;

-- 6. AI credits ------------------------------------------------------------------------------------------------------
-- As in ai.sql, and: when the plan's allowance is now higher than the one this month started with, the difference is
-- added at once. It never goes down within a month.
create or replace function public.ai_spend(p_user uuid, p_cost int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.ai_credits; v_allow int; v_from_balance int;
begin
  if p_user is null or p_cost < 0 then raise exception 'bad request'; end if;
  insert into public.ai_credits (user_id) values (p_user) on conflict (user_id) do nothing;
  select * into r from public.ai_credits where user_id = p_user for update;
  v_allow := public.ai_allowance_for(p_user);
  if r.period_start < public.ai_month_start() then
    update public.ai_credits set monthly_allowance = v_allow, balance = v_allow, period_start = public.ai_month_start()
      where user_id = p_user returning * into r;
  elsif v_allow > r.monthly_allowance then
    update public.ai_credits set monthly_allowance = v_allow, balance = balance + v_allow - monthly_allowance
      where user_id = p_user returning * into r;
  end if;
  if r.balance + r.bonus < p_cost then
    return public.ai_credits_json(r) || jsonb_build_object('ok', false);
  end if;
  v_from_balance := least(r.balance, p_cost);
  update public.ai_credits set balance = balance - v_from_balance, bonus = bonus - (p_cost - v_from_balance)
    where user_id = p_user returning * into r;
  return public.ai_credits_json(r) || jsonb_build_object('ok', true);
end $$;

-- 7. Recording what happened at a hearing ----------------------------------------------------------------------------
-- As in role-guard.sql, and: a case's stage, status or result changes only together with a new hearing in its history.
-- Its next date may also move to another day on its own (dates saved from a cause list), but is not cleared without a
-- hearing. "remindedFor" (the client was reminded) may change on its own.
-- Mirrors isOutcomeOnly in src/lib/roleGuard.ts. Keep both in step.
create or replace function public.cases_outcome_only(p_old jsonb, p_new jsonb)
returns boolean language plpgsql immutable as $$
declare
  o jsonb := public.json_list(p_old);
  n jsonb := public.json_list(p_new);
  i int; oc jsonb; nc jsonb; oh jsonb; nh jsonb;
  moved text[] := array['stage', 'status', 'result'];
  skip text[] := moved || array['nextHearing', 'hearings', 'remindedFor'];
begin
  if jsonb_array_length(o) <> jsonb_array_length(n) then return false; end if;
  for i in 0 .. jsonb_array_length(o) - 1 loop
    oc := o -> i; nc := n -> i;
    if jsonb_typeof(oc) <> 'object' or jsonb_typeof(nc) <> 'object' then return false; end if;
    if (oc - skip) <> (nc - skip) then return false; end if;
    oh := public.json_list(oc -> 'hearings');
    nh := public.json_list(nc -> 'hearings');
    if jsonb_array_length(nh) < jsonb_array_length(oh) then return false; end if;
    if exists (
      select 1 from jsonb_array_elements(oh) with ordinality e(v, ord)
      where (nh -> (ord::int - 1)) is distinct from e.v
    ) then return false; end if;
    if jsonb_array_length(nh) = jsonb_array_length(oh) then
      if exists (select 1 from unnest(moved) f where (oc -> f) is distinct from (nc -> f)) then return false; end if;
      if (oc -> 'nextHearing') is distinct from (nc -> 'nextHearing')
         and coalesce(nc ->> 'nextHearing', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' then return false; end if;
    end if;
  end loop;
  return true;
end $$;

-- 8. Client status links ---------------------------------------------------------------------------------------------
-- As in status-links.sql, and: only a senior is given links that other people made.
create or replace function public.list_status_links(p_chamber uuid, p_case_id text)
returns table (token text, case_id text, label text, created_at timestamptz, expires_at timestamptz, show_last_note boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.status_link_allowed(p_chamber) then
    raise exception 'forbidden: you may not share case status' using errcode = '42501';
  end if;
  return query
    select l.token, l.case_id, l.label, l.created_at, l.expires_at, l.show_last_note
    from public.status_links l
    where l.chamber_id = p_chamber
      and (p_case_id is null or l.case_id = p_case_id)
      and l.revoked_at is null and l.expires_at > now()
      and (l.created_by = auth.uid() or public.member_role(p_chamber) = 'senior')
    order by l.created_at desc
    limit 100;
end $$;

-- For a senior who is removing someone, or taking a right away: how many working links did this person make? With
-- p_end, they stop at once. Never automatic, because clients were given these links.
create or replace function public.member_status_links(p_chamber uuid, p_user uuid, p_end boolean default false)
returns int language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  if public.member_role(p_chamber) is distinct from 'senior' then
    raise exception 'only the senior advocate can do this' using errcode = '42501';
  end if;
  if p_end then
    update public.status_links set revoked_at = now()
     where chamber_id = p_chamber and created_by = p_user and revoked_at is null and expires_at > now();
    get diagnostics n = row_count;
  else
    select count(*) into n from public.status_links
     where chamber_id = p_chamber and created_by = p_user and revoked_at is null and expires_at > now();
  end if;
  return n;
end $$;
revoke all on function public.member_status_links(uuid, uuid, boolean) from public, anon;
grant execute on function public.member_status_links(uuid, uuid, boolean) to authenticated;

-- 9. Hearing reminders on phones -------------------------------------------------------------------------------------
-- One row: how the last run went. No row until the push-reminders function has reported for the first time.
create table if not exists public.push_health (
  one boolean primary key default true check (one),
  first_run timestamptz not null default now(),
  last_run timestamptz not null default now(),
  last_good timestamptz,
  note text not null default '',
  told_at timestamptz -- when the operator was last told; empty again after a good run
);
alter table public.push_health enable row level security;
revoke all on table public.push_health from public, anon, authenticated;

-- Called by the push-reminders function after every run.
create or replace function public.push_run_done(p_good boolean, p_note text)
returns void language sql security definer set search_path = public as $$
  insert into public.push_health as h (last_good, note)
  values (case when p_good then now() end, left(coalesce(p_note, ''), 500))
  on conflict (one) do update
    set last_run = now(), last_good = coalesce(excluded.last_good, h.last_good), note = excluded.note,
        told_at = case when p_good then null else h.told_at end;
$$;
revoke all on function public.push_run_done(boolean, text) from public, anon, authenticated;
grant execute on function public.push_run_done(boolean, text) to service_role;

-- Every hour: has there been a good run in the last two hours? A function that has stopped cannot say so itself. The
-- operator page's error list gets one line every six hours, and the operators an email once email is set up.
create or replace function public.push_watch()
returns void language plpgsql security definer set search_path = public as $$
declare h public.push_health; a record; v_line text;
begin
  select * into h from public.push_health;
  if not found or coalesce(h.last_good, h.first_run) > now() - interval '2 hours' or h.told_at > now() - interval '6 hours' then return; end if;
  update public.push_health set told_at = now();
  v_line := format('No good run since %s. Last word: %s', to_char(coalesce(h.last_good, h.first_run) at time zone 'Asia/Karachi', 'FMDD Mon HH24:MI'), coalesce(nullif(h.note, ''), 'none'));
  insert into public.app_errors (page, message) values ('hearing reminders', v_line);
  if public.email_ready() then
    for a in select u.email from public.app_admins x join auth.users u on u.id = x.user_id loop
      perform public.send_resend(a.email, 'Hearing reminders have stopped',
        format('<p>Lawyers are not getting their hearing reminders on their phones.</p><p>%s</p>', public.html_escape(v_line)));
    end loop;
  end if;
end $$;
revoke all on function public.push_watch() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'push-watch';
select cron.schedule('push-watch', '22 * * * *', 'select public.push_watch()');

-- 10. Deleting a chamber ---------------------------------------------------------------------------------------------
-- For the last member, who would otherwise leave the clients' data behind with no owner. The app removes the chamber's
-- files first (only the Storage API can), so this refuses while any are left.
create or replace function public.delete_my_chamber(p_chamber uuid, p_confirm text)
returns void language plpgsql volatile security definer set search_path = public, storage as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not public.mfa_ok() then raise exception 'Enter your two-step sign-in code first.' using errcode = '42501'; end if;
  if p_confirm is distinct from 'DELETE' then raise exception 'confirmation missing'; end if;
  perform 1 from public.chambers where id = p_chamber for update; -- nobody can join in the meantime
  if not exists (select 1 from public.members where chamber_id = p_chamber and user_id = auth.uid()) then
    raise exception 'not a member of this chamber' using errcode = '42501';
  end if;
  if exists (select 1 from public.members where chamber_id = p_chamber and user_id <> auth.uid()) then
    raise exception 'other members are still in this chamber';
  end if;
  if exists (select 1 from storage.objects o where o.bucket_id = 'chamber-files' and o.name like p_chamber::text || '/%') then
    raise exception 'chamber files still stored';
  end if;
  delete from public.chambers where id = p_chamber; -- as in delete_my_account
end $$;
revoke all on function public.delete_my_chamber(uuid, text) from public, anon;
grant execute on function public.delete_my_chamber(uuid, text) to authenticated;

-- Private cases, notes and books belong to the person. The row still goes with their account, no longer with the chamber.
alter table public.user_private_data drop constraint if exists user_private_data_chamber_id_fkey;

commit;
