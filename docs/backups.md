# Backups

Wakeel Pro keeps two kinds of backup:

| | Where | How often | Kept | Who can use it |
|---|---|---|---|---|
| **Restore points** (`supabase/safety.sql`) | inside the same Supabase database | nightly, 02:00 PKT | rolling | a senior, from Settings → Safety |
| **Off-site backup** (`scripts/backup/`) | GitHub Actions artifact, **encrypted** | nightly, 03:30 PKT | 90 days | only the operator, with the passphrase |

Restore points cover "someone deleted a case by mistake". The off-site backup covers losing the Supabase
project itself: deleted, paused, corrupted or hacked.

## One-time setup (operator)

Done on 10 Dec 2026. Kept here for a new project or a key rotation.

1. **Passphrase.** A 40-character random passphrase is a GitHub secret, `BACKUP_PASSPHRASE`. The operator's copy is
   `Documents\Wakeel Pro backup passphrase.txt` (the passphrase is the last line, under a short note) on the dev PC; keep a second copy in a password manager.
   **If it is lost, the backups can never be opened.**
2. **No service role key on GitHub.** The backup reads through the Edge Function `supabase/functions/backup-read`,
   which already holds the service role key inside Supabase and answers only reads of the backed-up tables and
   the `chamber-files` bucket. GitHub holds a separate random `BACKUP_TOKEN` that opens only that function:
   ```
   npx supabase functions deploy backup-read --no-verify-jwt --remote=<project-ref>
   npx supabase secrets set BACKUP_TOKEN=<64 hex chars> --remote=<project-ref>
   gh secret set BACKUP_TOKEN          # the same value
   ```
3. **Table access.** Run `supabase/backup-grants.sql` once in the SQL editor: this project does not give the
   service role SELECT on its tables by default, and without it the backup stops with "permission denied".
4. **Run it once by hand.** Actions → "Off-site backup" → Run workflow. It should finish green and
   list a `wakeel-pro-backup-N` artifact.
5. **Test a restore** (below) once, so you know it works before you need it.

## Why it is safe in a public repo

Artifacts of a public repo can be downloaded by any signed-in GitHub user. That's why every file is
encrypted before upload: AES-256-GCM, with a key stretched from the passphrase by scrypt. Without the
passphrase an artifact is noise. The workflow log prints only row counts and sizes, never names or contents.

## Opening a backup

1. Download the artifact zip from the workflow run, and unzip it, for example to `C:\restore\in`.
2. In the repo folder, run this in PowerShell:
   ```powershell
   $env:BACKUP_PASSPHRASE = '<your passphrase>'
   node scripts/backup/open-backup.mjs C:\restore\in C:\restore\out
   Remove-Item Env:BACKUP_PASSPHRASE
   ```
3. `C:\restore\out\backup.json` now holds every table, and `C:\restore\out\files\` every document.
   **This is unencrypted client data.** Delete `C:\restore` as soon as you are done.

## Putting data back

- **One chamber's practice data.** Find the chamber's id in `backup.json` (`tables.chambers`), then:
  ```powershell
  node scripts/backup/restore-sql.mjs C:\restore\out\backup.json C:\restore\chamber.sql <chamber id>
  ```
  Paste `chamber.sql` into the Supabase SQL editor and run it. It puts the chamber's cases and fees back as they were in
  the backup and touches nothing else. What the chamber had just before is kept as a restore point (Settings → Safety).
  Open devices pick up the change on their own. If the file is too big to paste, run it with `psql` as in step 4 below.
- **A whole new Supabase project** (the old one is gone):
  1. In the new project's SQL editor, run the setup files in this order (the same list as `FILES` in
     `scripts/backup/drill/restore-drill.sh`): `schema`, `storage`, `role-guard`, `reminders`, `safety`,
     `status-links`, `plans`, `admin`, `personal`, `templates`, `ai`, `contributions`, `caselaw-lock`,
     `referrals`, `payments`, `feedback`, `push`, `push-cron`, `backup-grants`, `security-2026-12`, `patch-saves`,
     `hardening-2026-12`, `hardening-2026-12b`. `payments` does not work without `referrals` before it. If
     `stage1-2026-12` has been run on the live project by then, run it last. Files that later ones replace stop with a
     message if they are run again: put changes in a new file.
  2. Redeploy the Edge Functions, set the secrets again, and point the site's `NEXT_PUBLIC_SUPABASE_URL` (and its key)
     at the new project. Keep "Confirm email" on in Authentication: people get their chamber back by their email.
     (Supabase's own sender allows only a few emails an hour, so connect an email service first if many must sign up.)
  3. Ask everyone to sign up again with the **same email** and to confirm it. Sign-in accounts (passwords) live in
     Supabase Auth and can't be exported. They see their chamber after step 4, so they should not make a new one.
  4. Make the restore file and run it against the new project (connection string from Project Settings → Database, the
     direct one):
     ```powershell
     node scripts/backup/restore-sql.mjs C:\restore\out\backup.json C:\restore\restore.sql
     $env:PGCLIENTENCODING = 'UTF8'
     psql "<connection string>" -v ON_ERROR_STOP=1 -f C:\restore\restore.sql
     ```
     It matches each person to their new account by email and swaps their id everywhere, inside cases and
     tasks too. It loads with the live-use checks off but every link between tables checked, keeps the original ids
     and moves id counters on, all in one transaction. It prints how many rows came back, and how many it left out
     because that person hasn't signed up again. It also writes `C:\restore\people.csv`, the old and new ids.
  5. Private files (private cases, Law Books) are in folders named after the person's old id. Rename them, then upload
     the folders in `out/files/` to the `chamber-files` bucket as they are:
     ```powershell
     node scripts/backup/rename-private.mjs C:\restore\out C:\restore\people.csv
     ```
     It says how many folders belong to people who have not signed up again: leave those out for now.
  6. **When more people have signed up**, run the `psql` line and step 5 again with the same files, and upload the newly
     renamed folders. It adds only what was left out for them. Work done since, and people the chamber removed since,
     stay as they are.
  7. Keep the opened backup until everyone is back and a private file has been opened on the new project. Then delete it.

## Checks

- **Every night**, once the backup has been kept, `scripts/backup/check-backup.mjs` opens it with the
  passphrase and checks it is whole: every chamber has its data and billing rows, every member's chamber is there,
  every document was copied and opens. If not, the run fails and GitHub emails the owner. The backup of that night is
  still there, with whatever could be copied; the log says how many documents are missing and why.
- Documents that have not changed are taken from the last backup, not downloaded from Supabase again, so the backup
  does not use up the project's monthly traffic. Every backup still holds every document.
- **Every three months, a restore drill.** It rebuilds the whole database from the repo's SQL files in a
  throwaway Postgres on your own PC, puts a backup back the way a move to a new project would (everyone on new
  accounts, one of them late), and checks that a senior sees only their own chamber and can save, that an operator can
  list and approve a payment, and that every document the records name is there. Nothing live is touched.
  ```powershell
  bash scripts/backup/drill/restore-drill.sh C:\restore\out C:\restore\drill
  ```
  Needs PostgreSQL installed (default `C:\Program Files\PostgreSQL\18\bin`; pass another folder as the third
  argument). It ends with "drill passed" or "FAIL". Delete `C:\restore` afterwards. Until `referrals.sql` is live, the
  rebuilt database has its two tables and two columns more than the live one.

  **Last drill, 11 Dec 2026:** backup #16 opened. All 22 setup files rebuilt a schema identical to live (162 of 162
  columns), and every chamber's data, billing, members and private settings matched live exactly. All 32 rows came
  back with all 5 people on new accounts, and a restored senior could read and save. There were no documents stored
  yet, so file restore is still untested: repeat the drill once lawyers upload documents. That backup did not hold the
  business tables yet, and the restore file could not load them until it was corrected on 26 Dec 2026: repeat the drill
  now, on a current backup.

## Limits

- Files over the cap (`BACKUP_MAX_FILE_MB`, default 3000 MB in total) are listed in the backup but not copied, and the
  run fails until the cap is raised.
- Not backed up: the `library-uploads` bucket (statutes and judgments sent in for the library; the review
  record is backed up), phone push subscriptions (phones subscribe again), AI answer cache, usage and error logs.
- The business tables (`payments`, `billing_settings`, `app_admins`, `ai_credits`, `shared_templates`,
  `library_submissions`, `feedback`) are copied since 11 Dec 2026 (`backup-grants.sql` re-run, `backup-read` v6).
  `referral_codes` and `referral_credits` are copied once `referrals.sql` is live and after it `backup-grants.sql` has
  been re-run and `backup-read` redeployed. Until then the log says they were skipped.
- GitHub keeps artifacts for at most 90 days. If you want older copies, download one each month to your own drive.
