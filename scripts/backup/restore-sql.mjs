/**
 * Turn an opened off-site backup into one SQL file that puts it back (docs/backups.md, "Putting data back").
 *
 *   node scripts/backup/restore-sql.mjs <out-dir>/backup.json <restore.sql>                every row, into a new project
 *   psql "<connection string of the new project>" -v ON_ERROR_STOP=1 -f restore.sql
 *
 *   node scripts/backup/restore-sql.mjs <out-dir>/backup.json <chamber.sql> <chamber id>   one chamber's practice data
 *
 * Sign-in accounts can't be exported, so people sign up again with the same email first. The SQL for a new project then:
 *   - matches each person's old id to their new account by email (members.email) and swaps it everywhere in the
 *     backup, inside the practice data too (who a case or task is assigned to, who logged the work);
 *     a pointer to an account it can't match becomes empty where it may be, and the row is left out (and
 *     counted) where it may not;
 *   - loads with the tables' own checks off (they are for live use: a restore must not regenerate invite codes
 *     or refuse the copy of a chamber's last senior) but every link between tables still checked;
 *   - keeps the original ids, then moves each id counter past the highest id restored.
 * Run again after more people have signed up, it adds only what was left out for them and changes their old id to the
 * new one in the live data. Nothing the chambers changed or removed since the first run is put back.
 * All in one transaction: any error puts the database back as it was.
 * It also writes people.csv (old id, new id) beside the SQL file, for rename-private.mjs.
 * The output holds client data in clear: keep it on your own machine and delete it when done.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';

/** Parents before children. Tables not in the backup are skipped. */
export const RESTORE_ORDER = [
  'chambers', 'members', 'invites', 'chamber_data', 'chamber_billing', 'chamber_activity', 'status_links',
  'user_private', 'user_private_data', 'billing_settings', 'payments', 'referral_codes', 'referral_credits', 'app_admins',
  'ai_credits', 'shared_templates', 'library_submissions', 'feedback',
];

/** A dollar-quote tag that cannot occur inside the text it quotes. */
export function dollarTag(text) {
  for (;;) {
    const tag = `$wpb_${randomBytes(6).toString('hex')}$`;
    if (!text.includes(tag)) return tag;
  }
}

/** The document as a temporary table, wpb_doc. */
function docTable(value) {
  const json = JSON.stringify(value);
  const q = dollarTag(json);
  return `create temp table wpb_doc on commit drop as select ${q}${json}${q}::jsonb as doc;`;
}

const checkFormat = (doc) => {
  if (doc?.format !== 'wakeel-pro-backup') throw new Error('not a Wakeel Pro backup');
};

export function restoreSql(doc, peopleFile) {
  checkFormat(doc);
  const tables = RESTORE_ORDER.filter((t) => Array.isArray(doc.tables?.[t]));
  const list = tables.map((t) => `'${t}'`).join(', ');
  return `-- Wakeel Pro restore of the backup taken ${doc.takenAt}. Made by scripts/backup/restore-sql.mjs.
\\encoding UTF8
\\set ON_ERROR_STOP 1
begin;
${docTable({ takenAt: doc.takenAt, tables: Object.fromEntries(tables.map((t) => [t, doc.tables[t]])) })}

-- Everyone in the backup and the account they were matched to, kept so that a later run knows who is new.
create schema if not exists wakeel_restore;
create table if not exists wakeel_restore.people (old_id uuid primary key, new_id uuid, backup text not null);
create temp table wpb_run on commit drop as select exists (select 1 from wakeel_restore.people) as again;

do $guard$ begin
  if exists (select 1 from wakeel_restore.people, wpb_doc where backup is distinct from doc->>'takenAt') then
    raise exception 'Not run: this project was restored from the backup taken %. Use that one again.', (select min(backup) from wakeel_restore.people);
  end if;
  if not (select again from wpb_run)
     and exists (select 1 from wpb_doc, jsonb_array_elements(doc->'tables'->'chambers') b join public.chambers c on c.id = (b->>'id')::uuid) then
    raise exception 'Not run: these chambers are already in this database. Restore into a new project, or one chamber at a time.';
  end if;
end $guard$;

insert into wakeel_restore.people (old_id, backup)
  select distinct (m->>'user_id')::uuid, doc->>'takenAt' from wpb_doc, jsonb_array_elements(doc->'tables'->'members') m
  on conflict do nothing;

-- Old sign-in id -> new account with the same, confirmed email, for everyone not matched before.
create temp table wpb_ids on commit drop as
  select distinct on (old) old, u.id as new
  from (select (m->>'user_id')::uuid as old, lower(m->>'email') as email
        from wpb_doc, jsonb_array_elements(doc->'tables'->'members') m) o
  join wakeel_restore.people p on p.old_id = o.old and p.new_id is null
  join auth.users u on lower(u.email) = o.email and o.email <> '' and u.email_confirmed_at is not null;
update wakeel_restore.people p set new_id = i.new from wpb_ids i where i.old = p.old_id;

-- Ids are random, so swapping the text swaps exactly that person's id, wherever it is stored.
do $swap$ declare r record; begin
  for r in select old_id as old, new_id as new from wakeel_restore.people where old_id <> new_id loop
    update wpb_doc set doc = replace(doc::text, r.old::text, r.new::text)::jsonb;
  end loop;
end $swap$;

do $restore$
declare
  again boolean := (select r.again from wpb_run r);
  t text; c record; keys text[]; cols text; sets text; unknown text; personal boolean;
  n int; there int; skipped int; total int := 0; lost int := 0;
begin
  foreach t in array array[${list}] loop
    execute format('create temp table wpb_s on commit drop as select * from jsonb_populate_recordset(null::public.%I, (select doc->''tables''->%L from wpb_doc))', t, t);
    keys := array(select distinct jsonb_object_keys(e) from wpb_doc, jsonb_array_elements(doc->'tables'->t) e);
    select string_agg(k, ', ') into unknown from unnest(keys) k
     where not exists (select 1 from pg_attribute a where a.attrelid = format('public.%I', t)::regclass and a.attname = k and a.attnum > 0 and not a.attisdropped);
    if unknown is not null then
      raise exception 'Not run: % has no column % here. Run every setup file first, in the order in docs/backups.md.', t, unknown;
    end if;
    -- The columns to fill: those the backup has, without the ones Postgres works out itself.
    select string_agg(quote_ident(a.attname), ', '), string_agg(format('%1$I = excluded.%1$I', a.attname), ', ') into cols, sets
      from pg_attribute a
     where a.attrelid = format('public.%I', t)::regclass and a.attname = any (keys) and a.attnum > 0 and a.attgenerated = '';
    skipped := 0;
    personal := false;
    -- Every column of this table that points at a sign-in account.
    for c in
      select a.attname as col, a.attnotnull as required
      from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
      where k.contype = 'f' and k.conrelid = format('public.%I', t)::regclass and k.confrelid = 'auth.users'::regclass
    loop
      if c.required then
        personal := true;
        execute format('delete from wpb_s where %1$I is not null and not exists (select 1 from auth.users u where u.id = %1$I)', c.col);
        get diagnostics n = row_count; skipped := skipped + n;
        if again then execute format('delete from wpb_s where %I not in (select new from wpb_ids)', c.col); end if;
      else
        execute format('update wpb_s set %1$I = null where %1$I is not null and not exists (select 1 from auth.users u where u.id = %1$I)', c.col);
      end if;
    end loop;
    -- A later run adds only what the first one had to leave out: rows that belong to someone who has signed up since.
    if again and not personal then drop table wpb_s; continue; end if;
    -- Nothing of a chamber that is gone, except private items once stage1-2026-12.sql has been run: they stay without it.
    if again and 'chamber_id' = any (keys)
       and exists (select 1 from pg_constraint k where k.contype = 'f' and k.conrelid = format('public.%I', t)::regclass and k.confrelid = 'public.chambers'::regclass) then
      execute 'delete from wpb_s s where not exists (select 1 from public.chambers c where c.id = s.chamber_id)';
    end if;
    execute format('alter table public.%I disable trigger user', t);
    -- Move id counters past the restored ids, and rows made here meanwhile (someone who signed up early) out of their way.
    for c in select a.attname as col from pg_attribute a
             where a.attrelid = format('public.%I', t)::regclass and a.attnum > 0 and not a.attisdropped
               and pg_get_serial_sequence(format('public.%I', t), a.attname) is not null
    loop
      execute format('select setval(pg_get_serial_sequence(%1$L, %2$L), greatest((select max(%2$I) from public.%3$I), (select max(%2$I) from wpb_s), 1))',
        format('public.%I', t), c.col, t);
      execute format('update public.%1$I set %2$I = default where %2$I in (select %2$I from wpb_s)', t, c.col);
    end loop;
    execute 'select count(*) from wpb_s' into there;
    n := 0;
    if there > 0 then
      -- Setup fills in empty prices, and someone who signed up early may have bookmarks or used the assistant: there the
      -- backup's copy counts. Any other row that is already there stays as it is.
      execute format('insert into public.%1$I (%2$s) overriding system value select %2$s from wpb_s on conflict %3$s', t, cols,
        case when t = 'billing_settings' then '(id) do update set ' || sets
             when t in ('user_private', 'ai_credits') then '(user_id) do update set ' || sets
             else 'do nothing' end);
      get diagnostics n = row_count;
    end if;
    execute format('alter table public.%I enable trigger user', t);
    drop table wpb_s;
    total := total + n; lost := lost + skipped;
    raise notice '%: % rows restored%', t, n,
      case when skipped > 0 then format(', %s left out (their person has not signed up again)', skipped) else '' end
      || case when there > n then format(', %s not loaded because the same row is already here', there - n) else '' end;
  end loop;

  -- In the data already loaded, someone who signed up since still has the old id. Open devices pick the change up.
  if again then
    for c in select old::text, new::text from wpb_ids where old <> new loop
      update public.chamber_data set data = replace(data::text, c.old, c.new)::jsonb, version = version + 1, updated_at = now()
       where position(c.old in data::text) > 0;
      update public.chamber_billing set data = replace(data::text, c.old, c.new)::jsonb, version = version + 1, updated_at = now()
       where position(c.old in data::text) > 0;
      update public.chamber_backups set data = replace(data::text, c.old, c.new)::jsonb where position(c.old in data::text) > 0;
      update public.payments set user_id = c.new::uuid where user_id = c.old::uuid;
    end loop;
  end if;
  raise notice 'restored % rows; % left out; % people matched to their new accounts, % have not signed up again', total, lost,
    (select count(*) from wpb_ids), (select count(*) from wakeel_restore.people where new_id is null);
end $restore$;
commit;
${peopleFile ? `\\copy (select old_id, new_id from wakeel_restore.people where new_id is not null order by 1) to '${peopleFile.replace(/\\/g, '/').replace(/'/g, "''")}' csv\n` : ''}`;
}

/**
 * Put one chamber's practice data and fees back as they were in the backup. Nothing else is touched. What the chamber has
 * now is kept as a restore point first. Works in the Supabase SQL editor and with psql.
 */
export function chamberSql(doc, id) {
  checkFormat(doc);
  const of = (t) => (doc.tables?.[t] ?? []).filter((r) => r.chamber_id === id);
  const [data] = of('chamber_data');
  if (!data) throw new Error('that chamber is not in this backup');
  const people = of('members').map((m) => ({ user_id: m.user_id, email: m.email }));
  return `-- Wakeel Pro: one chamber from the backup taken ${doc.takenAt}. Made by scripts/backup/restore-sql.mjs.
begin;
set local client_encoding = 'UTF8';
${docTable({ id, people, data: data.data, billing: of('chamber_billing')[0]?.data })}
do $chamber$
declare r record; d jsonb := (select doc from wpb_doc); v_id uuid := (d->>'id')::uuid;
begin
  -- On a new project people have new ids: swap them, matched by email.
  for r in select distinct p->>'user_id' as old, u.id::text as new from jsonb_array_elements(d->'people') p
             join auth.users u on lower(u.email) = lower(p->>'email') and u.email_confirmed_at is not null
  loop
    if r.old <> r.new then d := replace(d::text, r.old, r.new)::jsonb; end if;
  end loop;
  perform public.take_backups(v_id, 'before-restore', true);
  update public.chamber_data set data = d->'data', version = version + 1, updated_at = now() where chamber_id = v_id;
  if not found then raise exception 'This chamber is not in this database.'; end if;
  if d ? 'billing' then
    update public.chamber_billing set data = d->'billing', version = version + 1, updated_at = now() where chamber_id = v_id;
  end if;
end $chamber$;
commit;
`;
}

if (process.argv[1]?.endsWith('restore-sql.mjs')) {
  const [src, out, chamber] = process.argv.slice(2);
  if (!src || !out) {
    console.error('usage: node scripts/backup/restore-sql.mjs <out-dir>/backup.json <restore.sql> [<chamber id>]');
    process.exit(2);
  }
  try {
    const doc = JSON.parse(readFileSync(src, 'utf8'));
    writeFileSync(out, chamber ? chamberSql(doc, chamber) : restoreSql(doc, join(dirname(resolve(out)), 'people.csv')));
    console.log(`wrote ${out}`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
