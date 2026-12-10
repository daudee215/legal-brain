# Arooj's requests: the plan (checked against her exact words, 29 Nov 2026)

Source: Arooj's WhatsApp messages from 09:55 to 10:26 on 29 Nov, which ended with "abhi ke liye yehi hai", plus her screenshots of the Law Books page, the Paper Book page and the Fees card.
Rule for every item: do what she asked. Where the law or the code forces a change, say so plainly.

## Her messages of 10 Dec 2026 (21:09–21:11)
- "all the key statues pdfs need to have all sections (rn only limited are shown)": **done 10 Dec** (6cdfced). Constitution, CrPC, PPC, CPC (every Order of the First Schedule), Qanun-e-Shahadat, Limitation Act (with its table of periods) and Family Courts Act show their full official text from the Pakistan Code PDFs, searchable; links like #s-497 open a section. Punjab Rented Premises Act still shows summaries (its official page has no PDF).
- "pls see if legal drafts from [paklegaldatabase.com] can transfer to our [site] … and case laws wagera from [pakistanlawsite.com]": **no, same answer as item 12.** Both are private commercial publishers behind logins. Their drafts, and the PLD/SCMR/CLC/YLR reports pakistanlawsite.com sells, are their copyright. We use the courts' own websites (now 1,401 Lahore judgments, ~8,500 more downloading) and official government codes. Drafts: her own standard drafts become templates.

## Done 10 Dec
- Lahore HC: 1,401 judgments live (was 199); cause lists for all four seats refresh daily from Daud's PC (GitHub runner "pakistan-daud-pc").
- Punjab Code: 748 Punjab laws in the index.
- Payments (Easypaisa / JazzCash / bank + transaction ID, operator approves) live; prices still to be set on /app/admin/.
- Off-site backup works (first one 10 Dec, restore tested).

## Already done (her requests of Thursday 26 Nov, all live)
- Deadlines and Tasks are one page on every plan.
- The landing-page footer has a contact email.
- Signup asks for "Your position".
- Solo plan: no Chamber bar, no Munshi Mode; it uses "Your Studio" and "Your logo", without the chamber profile or access-rights tabs.
- Seats: Chamber 3, Firm 10, with the owner counted. Each organisation's data is separate. Upgrading keeps all data.
- Settings tab with Studio and Data & Backup. The Tools tab was removed: its calculator moved to Deadlines and its monthly report to Dashboard.
- Landing page: statutes first, "Who we serve", "Law Books Library", Limitation card removed.
- Privacy Policy and Terms (English and Urdu) are live (Phase A, 28 Nov).
- Case Law has real judgments from the courts' own websites: SC, SHC, IHC, PHC, LHC (about 6,100).

## Done in week 1 (29 Nov, commits 48940c5 to 938c3db)
- A1 Demo removed: no invented clients, judgments or news. A device that isn't signed in starts as its own empty practice. News and the AI Assistant say "coming soon". The 8 statute summaries carry an official-text notice.
- A2 Everything a user adds can be edited: cases, clients, hearings, tasks, countdowns, diary, documents, books, fees, payments and expenses.
- A3 Paper Book is a tab inside Documents. A4 private bookmarks on judgments. A5 the Fees card can be hidden.
- A6 The landing page leads with "Save fees. Save time." and claims nothing the app can't do.
- D legal and trust:
  - /cookies/ and /refunds/ pages;
  - Terms: no-scraping and copyright takedown clauses;
  - a required consent box at signup;
  - fonts, photos and OCR self-hosted (no page contacts another website);
  - WCAG 2.1 AA automated check passes on 12 pages, and keyboard-only signup is tested.
- **Still to run in Supabase:** `supabase/personal.sql`. Until then bookmarks and hidden cards stay on each device.

## Done 30 Nov
- 14 Library uploads that earn credits (d7bb661): users upload judgments, laws and free books as PDFs; duplicates refused; admin approves in /app/admin/ (copyright check); approval publishes to everyone and gives bonus AI credits (judgment 5, law 10, book 20). supabase/contributions.sql run.
- 15 Copy protection (17bb277): judgment texts locked on the site, readable only signed in, 300 a day per person. Repo still public: make it private after GitHub Pro.
- Weekly judgment refresh PR #1 merged (51 new SHC judgments).

---

## Corrections after a second check

1. **"Remove all demo data… only authentic files and data" means everything, including demo mode.** My first plan kept a labelled demo; that was wrong.
   Her Fees screenshot is itself demo data: "Pak Agro Industries", "Haji Abdul Ghafoor" and "Nadia Hussain" are invented clients. The code check also found invented content that even *real signed-in accounts* see today:
   - 10 invented "(illustrative)" judgments: the "Demo examples" tab, the command palette, and notifications such as "New SC judgment on bail…".
   - 6 invented "Demo News" items on the News page.
   - Statute pages show *our own short summaries*, not the official text (seed.ts says so).
   - The AI Assistant gives canned demo answers.
   - The landing page has 6 "Explore / Try the live demo" links.
2. **"When adding data they should have the option if they want to share it with chamber or no" needs real privacy, not just a screen filter.**
   Today all of a chamber's practice data is one shared record that every member can read. "Not shared" items must live in a separate per-user store that the database itself locks to that person. The same storage fix covers her private Law Books shelf, which has the same gap.
3. **"Add a cookie policy… add a refund policy" means two real pages now,** not a paragraph and not "later". The refund page can honestly say there are no paid plans yet and set out the terms that will apply.

---

## The full list

### A. Content and trust (week 1)

| # | Her words | What we do |
|---|---|---|
| 1 | "remove all demo data… only authentic files and data" | **Demo mode:** delete it. The app opens only for signed-in users, and the six landing-page demo links become "Sign up free".<br>**Seed data:** delete the invented judgments, news, clients, cases and members.<br>**News:** show only real items with a source link, or hide the News page until a real feed exists.<br>**Statutes:** show the official text from the Pakistan Code, or a link to it, with no invented summaries.<br>**AI Assistant:** hide it until it is real (see 9).<br>**Tests:** about 150 Playwright tests use demo mode and will be rewritten to use a test account. |
| 2 | "make any data user adds like client info or case info make it editable" | Add an **Edit** button to everything a user adds. Today only Precedents has one. Cases, clients, hearings, tasks, deadlines, documents (rename and folder), books, fees and payments, and diary entries all get it. Every edit goes into the activity log. |
| 3 | "this paper book tab, merge it with documents tab" | The paper-book builder becomes a tab inside Documents. Paper Book leaves the sidebar, and the old link redirects. |
| 4 | "case laws need to have a bookmark option" | A bookmark star on every judgment, plus a "Bookmarked" filter in Case Law. Bookmarks are private to each user. |
| 5 | "make this tab hide able" (the Fees card) | A hide/show button on the Fees card. The choice is remembered per user, and hidden is the default on shared screens. Kept simple, as she asked: no other settings. |
| 6 | "use save fees and save time as usp… simple easy to understand ways in already existing data" | Rewrite the hero line and add short "saves you fees / saves you time" lines to the existing feature cards. Use only true claims (free court judgments, cause lists, reminders, fee tracking) with no made-up numbers. |
| 7 | Legal checklist (her 10:09 message) | See section D. |

### B. Chamber and firm (week 2)

| # | Her words | What we do |
|---|---|---|
| 8 | "today tab should have option for viewing your schedule separetly and chambers and firms shared schedule separetly… when adding data they should have the option if they want to share it with chamber or no… dont over complicate" | **Today tab:** two buttons, **My schedule** and **Chamber schedule**.<br>**Every add form:** a single "Share with chamber" switch, on by default so nothing changes for the chamber unless chosen.<br>**Storage:** private items are kept in the per-user store, so other members cannot read them even technically.<br>**Solo plan:** never shows any of this. |

### C. Research library (weeks 2–3)

| # | Her words | What we do |
|---|---|---|
| 9 | "all the case laws that are uploaded rn, extract the precedents from them to show under the precedents tab" | A script reads all about 6,100 judgments and finds every case each one cites (PLD/SCMR/CLC/YLR… and "relied on / followed / distinguished"). Precedents then shows the most-cited cases, each with the list of our judgments that cite it, plus each user's own saved precedents. We store only the citation and the link. |
| 10 | "add to laws and statues tab from other websites" | Add the provincial codes from the official sites (Punjab, Sindh, KP, Balochistan) and keep the federal Pakistan Code current. Use government sources only. |
| 11 | "paklegaldatabase.com/case-status… all courts… cause list data" | Use that page only as a list of the courts' official websites, and add one fetcher per court: Supreme Court, Balochistan HC, the remaining district courts. Lahore and Punjab are **blocked until the Pakistan server is bought**; this is your step. |
| 12 | "pls see if legal drafts can be taken from paklegaldatabase.com" | **Checked: no.** It is a commercial site (logins, its own AI), and its drafts and summaries are its own copyrighted work. Instead:<br>(a) Arooj sends her own standard drafts and I turn them into fill-in templates;<br>(b) official court and government forms;<br>(c) the 'Drafting' templates we already have get her review as a lawyer before they are kept. |
| 13 | "law books is a library of books (uploaded by us for all users to access) also can upload all available books online here" | A shared **Library** for everyone, filled by us with books that are legal to share: bare acts, government publications, Law Commission reports, old public-domain books, and openly licensed material. Each user's **private shelf** stays for books they own.<br>**Copyrighted books and law reports (PLD, SCMR, textbooks) cannot go in the shared library.** That is the main lawsuit risk she wants to avoid. |
| 14 | "upload books/case laws/statues by user… (that doesnt already exist in our data) to public library they earn credits" | Upload → automatic duplicate check → **admin approval** (copyright check) → published → credits awarded. Plus a "report a copyright problem" link and a takedown clause in the Terms. Needs the credits system (15). |
| 15 | "all the data we add on to our website, it shouldnt be steal able by other websites" | Practice data is already private behind sign-in. For the public library:<br>• judgments and statutes load only for signed-in users, with a rate limit;<br>• no single downloadable index;<br>• robots.txt blocks scraper and AI bots;<br>• a "no copying or scraping" clause in the Terms.<br>Honest limit: judgments are public records, and nothing published can be made 100% copy-proof. |

### D. Legal checklist (week 1, alongside A)

Her list, item by item:

| Item | Status → action |
|---|---|
| Privacy policy | ✅ Live. Update it for the new items (credits, uploads, private sharing). |
| Terms and conditions | ✅ Live. Add uploads, copyright takedown, no scraping, and AI credits. |
| Cookie policy | ➕ New page at /cookies/. The site sets no cookies; it uses only the storage it needs to run (sign-in, settings, offline data). |
| Do we need cookie consent? | **No banner needed.** There is no analytics, advertising or tracking, only storage the site needs to work. If analytics are ever added, a banner is required first. |
| Refund policy | ➕ New page at /refunds/. No paid plans yet; it sets out the terms for when they start (cancellation, pro-rata, unused AI credits). |
| Form consent | ➕ A tick box at signup ("I agree to the Terms and Privacy Policy") that must be ticked. Same on any future contact or upload form. |
| Only collect necessary data | Review the signup and client fields. CNIC is already masked. Make phone and position optional. |
| Analytics tracking | ✅ None present. |
| Third-party embeds | ➕ Self-host Google Fonts (Urdu), the 5 Unsplash photos and the OCR language files, so no outside site sees visitors. |
| Accessible / keyboard-friendly / clear button labels / colour contrast | ➕ Full pass: automated axe test on every page, a keyboard-only run of every form, fix contrast (bronze on cream), and label all icon buttons. |
| Alt text | ➕ Add real descriptions to every image; only the hero has one today. |
| Remove fake reviews | ✅ There are none. |
| Remove unsupported claims | ➕ Remove or fix:<br>• "AI assistant… always citing its sources" (not real yet);<br>• "Two-step login" (check; remove if not real);<br>• "10 tools" and "995+ federal laws" (check the real numbers);<br>• "private shelf for your chamber" (it is per user);<br>• the "encrypted" wording (keep only what is true: HTTPS, encrypted backups). |
| Business details | ➕ Footer and legal pages need the **registered business name, address and NTN**. We need these from Arooj or Daud; until then "Wakeel Pro" plus the email. |
| Copyright on images | Unsplash photos are free to use under the Unsplash licence. Self-host them and keep a credits list. The brand logo is ours. |
| Local laws to flag | For Arooj to confirm as a lawyer:<br>• PECA 2016;<br>• the Personal Data Protection Bill (check whether it has been enacted);<br>• the Copyright Ordinance 1962;<br>• the Electronic Transactions Ordinance 2002 (click-to-accept);<br>• provincial consumer protection acts (refunds);<br>• **Bar Council rules on advocates advertising or soliciting**: check status links and the landing copy. |
| "Make no mistakes" | I'll check everything above with automated tests. The legal wording still needs **her review as a lawyer** before we rely on it. |

### E. AI and credits (after decisions)

| # | Her words | What we do |
|---|---|---|
| 16 | "credits on [the AI chat]… once they run out… buy more or wait for subscription renewel" | 1. Connect a **real AI model** through a server function, with the key kept on the server. Answers cite only our own judgments and statutes.<br>2. Credits table: a monthly allowance per plan, deducted on the server per message, reset on renewal.<br>3. "Buy more" button → needs **payments** (JazzCash/Easypaisa merchant account, which needs business registration). Until then, "buy more" can be a request to the admin, approved by hand. |
| 17 | "for chambers and firm, the ai credit system is private to every user logged in" | Each person gets their own balance and history, which nobody else in the chamber sees, including seniors. The firm owner sees only total usage if needed, not chats. |

---

## Order
1. **Week 1:** A1–A6 and the D checklist. Demo removal first, because the tests depend on it.
2. **Week 2:** B8 (private store and schedule toggle) and C9 (precedents).
3. **Week 3:** C10, C11 (cause-list courts), C13 (public library, legal books only) and C15 (anti-scraping).
4. **After decisions:** E16–17 (real AI, credits), then C14 (uploads for credits), then payments.

## Needed from Arooj / Daud
1. **Business details** for the footer and legal pages: registered name, address, NTN (or "not registered yet").
2. **AI budget per month** and **credits per plan** (for example Solo 50, Chamber 100 per person, Firm 150 per person).
3. **Her own standard drafts** to turn into templates, and a review of the existing ones.
4. **Pakistan server** purchase, for Lahore and Punjab cause lists.
5. OK to **hide News and the AI Assistant** until they're real, rather than showing demo content.
