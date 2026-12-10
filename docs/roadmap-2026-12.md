# Wakeel Pro: 10-month upgrade (Dec 2026 – Sep 2027)

Written 10 Dec 2026, with Daud in Pakistan. Goal: go from "Arooj's tool" to a product lawyers pay for.
Order follows what paying lawyers need first: their data is safe, their courts are covered, they can pay, and it
saves them time every day.

## Month 1 (Dec): safety and Pakistan-only data
- [x] Off-site backup actually runs (read-only `backup-read` function, passphrase saved). Needs `backup-grants.sql` run once.
- [ ] Lahore HC judgments: bulk import from data.lhc.gov.pk (only 199 today). The site was down on 10 Dec; retry.
- [ ] Lahore HC cause lists (4 seats): adapter exists, never run. This PC as the `pakistan` GitHub runner.
- [ ] Punjab Code statutes, run from Pakistan (GitHub's servers can't reach it).
- [ ] Merge the waiting weekly judgment refresh PR.
- [ ] AI Assistant switched on (needs the AI key as a Supabase secret).

## Month 2 (Jan): pilots
- [ ] Onboard Arooj's chamber plus 3–5 pilot lawyers (Lahore, Islamabad, Peshawar, Karachi). Weekly feedback call.
- [ ] In-app "report a problem / suggest" button feeding the admin page.
- [ ] Usage numbers on the admin page (active chambers, cases, hearings added) with no tracking of content.

## Month 3 (Feb): getting paid
- [ ] Business registration: NTN (FBR IRIS), bank account in the business name.
- [ ] Manual payments first: bank transfer / Easypaisa / JazzCash to the business account, upload receipt,
      admin approves, plan switches on. Works before any merchant API.
- [ ] Then JazzCash / Easypaisa merchant checkout once the merchant accounts are approved.
- [ ] Invoices with NTN; "buy more AI credits".

## Month 4 (Mar): storage that scales
- [ ] Split the one-record-per-chamber store into tables (cases, hearings, clients, fees…) before selling the
      Firm plan widely. Migration with the backup as the safety net; old format kept readable for one release.
- [ ] Supabase Pro (daily database backups, no pausing).

## Month 5 (Apr): reminders where lawyers actually look
- [ ] Hearing reminders on WhatsApp (WhatsApp Business API) and SMS fallback, the night before and morning of.
- [ ] Client-facing hearing updates the lawyer can switch on per client.

## Month 6 (May): more courts
- [ ] Supreme Court and Balochistan HC cause lists (both sites refuse bots from abroad; try from Pakistan).
- [ ] Punjab district courts: help the lawyer import their own district cause list (the public form has a CAPTCHA).
- [ ] Case-status lookup by case number for IHC / PHC / SHC, auto-filling the next date.

## Month 7 (Jun): Urdu
- [ ] Full Urdu interface (RTL), switchable per user. Urdu drafts.

## Month 8 (Jul): research depth
- [ ] Full-text search inside judgments (not just titles and summaries), with court / year / statute filters.
- [ ] Each judgment shows the cases it cites and the later cases that cite it.
- [ ] AI answers grounded in our judgments, always with links.

## Month 9 (Aug): phone
- [ ] Installable phone app polish (offline today page, camera scan of documents straight into a case).
- [ ] Play Store listing (trusted web activity).

## Month 10 (Sep): grow
- [ ] Referral credits (a lawyer who brings a lawyer gets a free month).
- [ ] Bar association demos; landing page with real pilot testimonials (with permission).
- [ ] Security review and a restore drill from the off-site backup.

## Needs Daud / Arooj, not code
- Business registration and NTN; merchant accounts; Supabase Pro; GitHub Pro (then make the repo private).
- Arooj's review of legal wording, her own standard drafts, and pilot lawyer introductions.
- Bar Council advertising rules check on the landing page.
