#!/bin/bash
# Restore drill: rebuild the database from the repo's SQL files in a throwaway local Postgres, then put an opened
# off-site backup back into it the way a move to a new Supabase project would (docs/backups.md, "Restore drill").
#
#   bash scripts/backup/drill/restore-drill.sh <opened-backup-dir> <scratch-dir> [postgres-bin-dir]
#
# Starts its own Postgres in <scratch-dir>/pg on port 54329 (local only, removed at the end). Touches nothing live.
# Ends with "drill passed", or with an error and exit code 1.
set -u -o pipefail
SRC=$1; WORK=$2; BIN=${3:-"/c/Program Files/PostgreSQL/18/bin"}
REPO=$(cd "$(dirname "$0")/../../.." && pwd)
# The setup files for a new project, in the order of docs/backups.md. payments.sql needs referrals.sql before it, and
# backup-grants.sql needs every table it opens. Add stage1-2026-12 at the end once it has been run on the live project.
FILES="schema storage role-guard reminders safety status-links plans admin personal templates ai contributions
caselaw-lock referrals payments feedback push push-cron backup-grants security-2026-12 patch-saves hardening-2026-12 hardening-2026-12b"
PSQL() { "$BIN/psql.exe" -h localhost -p 54329 -U postgres "$@"; }
mkdir -p "$WORK"; rm -rf "$WORK/pg"
"$BIN/initdb.exe" -D "$WORK/pg" -U postgres -A trust -E UTF8 --no-locale >/dev/null || exit 1
"$BIN/pg_ctl.exe" -D "$WORK/pg" -o "-p 54329 -c listen_addresses=localhost" -l "$WORK/pg.log" -w start >/dev/null || exit 1
trap '"$BIN/pg_ctl.exe" -D "$WORK/pg" -m fast stop >/dev/null; rm -rf "$WORK/pg"' EXIT
"$BIN/createdb.exe" -h localhost -p 54329 -U postgres wakeel
PSQL -d wakeel -qc 'alter database wakeel set search_path = "$user", public, extensions'
PSQL -d wakeel -q -v ON_ERROR_STOP=1 -f "$REPO/scripts/backup/drill/supabase-stubs.sql" 2>&1 | grep -v wal_level | grep -v HINT
fail=0
for f in $FILES; do
  sed -E '/create extension if not exists (pg_net|pg_cron)/Id' "$REPO/supabase/$f.sql" > "$WORK/cur.sql"
  if ! out=$(PGOPTIONS='-c client_min_messages=warning' PSQL -d wakeel -v ON_ERROR_STOP=1 -q -1 -f "$WORK/cur.sql" 2>&1); then
    echo "FAIL $f: $(echo "$out" | grep -m1 ERROR)"; fail=1
  fi
done
[ $fail = 0 ] && echo "schema: all setup files ran" || exit 1
# People sign up again: new accounts, new ids, same emails. The last one comes only after the first load.
signup() {
  node -e "const [f,who]=process.argv.slice(1);const d=JSON.parse(require('fs').readFileSync(f,'utf8'));const e=[...new Set(d.tables.members.map(m=>m.email.toLowerCase()).filter(Boolean))];console.log((who==='last'?e.slice(-1):e.slice(0,-1)).map(x=>\"insert into auth.users (email, email_confirmed_at) values ('\"+x.replace(/'/g,\"''\")+\"', now());\").join('\n'))" "$SRC/backup.json" "$1" | PSQL -d wakeel -q -v ON_ERROR_STOP=1 || exit 1
}
load() {
  PSQL -d wakeel -q -v ON_ERROR_STOP=1 -f "$WORK/restore.sql" 2>&1 | sed -E 's/^psql:[^ ]+ (NOTICE: +)?//' || { echo "FAIL: the restore file did not load"; exit 1; }
}
node "$REPO/scripts/backup/restore-sql.mjs" "$SRC/backup.json" "$WORK/restore.sql" >/dev/null || exit 1
signup others; load
echo "-- once more, after the last person signed up"
signup last; load
# Files: private folders take their owner's new id, then every document the records name must be there.
rm -rf "$WORK/files"; mkdir -p "$WORK/files"
[ -d "$SRC/files/users" ] && cp -r "$SRC/files/users" "$WORK/files/"
node "$REPO/scripts/backup/rename-private.mjs" "$WORK" "$WORK/people.csv" || exit 1
want=0; have=0
while IFS= read -r p; do
  p=${p%$'\r'}; [ -n "$p" ] || continue
  want=$((want + 1)); at=$SRC; [ "${p#users/}" = "$p" ] || at=$WORK
  [ -f "$at/files/$p" ] && have=$((have + 1))
done < <(PSQL -d wakeel -At -c "select distinct p #>> '{}' from (select data from public.chamber_data union all select data from public.chamber_billing union all select data from public.user_private_data) d, jsonb_path_query(data, '\$.**.storagePath') p")
echo "files: $have of the $want documents named in the records are in the backup"
rm -rf "$WORK/restore.sql" "$WORK/cur.sql" "$WORK/people.csv" "$WORK/files"
# Checks: ids were swapped, a restored senior sees only their chamber and can save, the activity counter moved on, and an
# operator can list and approve a payment. Everything here is undone by the exception that reports it.
checks=$(PSQL -d wakeel -At <<'SQL' 2>&1
do $$ declare u uuid; ch uuid; v bigint; seen int; own int; saved bigint; next_id bigint; here int; all_of int; pay bigint; listed int; paid boolean; begin
  select m.user_id, m.chamber_id into u, ch from public.members m where m.role = 'senior' order by m.chamber_id limit 1;
  select count(*) into own from public.members where user_id = u;
  select version into v from public.chamber_data where chamber_id = ch;
  insert into public.app_admins (user_id) values (u) on conflict do nothing;
  insert into public.payments (chamber_id, user_id, plan, months, amount_pkr, method, reference)
    values (ch, u, 'firm', 1, 1500, 'other', 'DRILL-0001') returning id into pay;
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  set local role authenticated;
  select count(*) into seen from public.chamber_data;
  perform public.save_chamber_patch(ch, 'data', '{}'::jsonb, v);
  listed := jsonb_array_length(public.admin_payments('all'));
  perform public.admin_decide_payment(pay, true);
  reset role;
  select version into saved from public.chamber_data where chamber_id = ch;
  select paid_until > now() into paid from public.chambers where id = ch;
  insert into public.chamber_activity (chamber_id, user_id, kind) values (ch, u, 'drill') returning id into next_id;
  select count(*), count(a.id) into all_of, here from public.members m left join auth.users a on a.id = m.user_id;
  raise exception 'CHECK % members_on_new_accounts=%/% senior_sees=%/% save_version=%->% new_activity_id_ok=% payments_listed=% payment_approved=%',
    case when here = all_of and seen = own and saved = v + 1 and listed > 0 and paid
          and next_id > (select coalesce(max(id), 0) from public.chamber_activity where kind <> 'drill') then 'passed' else 'FAILED' end,
    here, all_of, seen, own, v, saved, next_id > (select coalesce(max(id), 0) from public.chamber_activity where kind <> 'drill'), listed, paid;
end $$;
SQL
)
echo "$checks" | grep -E 'CHECK|ERROR' | sed -E 's/^.*(CHECK)/\1/'
if [ "$have" = "$want" ] && [[ $checks == *"CHECK passed"* ]]; then echo "drill passed"; else echo "FAIL: see above"; exit 1; fi
