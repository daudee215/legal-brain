# Backups

Wakeel Pro keeps two kinds of backup:

| | Where | How often | Kept | Who can use it |
|---|---|---|---|---|
| **Restore points** (`supabase/safety.sql`) | inside the same Supabase database | nightly, 02:00 PKT | rolling | a senior, from Settings → Safety |
| **Off-site backup** (`scripts/backup/`) | GitHub Actions artifact, **encrypted** | nightly, 03:30 PKT | 90 days | only the operator, with the passphrase |

Restore points cover "someone deleted a case by mistake". The off-site backup covers losing the Supabase
project itself: deleted, paused, corrupted or hacked.

## One-time setup (operator)

1. **Make a passphrase.** Use a password manager to generate one with at least 30 random characters.
   Save it there as "Wakeel Pro backup passphrase". **If you lose it, the backups can never be opened.**
2. **Copy the service role key.** In the Supabase dashboard, go to Project Settings → API → `service_role` and copy it.
   It can read everything, so it only ever goes into GitHub secrets, never into the code or a chat.
3. **Add both to GitHub.** In the repo, go to Settings → Secrets and variables → Actions → New repository secret:
   - `SUPABASE_SERVICE_ROLE_KEY`: the key from step 2
   - `BACKUP_PASSPHRASE`: the passphrase from step 1

   `NEXT_PUBLIC_SUPABASE_URL` is already a repository variable (the deploy uses it).
4. **Run it once by hand.** Go to Actions → "Off-site backup" → Run workflow. It should finish green and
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
