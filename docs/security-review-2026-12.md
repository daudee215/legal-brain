# Security review, 11 December 2026

A review of who can read and change what on the live project (legal-brain), done with read-only queries
against the database and by reading the Edge Functions. Roadmap Month 10, done early.

## What was checked, and holds

- **Signed-out visitors** have no access to any table. They can call only four functions: the client status
  page (a 43-character random token, revocable, expiring), the invite preview (96-bit random codes), error
  reporting (capped at 300 an hour for everyone signed out) and the price list.
- **Row security** is on for every table. Chamber data is readable only by its members; fees and expenses,
  restore points and the activity log only by seniors; private cases, private notes and phones only by their
  owner. Chamber data is written only through `save_chamber_doc`, which checks the member's role.
- **Database functions** that run with owner rights all pin `search_path`, so none can be hijacked by a
  look-alike table or function.
- **Files**: chamber files need membership, the billing folder is seniors only, each person's private folder is
  theirs alone. Library uploads are forced to "pending" and to the uploader's own folder by a database guard.
- **Edge Functions**: the backup window and the reminder scheduler compare their tokens in constant time; the
  backup window allows only exact read paths; the AI assistant and case-law key check the signed-in user.
  The service key never leaves Supabase.

## Fixed

| # | Finding | Risk | Fix |
| --- | --- | --- | --- |
| 1 | A senior could change any column of their chamber through the API, including `paid_until`. | High: a paid plan without paying, once payments are required. Also `created_by` and `id`. | `supabase/security-2026-12.sql`: seniors may update only `name` and `plan`. |
| 2 | A senior could rewrite any column of a member row (`user_id`, `chamber_id`). | Medium: odd states, someone added without an invite. | Same file: only `role` and `name`. |
| 3 | A senior could mark invites used or change their chamber. | Low. | Same file: only `note` and `expires_at`. |
| 4 | Phone reminders (built today) would send to any https address a signed-in user registered, and "Send a test" has no limit. | Medium: our server could be used to hit another site repeatedly. | Only the browsers' push services are accepted (Google, Mozilla, Apple, Microsoft): checked in `push_register` and again by the sender, which deletes any other row. |

## Noted, not changed

- Any member could delete or replace a chamber file at storage level. Fixed in supabase/storage.sql
  (can_change_file): adding, replacing or deleting a chamber file now needs the "Upload documents" right, checked
  with the same role_allows rule as saves; opening one still needs only membership. Live once storage.sql is re-run.
- A senior can change the chamber's plan freely (subject to seats). When payments are required, decide whether
  a plan change while paid should need a new payment.
- Supabase Auth settings (leaked-password protection, email confirmation) are in the dashboard; check them when
  moving to Supabase Pro.

## Applied on the live project (11 Dec 2026)

All three steps below were done and checked: seniors can now update only chambers (name, plan), members (role,
name) and invites (note, expires_at); `push_register` refuses non-push addresses; the sender was redeployed.

## Steps (for another project)

1. Run `supabase/security-2026-12.sql`.
2. Re-run `supabase/push.sql` (replaces `push_register` with the checked version; the table and its rows stay).
3. Redeploy `push-reminders`.
