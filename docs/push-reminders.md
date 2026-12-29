# Hearing reminders on the phone (Web Push)

Lawyers get a phone notification **the evening before** a hearing day (8 pm by default) and **that morning**
(7 am by default), even when Wakeel Pro is closed. It is free: no WhatsApp Business account and no SMS.

- Android (Chrome, Edge, Firefox) and computers: switch on from **Account → Hearing reminders on this phone**.
- iPhone / iPad (iOS 16.4 or later): first Share → *Add to Home Screen*, open Wakeel Pro from that icon, then switch on.
- Each phone is switched on separately; a person can choose their own evening and morning hours.
- The message names **no client and no case**: only the day, how many hearings and which courts ("Mon 14 Dec:
  3 hearings", then "LHC ×2 · SHC"), because phones show notifications on the lock screen.

## How it works

| Piece | File | What it does |
| --- | --- | --- |
| Table | `supabase/push.sql` | `push_subscriptions`: one row per phone. Each person sees and changes only their own rows; rows are added only through `push_register()`. |
| Sender | `supabase/functions/push-reminders/index.ts` | Reads the phones, each person's chamber cases (`chamber_data`) and private cases (`user_private_data`), and sends what is due. Also sends a test message to the caller's own phones. |
| Logic | `supabase/functions/_shared/pushPlan.ts` | Who gets what and when. Pure functions, unit-tested (`tests/unit/pushPlan.test.ts`). |
| Encryption | `supabase/functions/_shared/webpush.ts` | RFC 8291 encryption and RFC 8292 VAPID with WebCrypto only. Checked byte for byte against the RFC's example (`tests/unit/webpush.test.ts`). |
| Schedule | `supabase/push-cron.sql`, `scripts/push/schedule.mjs` | pg_cron calls the sender at :07 and :37 every hour. A late or skipped run is made up by the next; `sent` stops repeats. |
| Phone | `public/sw.js`, `src/lib/push.ts`, `src/components/reminders/PhoneReminders.tsx` | Subscribe, show the notification, open the cause list or Today when it is tapped. |

The service key never leaves Supabase. The scheduler authenticates with its own `PUSH_CRON_TOKEN`.

A phone the push service refuses for a moment is tried again at the next run. Failures go on the Admin page's error
list. Once `stage1-2026-12.sql` is applied, the database adds a line there (and emails the operators, when email is set
up) if there has been no good run for two hours: job `push-watch`, every hour at :22.

## Setup (operator, once)

1. Keys (already made 11 Dec 2026; the file is outside the repo, never commit it):
   `node scripts/push/make-keys.mjs C:/Users/Daud/.wakeel-push-keys.json`
   The public key is in `src/lib/push.ts` (`VAPID_PUBLIC_KEY`). Making new keys later switches off every phone.
2. Database: run `supabase/push.sql`, and re-run `supabase/backup-grants.sql` (gives the service role read access
   to `user_private_data`, which the sender and the backup both need).
3. Secrets: `npx supabase secrets set PUSH_CRON_TOKEN=… VAPID_PUBLIC_KEY=… VAPID_PRIVATE_KEY=… --project-ref <ref>`
   (values from the key file).
4. Deploy: `npx supabase functions deploy push-reminders --no-verify-jwt --project-ref <ref>`
5. Schedule: `node scripts/push/schedule.mjs C:/Users/Daud/.wakeel-push-keys.json <ref>`
6. Check: switch reminders on in Account on a phone and press **Send a test**.

Steps 1–5 were done on the live project on 11 Dec 2026 (job `push-reminders`, `7,37 * * * *`). Until they are done
anywhere else, the Account card says reminders "will be available soon".

## Turning it off

`select cron.unschedule('push-reminders');` stops all reminders. Once `stage1-2026-12.sql` is applied, also run
`select cron.unschedule('push-watch');`, or it will report them as stopped. A person turns their own phone off in Account.
