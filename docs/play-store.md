# Wakeel Pro on Google Play

The Play Store app is a Trusted Web Activity: a small Android app (`android/`) that opens wakeelpropk.com full
screen, with no browser bar, using the phone's Chrome. Every website update reaches the app at once; a new app
version is only needed to change its name, icon or colours.

- Package name: `com.wakeelpropk.app` (permanent once published).
- Opens `https://wakeelpropk.com/app/?src=play`. Android 7 (API 24) and newer.
- Phone reminders arrive as the app's own notifications (notification delegation).
- Payment screens are hidden inside the Play app (`src/lib/playStore.ts`): Google Play only allows Play Billing for
  subscriptions sold in the app. A plan paid on the website works in the app. Anything new that takes payment
  (AI credits, for example) must also check `useInPlayApp()`.
- `public/.well-known/assetlinks.json` proves the site and the app belong together. Without the right fingerprint
  there, the app shows a browser address bar.

## The upload key (on the owner's PC only)

`C:\Users\Daud\.wakeel-android\` holds `wakeelpro-upload.jks` and `upload-key.json` (its password). Back up the whole
folder somewhere safe and private (not the repo, not email). If it is lost, Google can reset the upload key, but it
takes days.

## Building a version

1. GitHub → Actions → **Android app** → Run workflow (it also runs on any change under `android/`).
   It builds an **unsigned** bundle; the key never goes to GitHub.
2. Download it: `gh run download <run id> -n wakeelpro-unsigned-aab -D android-release/unsigned`
3. Sign it here: `node scripts/android/sign.mjs android-release/unsigned/app-release.aab`
   → `android-release/wakeelpro-<version>.aab` (git-ignored).
4. For the next version, raise `versionCode` (and `versionName`) in `android/app/build.gradle` and
   `android/twa-manifest.json` first.

## First upload (owner's steps in Play Console)

1. Create a developer account at play.google.com/console ($25 once, identity check; choose an **organisation**
   account if the business is registered, else personal). Personal accounts created after Nov 2023 must run a
   closed test with at least 12 testers for 14 days before they can publish to everyone.
2. Create app → name "Wakeel Pro", default language English (UK), App, Free.
3. Release → Testing → Internal testing → upload the signed `.aab`. Accept Play App Signing.
4. Setup → App integrity → App signing: copy the **SHA-256 of the app signing key** and add it to
   `public/.well-known/assetlinks.json` next to the upload key's (both stay). Without this, the app installed from
   Play shows an address bar.
5. Fill in the app content forms with the answers below, add the listing text and pictures, then send for review.

## App content answers

- Privacy policy: https://wakeelpropk.com/privacy/
- Account deletion URL: https://wakeelpropk.com/app/account/ (Your account → Delete account; the privacy policy explains
  what is removed and when).
- Ads: no. App access: needs an account; give reviewers a demo login (make one for them, not Arooj's).
- Content rating: reference/productivity, no user-to-user public content, no violence etc. → rated Everyone.
- Target audience: 18 and over. Not designed for children.
- News app: no. Government app: no (it uses public court information but is not made by a government body).
- Financial features: none (lawyers record their own fees; the app moves no money).
- Data safety:
  - Collected: name, email address (account); user content (cases, clients, documents and photos the lawyer
    enters); app activity (who changed what, inside the chamber); crash logs (error reports, no case contents);
    device push token (phone reminders, only if switched on).
  - Shared with third parties: no (Supabase, GitHub and the email provider process data for us). When the AI
    assistant is switched on, update this: its questions go to Anthropic (see the privacy policy).
  - Encrypted in transit: yes. Users can ask for deletion: yes (in the app and by email).

## Listing text

**App name:** Wakeel Pro

**Short description (80 characters max)**
- EN: Cases, hearings, cause lists and clients for Pakistani lawyers and chambers.
- UR: پاکستانی وکلا اور چیمبرز کے لیے مقدمات، پیشیاں، کاز لسٹ اور مؤکل۔

**Full description (English)**

Wakeel Pro is the practice diary for Pakistani advocates and chambers.

• Today's hearings, court by court, with room, serial number and next date.
• Supreme Court and High Court cause lists matched to your cases automatically (Lahore, Islamabad, Peshawar, Sindh).
• Record what happened at a hearing in seconds, and send the client an update in English or Urdu by WhatsApp.
• Phone reminders the night before and the morning of your hearings.
• Clients, fees and payments, tasks, deadlines and limitation dates.
• Documents and photos of orders kept with each case, on every device.
• A chamber for seniors, juniors and clerks, each with the right access.
• Laws, statutes and recent judgments from the courts' official websites.
• Works without internet; everything is in English and Urdu.

Your data is private to your chamber, stored encrypted, and backed up every night. No ads.

**Full description (Urdu)**

Wakeel Pro پاکستانی وکلا اور چیمبرز کی پریکٹس ڈائری ہے۔

• آج کی پیشیاں، عدالت وار، کمرہ نمبر، سیریل نمبر اور اگلی تاریخ کے ساتھ۔
• سپریم کورٹ اور ہائی کورٹ کی کاز لسٹیں خود بخود آپ کے مقدمات سے ملائی جاتی ہیں (لاہور، اسلام آباد، پشاور، سندھ)۔
• پیشی پر کیا ہوا، چند سیکنڈ میں درج کریں، اور مؤکل کو اردو یا انگریزی میں واٹس ایپ پر اطلاع بھیجیں۔
• پیشی سے پہلی رات اور اسی صبح فون پر یاد دہانی۔
• مؤکل، فیس اور ادائیگیاں، کام، آخری تاریخیں اور میعاد۔
• ہر مقدمے کے کاغذات اور احکامات کی تصاویر، ہر آلے پر۔
• سینئر، جونیئر اور منشی کے لیے چیمبر، ہر ایک کی اپنی رسائی۔
• قوانین، ایکٹ اور تازہ فیصلے، عدالتوں کی سرکاری ویب سائٹس سے۔
• انٹرنیٹ کے بغیر بھی چلتا ہے؛ سب کچھ اردو اور انگریزی میں۔

آپ کا ڈیٹا صرف آپ کے چیمبر کا ہے، محفوظ (encrypted) رکھا جاتا ہے اور ہر رات اس کا بیک اپ بنتا ہے۔ کوئی اشتہار نہیں۔

**Category:** Business. **Tags:** productivity, legal. **Contact email:** the support address in `src/lib/legal.ts`.

## Pictures

- App icon 512×512: `android/store_icon.png`.
- Feature graphic 1024×500 and phone screenshots: `docs/play-store/` (made from the demo chamber, which uses a
  made-up lawyer's name).
