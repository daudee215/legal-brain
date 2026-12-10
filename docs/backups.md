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
   `DocumentsWakeel Pro backup passphrase.txt` on the dev PC; keep a second copy in a password manager.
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
   **This is unencrypted client data.** Delete the `out` folder as soon as you are done.

## Putting data back

- **One chamber's practice data.** In `backup.json`, find the chamber's row under `tables.chamber_data`
  (and `tables.chamber_billing`). In the Supabase SQL editor, run:
  ```sql
  update public.chamber_data set data = '<paste the "data" object>'::jsonb, version = version + 1, updated_at = now()
  where chamber_id = '<chamber id>';
  ```
  Open devices pick up the change on their own.
- **A whole new Supabase project.** Run the SQL files in this order: `schema.sql`, `plans.sql`, `storage.sql`,
  `role-guard.sql`, `status-links.sql`, `safety.sql`, `reminders.sql`, `admin.sql`, `personal.sql`. Then insert the rows from
  `backup.json`, starting with `chambers`, then `members`, then the rest. Then upload the files from
  `out/files/` to the `chamber-files` bucket at the same paths.
  - Sign-in accounts (passwords) live in Supabase Auth and can't be exported. Each person signs up again
    with the same email.
  - Then fix `members.user_id` to point at their new user id (`select id, email from auth.users`).

## Limits

- Files over the cap (`BACKUP_MAX_FILE_MB`, default 3000 MB in total) are listed in the backup but not copied.
  The log shows how many were skipped.
- GitHub keeps artifacts for at most 90 days. If you want older copies, download one each month to your own drive.
