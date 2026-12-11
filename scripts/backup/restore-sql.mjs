/**
 * Turn an opened off-site backup into one SQL file that puts every row back into a database built from the
 * repo's SQL files (docs/backups.md, "Moving to a new Supabase project").
 *
 *   node scripts/backup/restore-sql.mjs <out-dir>/backup.json <restore.sql>
 *   psql "<connection string of the new project>" -v ON_ERROR_STOP=1 -f restore.sql
 *
 * Sign-in accounts can't be exported, so people sign up again with the same email first. The SQL then:
 *   - matches each person's old id to their new account by email (members.email) and swaps it everywhere in the
 *     backup, inside the practice data too (who a case or task is assigned to, who logged the work);
 *     a pointer to an account it can't match becomes empty where it may be, and the row is left out (and
 *     counted) where it may not;
 *   - loads with the tables' own checks off (they are for live use: a restore must not regenerate invite codes
 *     or refuse the copy of a chamber's last senior) but every link between tables still checked;
 *   - keeps the original ids, then moves each id counter past the highest id restored.
 * All in one transaction: any error puts the database back as it was.
 * The output holds client data in clear: keep it on your own machine and delete it when done.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

/** Parents before children. Tables not in the backup are skipped. */
export const RESTORE_ORDER = [
  'chambers', 'members', 'invites', 'chamber_data', 'chamber_billing', 'chamber_activity', 'status_links',
  'user_private', 'user_private_data', 'billing_settings', 'payments', 'app_admins', 'ai_credits',
  'shared_templates', 'library_submissions', 'feedback',
];

/** A dollar-quote tag that cannot occur inside the text it quotes. */
export function dollarTag(text) {
  for (;;) {
    const tag = `$wpb_${randomBytes(6).toString('hex')}$`;
    if (!text.includes(tag)) return tag;
  }
}

export function restoreSql(doc) {
  if (doc?.format !== 'wakeel-pro-backup') throw new Error('not a Wakeel Pro backup');
  const tables = RESTORE_ORDER.filter((t) => Array.isArray(doc.tables?.[t]));
  const json = JSON.stringify({ takenAt: doc.takenAt, tables: Object.fromEntries(tables.map((t) => [t, doc.tables[t]])) });
  const q = dollarTag(json);
  const list = tables.map((t) => `'${t}'`).join(', ');
  return `-- Wakeel Pro restore of the backup taken ${doc.takenAt}. Made by scripts/backup/restore-sql.mjs.
\\set ON_ERROR_STOP 1
begin;
create temp table wpb_doc on commit drop as select ${q}${json}${q}::jsonb as doc;

-- Old sign-in id -> new account with the same email (people sign up again before the restore).
create temp table wpb_ids on commit drop as
  select distinct on (old) old, u.id as new
  from (select (m->>'user_id')::uuid as old, lower(m->>'email') as email
        from wpb_doc, jsonb_array_elements(doc->'tables'->'members') m) o
  join auth.users u on lower(u.email) = o.email and o.email <> '';

-- Ids are random, so swapping the text swaps exactly that person's id, wherever it is stored.
do $swap$ declare r record; begin
  for r in select * from wpb_ids where old <> new loop
    update wpb_doc set doc = replace(doc::text, r.old::text, r.new::text)::jsonb;
  end loop;
end $swap$;

do $restore$
declare
  t text; c record; n int; skipped int; total int := 0; lost int := 0;
begin
  foreach t in array array[${list}] loop
    execute format('create temp table wpb_s (like public.%I) on commit drop', t);
    execute format('insert into wpb_s select * from jsonb_populate_recordset(null::public.%I, (select doc->''tables''->%L from wpb_doc))', t, t);
    skipped := 0;
    -- Every column of this table that points at a sign-in account.
    for c in
      select a.attname as col, a.attnotnull as required
      from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
      where k.contype = 'f' and k.conrelid = format('public.%I', t)::regclass and k.confrelid = 'auth.users'::regclass
    loop
      if c.required then
        execute format('delete from wpb_s where %1$I is not null and not exists (select 1 from auth.users u where u.id = %1$I)', c.col);
        get diagnostics n = row_count; skipped := skipped + n;
      else
        execute format('update wpb_s set %1$I = null where %1$I is not null and not exists (select 1 from auth.users u where u.id = %1$I)', c.col);
      end if;
    end loop;
    execute format('alter table public.%I disable trigger user', t);
    execute format('insert into public.%I overriding system value select * from wpb_s', t);
    get diagnostics n = row_count;
    execute format('alter table public.%I enable trigger user', t);
    drop table wpb_s;
    -- Move id counters past the restored ids.
    for c in select a.attname as col from pg_attribute a
             where a.attrelid = format('public.%I', t)::regclass and a.attnum > 0 and not a.attisdropped
               and pg_get_serial_sequence(format('public.%I', t), a.attname) is not null
    loop
      execute format('select setval(pg_get_serial_sequence(%1$L, %2$L), greatest(coalesce((select max(%2$I) from public.%3$I), 0), 1))',
        format('public.%I', t), c.col, t);
    end loop;
    total := total + n; lost := lost + skipped;
    raise notice '%: % rows restored%', t, n, case when skipped > 0 then format(', %s left out (their person has not signed up again)', skipped) else '' end;
  end loop;
  raise notice 'restored % rows; % left out; % people matched to their new accounts', total, lost, (select count(*) from wpb_ids);
end $restore$;
commit;
`;
}

if (process.argv[1]?.endsWith('restore-sql.mjs')) {
  const [src, out] = process.argv.slice(2);
  if (!src || !out) {
    console.error('usage: node scripts/backup/restore-sql.mjs <out-dir>/backup.json <restore.sql>');
    process.exit(2);
  }
  writeFileSync(out, restoreSql(JSON.parse(readFileSync(src, 'utf8'))));
  console.log(`wrote ${out}`);
}
