#!/bin/bash
# Restore drill: rebuild the database from the repo's SQL files in a throwaway local Postgres, then put an opened
# off-site backup back into it the way a move to a new Supabase project would (docs/backups.md, "Restore drill").
#
#   bash scripts/backup/drill/restore-drill.sh <opened-backup-dir> <scratch-dir> [postgres-bin-dir]
#
# Starts its own Postgres in <scratch-dir>/pg on port 54329 (local only, removed at the end). Touches nothing live.
set -u
SRC=$1; WORK=$2; BIN=${3:-"/c/Program Files/PostgreSQL/18/bin"}
REPO=$(cd "$(dirname "$0")/../../.." && pwd)
# Every live setup file, in the order they were first run. referrals.sql is left out until it goes live.
FILES="schema storage role-guard reminders safety status-links plans admin personal templates ai contributions
caselaw-lock backup-grants payments feedback push push-cron security-2026-12 patch-saves hardening-2026-12 hardening-2026-12b"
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
# Everyone signs up again: new accounts, new ids, same emails.
node -e "const d=JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'));const e=[...new Set(d.tables.members.map(m=>m.email).filter(Boolean))];console.log(e.map(x=>\"insert into auth.users (email) values ('\"+x.replace(/'/g,\"''\")+\"');\").join('\n'))" "$SRC/backup.json" | PSQL -d wakeel -q
node "$REPO/scripts/backup/restore-sql.mjs" "$SRC/backup.json" "$WORK/restore.sql" >/dev/null
PSQL -d wakeel -q -f "$WORK/restore.sql" 2>&1 | sed -E 's/^psql:[^ ]+ (NOTICE: +)?//'
rm -f "$WORK/restore.sql" "$WORK/cur.sql"
# Checks: ids were swapped, a restored senior sees only their chamber and can save, and the activity counter moved on.
PSQL -d wakeel -At <<'SQL' 2>&1 | grep -oE 'CHECK.*'
do $$ declare u uuid; ch uuid; v bigint; seen int; saved bigint; next_id bigint; begin
  select m.user_id, m.chamber_id into u, ch from public.members m where m.role = 'senior' order by m.chamber_id limit 1;
  select version into v from public.chamber_data where chamber_id = ch;
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  set local role authenticated;
  select count(*) into seen from public.chamber_data;
  perform public.save_chamber_patch(ch, 'data', '{}'::jsonb, v);
  reset role;
  select version into saved from public.chamber_data where chamber_id = ch;
  insert into public.chamber_activity (chamber_id, user_id, kind) values (ch, u, 'drill') returning id into next_id;
  raise exception 'CHECK members_on_new_accounts=%/% senior_sees=% save_version=%->% new_activity_id_ok=%',
    (select count(*) from public.members m join auth.users a on a.id = m.user_id), (select count(*) from public.members),
    seen, v, saved, next_id > (select coalesce(max(id), 0) from public.chamber_activity where kind <> 'drill');
end $$;
SQL
