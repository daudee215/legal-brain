/**
 * Terms of Service and Privacy Policy text, in English and Urdu. Shown by src/app/terms and src/app/privacy.
 * Keep the two languages saying the same thing; English is the version that governs if they differ.
 * When the business is registered, replace OPERATOR with the registered name.
 */

export const OPERATOR = 'Wakeel Pro';
export const SUPPORT_EMAIL = 'support@wakeelpropk.com';
export const LEGAL_UPDATED = '2026-11-28';
export const DATA_REGION = { en: 'Singapore', ur: 'سنگاپور' };

export type LegalSection = { h: string; p: string[] };
export type LegalDoc = { title: string; intro: string; sections: LegalSection[] };
export type LegalKind = 'terms' | 'privacy';

const E = SUPPORT_EMAIL;

const privacyEn: LegalDoc = {
  title: 'Privacy Policy',
  intro: `This policy explains what ${OPERATOR} keeps about you and your practice, where it is kept, who can see it, and how you can take it with you or delete it. We wrote it in plain language on purpose.`,
  sections: [
    {
      h: 'What we keep',
      p: [
        'Your account: your name, email address, and the role and chamber you belong to. Your password is never stored by us in readable form; our login provider keeps only a scrambled (hashed) version.',
        'Your practice: everything you or your chamber enter: cases, clients, hearings, the diary, deadlines, tasks, fees and payments, templates, settings, and the documents and photos you upload.',
        'A record of changes: who changed what in your chamber, so a senior can see it and undo mistakes. It is kept for 120 days.',
        'Error reports: when something breaks in the app, the page, the error message, the time and the type of browser are sent to us so we can fix it. They never include the contents of your cases, clients or documents.',
      ],
    },
    {
      h: 'Where it is kept',
      p: [
        `Your data is stored by Supabase, our database and file storage provider, on servers in ${DATA_REGION.en}. It travels over encrypted connections (HTTPS) and is encrypted on their disks.`,
        'Documents are kept in private storage that only members of your chamber can open; fee receipts and invoices only your seniors can open.',
        'A copy is also kept on each device you sign in on, so the app opens quickly and works without internet. You can protect it with the app lock in Settings.',
      ],
    },
    {
      h: 'Backups',
      p: [
        'Every night we take a restore point of each chamber, which a senior can roll back to from Settings.',
        'Every night we also copy all data and files to a separate place, encrypted with AES-256 under a key only the operator of Wakeel Pro holds. These copies are kept for 90 days and then deleted automatically.',
      ],
    },
    {
      h: 'Who can see your data',
      p: [
        'You, and the members of your chamber, according to the roles and rights your senior sets.',
        `${OPERATOR} staff only when needed to run the service, to fix a problem you report, to keep it secure, or when Pakistani law requires it. We do not read your cases for any other reason.`,
        'We do not sell your data, we do not show advertising, and we do not use tracking or advertising cookies.',
        'When you share a case status link with a client, the person holding that link sees only the case title and number, court, stage, status and next date, and the last hearing note only if you choose to include it. You can stop a link at any time.',
      ],
    },
    {
      h: 'Services we use',
      p: [
        `Supabase: login, database and file storage (${DATA_REGION.en}).`,
        'GitHub: hosts the website itself (it never receives your practice data) and keeps the encrypted nightly backups.',
        'Our email provider: sends password reset emails and the morning hearing emails you switch on.',
        'Google Fonts: supplies the lettering of the website; it sees your internet address but nothing else.',
        'Reading dates from photos happens on your own device. WhatsApp reminders are sent from your own WhatsApp; we never see those messages.',
      ],
    },
    {
      h: 'Your choices and rights',
      p: [
        'A senior can download all of the chamber’s data at any time from Settings → Data & Backup, or from Your account.',
        'You can correct anything you have entered, at any time.',
        'You can delete your account from Your account (the menu under your name). When the last member of a chamber leaves, the chamber’s data and files leave the live system at once and leave the encrypted backups within 90 days.',
        `For anything else about your data, write to ${E}. We answer within 7 days.`,
      ],
    },
    {
      h: 'Your duty to your clients',
      p: [
        'You remain responsible for your professional duties to your clients, including confidentiality. We keep and process client information on your behalf and only to provide Wakeel Pro to you.',
      ],
    },
    {
      h: 'Changes to this policy',
      p: [
        'If we change this policy in a way that matters, we will tell you inside the app or by email at least 14 days before the change applies.',
        'Wakeel Pro is for adults (18 and over). We follow the laws of Pakistan that apply to how we handle data.',
      ],
    },
  ],
};

const termsEn: LegalDoc = {
  title: 'Terms of Service',
  intro: `These terms are the agreement between you and ${OPERATOR} for using wakeelpropk.com and the Wakeel Pro app. By creating an account or using the app you accept them.`,
  sections: [
    {
      h: 'Who may use Wakeel Pro',
      p: [
        'Advocates, law chambers and firms in Pakistan, and the juniors, clerks and staff they invite. You must be 18 or over.',
        'Keep your password and sign-in codes to yourself, and tell us at once if you think someone else has used your account.',
      ],
    },
    {
      h: 'Chambers, roles and plans',
      p: [
        'The senior who creates a chamber is responsible for who they invite and what rights they give them.',
        'Each plan (Solo, Chamber, Firm) has a set number of seats. During the preview period Wakeel Pro is free. Before any plan becomes paid we will tell you the price at least 30 days in advance, and you can leave and take your data with you.',
      ],
    },
    {
      h: 'Your data stays yours',
      p: [
        'Everything you enter or upload belongs to you or your chamber. You let us store, copy and process it only to provide Wakeel Pro to you (for example to sync it, back it up and send you reminders).',
        'How we handle it is explained in our Privacy Policy, which is part of these terms.',
      ],
    },
    {
      h: 'Laws, judgments and cause lists',
      p: [
        'The laws, judgments and cause lists in Wakeel Pro come from official government and court websites. They may be incomplete, late or contain errors, and a matched cause list entry may be wrong.',
        'Always check the official record before relying on it in court. Wakeel Pro is a tool for advocates; it is not a law firm and does not give legal advice.',
      ],
    },
    {
      h: 'Fair use',
      p: [
        'Do not use Wakeel Pro for anything unlawful, do not try to reach another chamber’s data, do not try to get around the security or role rules, and do not copy the library in bulk or overload the service.',
        'Only upload documents you are allowed to keep, such as your own case files and books you own.',
      ],
    },
    {
      h: 'Availability',
      p: [
        'We work to keep Wakeel Pro running and backed up every night, but we cannot promise it will always be available or free of errors, especially during the preview. Download your own backup from time to time.',
      ],
    },
    {
      h: 'Ending your account',
      p: [
        'You can delete your account at any time from Your account (the menu under your name).',
        'We may suspend an account that breaks these terms or puts other users at risk. Unless the law or safety prevents it, we will tell you first and give you a chance to download your data.',
      ],
    },
    {
      h: 'Responsibility',
      p: [
        `As far as Pakistani law allows, ${OPERATOR} is not responsible for losses that come from relying on the library or cause lists without checking the official record, from a missed date, or from the service being unavailable. Nothing in these terms limits a responsibility that the law does not allow us to limit.`,
      ],
    },
    {
      h: 'Changes, law and contact',
      p: [
        'If we change these terms in a way that matters, we will tell you inside the app or by email at least 14 days before the change applies.',
        'These terms are governed by the laws of Pakistan, and the courts of Pakistan decide any dispute.',
        `Questions: ${E}.`,
      ],
    },
  ],
};

const privacyUr: LegalDoc = {
  title: 'پرائیویسی پالیسی',
  intro: `یہ پالیسی بتاتی ہے کہ ${OPERATOR} آپ اور آپ کی پریکٹس کے بارے میں کیا محفوظ رکھتا ہے، کہاں رکھتا ہے، کون دیکھ سکتا ہے، اور آپ اسے کیسے ساتھ لے جا سکتے یا مٹا سکتے ہیں۔ ہم نے اسے جان بوجھ کر سادہ زبان میں لکھا ہے۔`,
  sections: [
    {
      h: 'ہم کیا محفوظ رکھتے ہیں',
      p: [
        'آپ کا اکاؤنٹ: آپ کا نام، ای میل، اور آپ کا چیمبر اور عہدہ۔ آپ کا پاس ورڈ ہمارے پاس قابلِ مطالعہ شکل میں کبھی نہیں ہوتا؛ لاگ اِن فراہم کرنے والا صرف اس کی بدلی ہوئی (ہیش) شکل رکھتا ہے۔',
        'آپ کی پریکٹس: جو کچھ آپ یا آپ کا چیمبر درج کرے: کیسز، کلائنٹس، پیشیاں، ڈائری، آخری تاریخیں، کام، فیس اور ادائیگیاں، ٹیمپلیٹس، سیٹنگز، اور آپ کے اپ لوڈ کیے گئے کاغذات اور تصاویر۔',
        'تبدیلیوں کا ریکارڈ: آپ کے چیمبر میں کس نے کیا بدلا، تاکہ سینئر دیکھ سکیں اور غلطی واپس لے سکیں۔ یہ 120 دن رکھا جاتا ہے۔',
        'خرابی کی رپورٹ: ایپ میں کچھ خراب ہو تو صفحہ، خرابی کا پیغام، وقت اور براؤزر کی قسم ہمیں بھیجی جاتی ہے تاکہ ہم اسے ٹھیک کر سکیں۔ اس میں آپ کے کیسز، کلائنٹس یا کاغذات کا مواد کبھی شامل نہیں ہوتا۔',
      ],
    },
    {
      h: 'یہ کہاں رکھا جاتا ہے',
      p: [
        `آپ کا ڈیٹا ہمارے ڈیٹا بیس اور فائل اسٹوریج فراہم کنندہ Supabase کے ${DATA_REGION.ur} میں موجود سرورز پر رکھا جاتا ہے۔ یہ محفوظ (HTTPS) کنکشن سے جاتا ہے اور ان کی ڈسک پر بھی خفیہ (اِنکرپٹ) رہتا ہے۔`,
        'کاغذات نجی اسٹوریج میں رہتے ہیں جنہیں صرف آپ کے چیمبر کے ارکان کھول سکتے ہیں؛ فیس کی رسیدیں اور بل صرف سینئر۔',
        'ہر اُس آلے پر بھی ایک نقل رہتی ہے جس پر آپ لاگ اِن کریں، تاکہ ایپ جلدی کھلے اور انٹرنیٹ کے بغیر چلے۔ سیٹنگز میں ایپ لاک سے آپ اسے محفوظ کر سکتے ہیں۔',
      ],
    },
    {
      h: 'بیک اپ',
      p: [
        'ہر رات ہم ہر چیمبر کا ایک ریسٹور پوائنٹ بناتے ہیں، جس پر سینئر سیٹنگز سے واپس جا سکتے ہیں۔',
        'ہر رات ہم سارا ڈیٹا اور فائلیں ایک الگ جگہ بھی نقل کرتے ہیں، AES-256 سے خفیہ کر کے، جس کی چابی صرف Wakeel Pro چلانے والے کے پاس ہے۔ یہ نقلیں 90 دن رہتی ہیں، پھر خود بخود مٹ جاتی ہیں۔',
      ],
    },
    {
      h: 'آپ کا ڈیٹا کون دیکھ سکتا ہے',
      p: [
        'آپ، اور آپ کے چیمبر کے ارکان، اُن عہدوں اور اختیارات کے مطابق جو آپ کے سینئر طے کریں۔',
        `${OPERATOR} کا عملہ صرف تب جب سروس چلانے، آپ کے بتائے مسئلے کو ٹھیک کرنے، حفاظت کے لیے، یا پاکستانی قانون کے تقاضے پر ضروری ہو۔ کسی اور وجہ سے ہم آپ کے کیسز نہیں پڑھتے۔`,
        'ہم آپ کا ڈیٹا نہیں بیچتے، اشتہار نہیں دکھاتے، اور ٹریکنگ یا اشتہاری کوکیز استعمال نہیں کرتے۔',
        'جب آپ کسی کلائنٹ کو کیس کی صورتحال کا لنک دیتے ہیں تو لنک رکھنے والا صرف کیس کا عنوان اور نمبر، عدالت، مرحلہ، صورتحال اور اگلی تاریخ دیکھتا ہے، اور آخری پیشی کا نوٹ صرف تب جب آپ شامل کریں۔ آپ کوئی بھی لنک کسی بھی وقت بند کر سکتے ہیں۔',
      ],
    },
    {
      h: 'ہم کن سروسز کو استعمال کرتے ہیں',
      p: [
        `Supabase: لاگ اِن، ڈیٹا بیس اور فائل اسٹوریج (${DATA_REGION.ur})۔`,
        'GitHub: ویب سائٹ چلاتا ہے (آپ کی پریکٹس کا ڈیٹا اسے کبھی نہیں ملتا) اور رات کے خفیہ بیک اپ رکھتا ہے۔',
        'ہمارا ای میل فراہم کنندہ: پاس ورڈ بدلنے کی ای میل اور صبح کی پیشیوں کی ای میل بھیجتا ہے جو آپ آن کریں۔',
        'Google Fonts: ویب سائٹ کے حروف فراہم کرتا ہے؛ یہ آپ کا انٹرنیٹ پتا دیکھتا ہے، اور کچھ نہیں۔',
        'تصاویر سے تاریخ پڑھنا آپ کے اپنے آلے پر ہوتا ہے۔ واٹس ایپ یاد دہانیاں آپ کے اپنے واٹس ایپ سے جاتی ہیں؛ ہم وہ پیغامات کبھی نہیں دیکھتے۔',
      ],
    },
    {
      h: 'آپ کے اختیارات اور حقوق',
      p: [
        'سینئر کسی بھی وقت سیٹنگز ← ڈیٹا اور بیک اپ سے، یا "آپ کا اکاؤنٹ" سے، چیمبر کا سارا ڈیٹا ڈاؤن لوڈ کر سکتے ہیں۔',
        'آپ اپنی درج کی ہوئی کوئی بھی چیز کسی بھی وقت درست کر سکتے ہیں۔',
        'آپ "آپ کا اکاؤنٹ" (اپنے نام کے نیچے والے مینو) سے اپنا اکاؤنٹ مٹا سکتے ہیں۔ جب کسی چیمبر کا آخری رکن نکل جائے تو چیمبر کا ڈیٹا اور فائلیں فوراً فعال نظام سے ہٹ جاتی ہیں اور 90 دن کے اندر خفیہ بیک اپ سے بھی۔',
        `اپنے ڈیٹا کے بارے میں کسی اور بات کے لیے ${E} پر لکھیں۔ ہم 7 دن کے اندر جواب دیتے ہیں۔`,
      ],
    },
    {
      h: 'اپنے کلائنٹس کے لیے آپ کی ذمہ داری',
      p: [
        'اپنے کلائنٹس کے لیے پیشہ ورانہ ذمہ داریاں، بشمول رازداری، آپ ہی کی رہتی ہیں۔ ہم کلائنٹ کی معلومات آپ کی طرف سے اور صرف آپ کو Wakeel Pro فراہم کرنے کے لیے رکھتے اور استعمال کرتے ہیں۔',
      ],
    },
    {
      h: 'اس پالیسی میں تبدیلی',
      p: [
        'اگر ہم اس پالیسی میں کوئی اہم تبدیلی کریں تو کم از کم 14 دن پہلے ایپ میں یا ای میل سے آپ کو بتائیں گے۔',
        'Wakeel Pro بالغوں (18 سال اور زائد) کے لیے ہے۔ ڈیٹا کے معاملے میں ہم پاکستان کے لاگو قوانین پر عمل کرتے ہیں۔',
      ],
    },
  ],
};

const termsUr: LegalDoc = {
  title: 'شرائطِ استعمال',
  intro: `یہ شرائط wakeelpropk.com اور Wakeel Pro ایپ کے استعمال کے لیے آپ اور ${OPERATOR} کے درمیان معاہدہ ہیں۔ اکاؤنٹ بنا کر یا ایپ استعمال کر کے آپ انہیں قبول کرتے ہیں۔`,
  sections: [
    {
      h: 'Wakeel Pro کون استعمال کر سکتا ہے',
      p: [
        'پاکستان کے وکلا، چیمبرز اور فرمیں، اور وہ جونیئرز، کلرک اور عملہ جنہیں وہ مدعو کریں۔ آپ کی عمر 18 سال یا زائد ہونی چاہیے۔',
        'اپنا پاس ورڈ اور لاگ اِن کوڈ اپنے تک رکھیں، اور اگر لگے کہ کسی اور نے آپ کا اکاؤنٹ استعمال کیا ہے تو فوراً ہمیں بتائیں۔',
      ],
    },
    {
      h: 'چیمبرز، عہدے اور پلان',
      p: [
        'جو سینئر چیمبر بناتا ہے وہ اس بات کا ذمہ دار ہے کہ کسے مدعو کرے اور اسے کیا اختیارات دے۔',
        'ہر پلان (سولو، چیمبر، فرم) میں نشستوں کی ایک مقررہ تعداد ہے۔ ابتدائی (پریویو) مدت میں Wakeel Pro مفت ہے۔ کسی پلان کے لیے فیس شروع ہونے سے کم از کم 30 دن پہلے ہم آپ کو قیمت بتائیں گے، اور آپ اپنا ڈیٹا لے کر جا سکتے ہیں۔',
      ],
    },
    {
      h: 'آپ کا ڈیٹا آپ ہی کا ہے',
      p: [
        'جو کچھ آپ درج یا اپ لوڈ کریں وہ آپ یا آپ کے چیمبر کی ملکیت ہے۔ آپ ہمیں اسے صرف Wakeel Pro فراہم کرنے کے لیے رکھنے، نقل کرنے اور استعمال کرنے کی اجازت دیتے ہیں (مثلاً ہم آہنگ کرنا، بیک اپ لینا اور یاد دہانیاں بھیجنا)۔',
        'ہم اسے کیسے سنبھالتے ہیں یہ ہماری پرائیویسی پالیسی میں ہے، جو ان شرائط کا حصہ ہے۔',
      ],
    },
    {
      h: 'قوانین، فیصلے اور کاز لسٹیں',
      p: [
        'Wakeel Pro میں قوانین، فیصلے اور کاز لسٹیں سرکاری اور عدالتی ویب سائٹس سے آتی ہیں۔ یہ نامکمل، تاخیر سے یا غلطی والی ہو سکتی ہیں، اور کاز لسٹ میں ملایا گیا اندراج غلط ہو سکتا ہے۔',
        'عدالت میں انحصار کرنے سے پہلے ہمیشہ سرکاری ریکارڈ سے تصدیق کریں۔ Wakeel Pro وکلا کے لیے ایک آلہ ہے؛ یہ لا فرم نہیں اور قانونی مشورہ نہیں دیتا۔',
      ],
    },
    {
      h: 'مناسب استعمال',
      p: [
        'Wakeel Pro کو کسی غیر قانونی کام کے لیے استعمال نہ کریں، کسی دوسرے چیمبر کے ڈیٹا تک پہنچنے کی کوشش نہ کریں، حفاظتی یا عہدوں کے اصولوں کو توڑنے کی کوشش نہ کریں، اور لائبریری کی بڑے پیمانے پر نقل نہ کریں یا سروس پر بوجھ نہ ڈالیں۔',
        'صرف وہ کاغذات اپ لوڈ کریں جنہیں رکھنے کی آپ کو اجازت ہو، جیسے اپنے کیس کی فائلیں اور اپنی ملکیت کی کتابیں۔',
      ],
    },
    {
      h: 'دستیابی',
      p: [
        'ہم Wakeel Pro کو چلتا رکھنے اور ہر رات بیک اپ لینے کی کوشش کرتے ہیں، لیکن یہ وعدہ نہیں کر سکتے کہ یہ ہمیشہ دستیاب اور غلطی سے پاک رہے گا، خاص طور پر پریویو کے دوران۔ وقتاً فوقتاً اپنا بیک اپ خود بھی ڈاؤن لوڈ کریں۔',
      ],
    },
    {
      h: 'اکاؤنٹ ختم کرنا',
      p: [
        'آپ کسی بھی وقت "آپ کا اکاؤنٹ" (اپنے نام کے نیچے والے مینو) سے اپنا اکاؤنٹ مٹا سکتے ہیں۔',
        'جو اکاؤنٹ ان شرائط کو توڑے یا دوسرے صارفین کو خطرے میں ڈالے اسے ہم معطل کر سکتے ہیں۔ جب تک قانون یا حفاظت آڑے نہ آئے، ہم پہلے آپ کو بتائیں گے اور اپنا ڈیٹا ڈاؤن لوڈ کرنے کا موقع دیں گے۔',
      ],
    },
    {
      h: 'ذمہ داری',
      p: [
        `جہاں تک پاکستانی قانون اجازت دے، ${OPERATOR} اُن نقصانات کا ذمہ دار نہیں جو سرکاری ریکارڈ سے تصدیق کیے بغیر لائبریری یا کاز لسٹ پر انحصار کرنے، کوئی تاریخ چھوٹ جانے، یا سروس دستیاب نہ ہونے سے ہوں۔ ان شرائط کی کوئی بات اُس ذمہ داری کو محدود نہیں کرتی جسے محدود کرنے کی قانون اجازت نہیں دیتا۔`,
      ],
    },
    {
      h: 'تبدیلیاں، قانون اور رابطہ',
      p: [
        'اگر ہم ان شرائط میں کوئی اہم تبدیلی کریں تو کم از کم 14 دن پہلے ایپ میں یا ای میل سے آپ کو بتائیں گے۔',
        'یہ شرائط پاکستان کے قوانین کے تحت ہیں، اور کسی تنازع کا فیصلہ پاکستان کی عدالتیں کریں گی۔',
        `سوالات: ${E}۔`,
      ],
    },
  ],
};

export const LEGAL: Record<LegalKind, { en: LegalDoc; ur: LegalDoc }> = {
  terms: { en: termsEn, ur: termsUr },
  privacy: { en: privacyEn, ur: privacyUr },
};
