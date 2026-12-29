# Wakeel Pro: 10-month upgrade (Dec 2026 – Sep 2027)

Written 10 Dec 2026, with Daud in Pakistan. Goal: go from "Arooj's tool" to a product lawyers pay for.
Order follows what paying lawyers need first: their data is safe, their courts are covered, they can pay, and it
saves them time every day.

## Month 1 (Dec): safety and Pakistan-only data
- [x] Off-site backup actually runs (read-only `backup-read` function, passphrase saved); restore tested 10 Dec.
- [x] Lahore HC judgments: bulk import from data.lhc.gov.pk (199 → 1,401 on 10 Dec; the rest downloading).
- [x] Lahore HC cause lists (4 seats), daily from this PC as the `pakistan` GitHub runner (live 10 Dec).
- [x] Punjab Code statutes, run from Pakistan (748 laws).
- [x] Key statutes in full official text, every section (Arooj's request, 10 Dec).
- [x] Merge the waiting weekly judgment refresh PR.
- [ ] AI Assistant switched on (needs the AI key as a Supabase secret).

## Month 2 (Jan): pilots
- [ ] Onboard Arooj's chamber plus 3–5 pilot lawyers (Lahore, Islamabad, Peshawar, Karachi). Weekly feedback call.
- [x] In-app "report a problem / suggest" button feeding the admin page (live 10 Dec).
- [x] Usage numbers on the admin page (active users, cases and hearings per chamber; already there).

## Month 3 (Feb): getting paid
- [ ] Business registration: NTN (FBR IRIS), bank account in the business name.
- [x] Manual payments first (built 10 Dec; prices still to be set): bank transfer / Easypaisa / JazzCash to the business account, upload receipt,
      admin approves, plan switches on. Works before any merchant API.
- [ ] Then JazzCash / Easypaisa merchant checkout once the merchant accounts are approved.
- [ ] Invoices with NTN; "buy more AI credits".

## Month 4 (Mar): storage that scales
- [~] Split the one-record-per-chamber store into tables (cases, hearings, clients, fees…) before selling the
      Firm plan widely. Migration with the backup as the safety net; old format kept readable for one release.
      11 Dec, measured first: live chambers are 17 KB at most; a case is about 600 bytes now and perhaps 1.5 KB
      with years of hearings, so a 3,000-case firm would upload about 5 MB on every save. Step 1 built: saves send
      only what changed (supabase/patch-saves.sql, src/lib/cloud/patch.ts), the record stays as it is so backups,
      reminders and status links are untouched; older servers get whole saves. Live 11 Dec; 250 of 250 random edits
      rebuilt identically on the live database (scripts/patch-parity.mjs). Still to do: downloads (another
      member's save re-reads the whole half) and real tables.
- [ ] Supabase Pro (daily database backups, no pausing).

## Month 5 (Apr): reminders where lawyers actually look
- [x] Hearing reminders as free phone notifications (Web Push), the evening before and that morning, even with the app closed: live since 11 Dec (docs/push-reminders.md). Android and computers directly; iPhone after Add to Home Screen. Messages name no client or case.
- [ ] Also on WhatsApp (WhatsApp Business API) and SMS fallback, the night before and morning of.
- [~] Client-facing hearing updates the lawyer can switch on per client. 11 Dec: each client has a message language (English then Urdu, Urdu only, English only) used by the night-before reminder and the after-hearing update, with Urdu dates, times and outcomes. Sending is still one tap per client in WhatsApp; automatic sending needs the WhatsApp Business API.

## Month 6 (May): more courts
- [x] Supreme Court cause lists (11 Dec): the court moved to scp.gov.pk, which publishes weekly and supplementary lists as PDFs and allows bots in robots.txt. It refuses GitHub's servers abroad, so the Pakistan runner fetches them: Islamabad and the Lahore Branch Registry, about 80–180 cases a day.
- [ ] Balochistan HC cause lists: the PDFs are public at bhc.gov.pk/media/causelists/…, but robots.txt says `Disallow: /media/`, so we don't fetch them automatically. Options: ask the court's IT branch for permission, or let a lawyer open the day's PDF in the app and match it (manual import already works).
- [x] Punjab district courts: help the lawyer import their own district cause list (the public form has a CAPTCHA).
      11 Dec: all 36 Punjab sessions divisions added as courts (names as dsj.punjab.gov.pk lists them), court pickers
      grouped under headings, and the Cause List page shows step-by-step help with a link and a Paste button when the
      lawyer has Punjab district cases. The check question stays with the lawyer; we never answer it automatically.
- [~] Case-status lookup: Lahore HC cases link straight to the court's last-hearing record for their number (10 Dec); Sindh HC cases to cases.shc.gov.pk's search for the number and year, with last hearing and next date (11 Dec). IHC uses hidden form calls (no plain link); Peshawar HC has no public search by case number. Auto-filling the next date would need fetching from Pakistan.

## Month 7 (Jun): Urdu
- [~] Full Urdu interface (RTL), switchable per user. Urdu drafts. 11 Dec: the pages used every day are fully Urdu: Today, Cases, a case's page, Add case, Daily Cause List, Diary, Tasks and Limitation deadlines, plus every page's section label. Later the same day: Clients and the conflict check, Data & Backup with the Excel import and cloud cards, Case Law and the Precedents bank too. Dates and times on screen are Urdu too ("11 دسمبر 2026، صبح 9:00"); PDFs, file names and WhatsApp messages keep English dates. Also the Record outcome dialog and News. Still English: the sign-in, sign-up and public pages, the owner-only Admin page, and parts of the judgment reader, a law's page, the Paper Book, the drafting editor and the search box.

## Month 8 (Jul): research depth
- [x] Full-text search inside judgments (11 Dec): a word index of all 15,792 judgments (public/search/fulltext, 23 MB in 512 pieces of ~20 kB; `npm run fulltext`, rebuilt by the weekly refresh). A search downloads only the pieces it needs, works with the court / year / subject / statute filters, shows how often each word appears, and opening a judgment highlights the rarest word. No text is in the index, so locked judgments stay locked.
- [x] Each judgment shows the cases it cites and the later cases that cite it (10 Dec).
- [ ] AI answers grounded in our judgments, always with links.

## Month 9 (Aug): phone
- [x] Installable phone app polish: camera scan straight into a case (Scan button on each case, with OCR of the next date) was already there; 11 Dec: the offline worker saves Dashboard, Today, Cases, a case, Cause List, Diary, Deadlines and Clients with their files when it installs, so they open offline even if never visited online.
- [~] Play Store listing (trusted web activity). 11 Dec: app built and signed (android-release/wakeelpro-1.0.0-1.aab,
      not in git), listing text in English and Urdu, Data safety answers and pictures in docs/play-store.md and
      docs/play-store/. Waiting on a Google Play developer account (owner).

## Month 10 (Sep): grow
- [~] Referral credits (a lawyer who brings a lawyer gets a free month). 11 Dec: built (supabase/referrals.sql,
      Chamber page card for seniors, link wakeelpropk.com/signup/?ref=CODE). The month is given when the referred
      chamber's first payment is approved, so fake sign-ups earn nothing; the admin payment list says when approving
      will give a free month. Live once referrals.sql and then payments.sql are run, or referrals.sql alone once
      stage1-2026-12.sql has been run.
- [ ] Bar association demos; landing page with real pilot testimonials (with permission).
- [~] Security review and a restore drill from the off-site backup. 11 Dec: review done (docs/security-review-2026-12.md); four fixes, all live on 11 Dec. The restore drill was done 10 Dec.

## Needs Daud / Arooj, not code
- Business registration and NTN; merchant accounts; Supabase Pro; GitHub Pro (then make the repo private).
- Arooj's review of legal wording, her own standard drafts, and pilot lawyer introductions.
- Bar Council advertising rules check on the landing page.
