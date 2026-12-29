/**
 * Terms of Service and Privacy Policy text, in English and Urdu. Shown by src/app/terms and src/app/privacy.
 * Keep the two languages saying the same thing; English is the version that governs if they differ.
 * When the business is registered, replace OPERATOR with the registered name.
 */

export const OPERATOR = 'Wakeel Pro';
export const SUPPORT_EMAIL = 'support@wakeelpropk.com';
export const LEGAL_UPDATED = '2026-12-26';
export const DATA_REGION = { en: 'Singapore', ur: 'سنگاپور' };

export type LegalSection = { h: string; p: string[] };
export type LegalDoc = { title: string; intro: string; sections: LegalSection[] };
export type LegalKind = 'terms' | 'privacy' | 'cookies' | 'refunds';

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
        'Anthropic (the maker of Claude): writes the AI assistant’s answers. When you ask the assistant a question, the question and a few short passages from our library of judgments and statute summaries are sent to Anthropic to write the answer. Nothing else from your practice is sent, unless you type it into the question, so leave out client names and personal details. Under Anthropic’s commercial API terms, what we send is not used to train their models. Your questions and answers are kept on your own device, not on our servers; we keep only how many questions each person asked and the credits used, which nobody else in your chamber or firm can see. Short general questions may be answered from a saved earlier answer to the same question.',
        'Fonts, pictures and the photo-reading tool are served from our own website, so browsing Wakeel Pro does not send your internet address to any other company.',
        'Reading dates from photos happens on your own device. WhatsApp reminders are sent from your own WhatsApp; we never see those messages.',
        'Phone reminders, if you switch them on: your browser’s own push service (Google, Mozilla, Apple or Microsoft) delivers them. We keep the delivery address it gives your phone and the hours you chose. A reminder says only how many hearings you have and in which courts, never a client’s name or a case title. Switching reminders off, signing out on that device, or deleting your account, deletes that address.',
      ],
    },
    {
      h: 'Your choices and rights',
      p: [
        'A senior can download all of the chamber’s data at any time from Settings → Data & Backup, or from Your account.',
        'You can correct anything you have entered, at any time.',
        `You can delete your account from Your account (the menu under your name). When the last member of a chamber deletes their account, the chamber’s data and files leave the live system at once and leave the encrypted backups within 90 days. If the last member only leaves the chamber, its data and files stay on our server; write to ${E} to have them deleted.`,
        'We keep a record of payments you made (chamber, your name and email, amount, date and transaction ID) for our accounts, even after an account is deleted.',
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
      h: 'The AI assistant',
      p: [
        'The AI assistant helps you research. Its answers are written by an AI model and can be wrong, out of date or incomplete, even when they cite a judgment or section. They are not legal advice. Check every point against the official text before you rely on it or put it before a court.',
        'Each person gets a monthly number of AI credits with their plan. Credits are personal: nobody else in your chamber or firm can use or see them. Unused monthly credits do not carry over. When they run out you can ask us for more or wait for the next month.',
      ],
    },
    {
      h: 'Fair use',
      p: [
        'Do not use Wakeel Pro for anything unlawful, do not try to reach another chamber’s data, do not try to get around the security or role rules, and do not copy the library in bulk or overload the service.',
        'Only upload documents you are allowed to keep, such as your own case files and books you own.',
        'Do not scrape, crawl or copy the library, its search results or its summaries with bots or scripts, and do not republish them on another website or app.',
      ],
    },
    {
      h: 'Copyright',
      p: [
        'Judgments and laws are public records, but the way Wakeel Pro collects, organises and presents them, and the app itself, belong to us.',
        'The shared Law Books library lists only government publications, public-domain books and openly licensed works, each with its official source and licence. We link to official copies and do not host copyrighted books, commentaries or law reports.',
        `If you believe something on Wakeel Pro infringes your copyright, write to ${E} with the page, the work and your contact details. We will look into it and remove material that infringes.`,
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
        'ہر اُس آلے پر بھی ایک نقل رہتی ہے جس پر آپ لاگ اِن کریں، تاکہ ایپ جلدی کھلے اور انٹرنیٹ کے بغیر چلے۔ ترتیبات میں ایپ لاک سے آپ اسے محفوظ کر سکتے ہیں۔',
      ],
    },
    {
      h: 'بیک اپ',
      p: [
        'ہر رات ہم ہر چیمبر کا ایک ریسٹور پوائنٹ بناتے ہیں، جس پر سینئر ترتیبات سے واپس جا سکتے ہیں۔',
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
        'GitHub: ویب سائٹ چلاتا ہے (آپ کی پریکٹس کا ڈیٹا اسے کبھی نہیں ملتا) اور رات کے انکرپٹڈ (تالا بند) بیک اپ رکھتا ہے۔',
        'ہمارا ای میل فراہم کنندہ: پاس ورڈ بدلنے کی ای میل اور صبح کی پیشیوں کی ای میل بھیجتا ہے جو آپ آن کریں۔',
        'Anthropic (Claude بنانے والی کمپنی): اے آئی معاون کے جواب لکھتی ہے۔ جب آپ معاون سے سوال پوچھتے ہیں تو آپ کا سوال اور ہماری لائبریری کے فیصلوں اور قوانین کے خلاصوں سے چند مختصر اقتباسات جواب لکھنے کے لیے Anthropic کو بھیجے جاتے ہیں۔ آپ کی پریکٹس کی کوئی اور چیز نہیں بھیجی جاتی، سوائے اس کے جو آپ خود سوال میں لکھیں، اس لیے موکل کے نام اور ذاتی تفصیل نہ لکھیں۔ Anthropic کی تجارتی API شرائط کے تحت جو ہم بھیجتے ہیں وہ ان کے ماڈلز کی تربیت میں استعمال نہیں ہوتا۔ آپ کے سوال اور جواب آپ کے اپنے آلے پر رہتے ہیں، ہمارے سرورز پر نہیں؛ ہم صرف یہ رکھتے ہیں کہ ہر شخص نے کتنے سوال پوچھے اور کتنے کریڈٹ استعمال ہوئے، جو آپ کے چیمبر یا فرم میں کوئی اور نہیں دیکھ سکتا۔ مختصر عمومی سوال کا جواب اسی سوال کے پہلے سے محفوظ جواب سے دیا جا سکتا ہے۔',
        'حروف، تصویریں اور تصویر سے متن پڑھنے کا آلہ ہماری اپنی ویب سائٹ سے آتے ہیں، اس لیے Wakeel Pro دیکھتے ہوئے آپ کا انٹرنیٹ پتا کسی دوسری کمپنی کو نہیں جاتا۔',
        'تصاویر سے تاریخ پڑھنا آپ کے اپنے آلے پر ہوتا ہے۔ واٹس ایپ یاد دہانیاں آپ کے اپنے واٹس ایپ سے جاتی ہیں؛ ہم وہ پیغامات کبھی نہیں دیکھتے۔',
        'فون پر یاد دہانیاں، اگر آپ انہیں چالو کریں: یہ آپ کے براؤزر کی اپنی پُش سروس (گوگل، موزیلا، ایپل یا مائیکروسافٹ) پہنچاتی ہے۔ ہم وہ پتا رکھتے ہیں جو یہ سروس آپ کے فون کو دیتی ہے، اور وہ وقت جو آپ نے چنا۔ یاد دہانی میں صرف یہ ہوتا ہے کہ آپ کی کتنی پیشیاں ہیں اور کن عدالتوں میں، کبھی کسی مؤکل کا نام یا مقدمے کا عنوان نہیں۔ یاد دہانیاں بند کرنے، اس آلے پر سائن آؤٹ کرنے یا اکاؤنٹ ختم کرنے پر وہ پتا مٹ جاتا ہے۔',
      ],
    },
    {
      h: 'آپ کے اختیارات اور حقوق',
      p: [
        'سینئر کسی بھی وقت ترتیبات ← ڈیٹا اور بیک اپ سے، یا "آپ کا اکاؤنٹ" سے، چیمبر کا سارا ڈیٹا ڈاؤن لوڈ کر سکتے ہیں۔',
        'آپ اپنی درج کی ہوئی کوئی بھی چیز کسی بھی وقت درست کر سکتے ہیں۔',
        `آپ "آپ کا اکاؤنٹ" (اپنے نام کے نیچے والے مینو) سے اپنا اکاؤنٹ مٹا سکتے ہیں۔ جب کسی چیمبر کا آخری رکن اپنا اکاؤنٹ مٹا دے تو چیمبر کا ڈیٹا اور فائلیں فوراً فعال نظام سے ہٹ جاتی ہیں اور 90 دن کے اندر انکرپٹڈ (تالا بند) بیک اپ سے بھی۔ اگر آخری رکن صرف چیمبر چھوڑے تو اس کا ڈیٹا اور فائلیں ہمارے سرور پر رہتی ہیں؛ انہیں مٹوانے کے لیے ${E} پر لکھیں۔`,
        'آپ کی ادائیگیوں کا ریکارڈ (چیمبر، آپ کا نام اور ای میل، رقم، تاریخ اور ٹرانزیکشن آئی ڈی) ہم اپنے حساب کتاب کے لیے اکاؤنٹ مٹنے کے بعد بھی رکھتے ہیں۔',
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
      h: 'اے آئی معاون',
      p: [
        'اے آئی معاون تحقیق میں مدد کرتا ہے۔ اس کے جواب ایک اے آئی ماڈل لکھتا ہے اور غلط، پرانے یا نامکمل ہو سکتے ہیں، چاہے ان میں کسی فیصلے یا دفعہ کا حوالہ ہو۔ یہ قانونی مشورہ نہیں ہیں۔ انحصار کرنے یا عدالت میں پیش کرنے سے پہلے ہر بات سرکاری متن سے جانچیں۔',
        'ہر شخص کو اپنے پلان کے ساتھ ہر مہینے کچھ اے آئی کریڈٹ ملتے ہیں۔ کریڈٹ ذاتی ہیں: آپ کے چیمبر یا فرم میں کوئی اور انہیں استعمال کر سکتا ہے نہ دیکھ سکتا ہے۔ مہینے کے بچے ہوئے کریڈٹ اگلے مہینے میں شامل نہیں ہوتے۔ ختم ہو جائیں تو ہم سے مزید مانگ سکتے ہیں یا اگلے مہینے کا انتظار کر سکتے ہیں۔',
      ],
    },
    {
      h: 'مناسب استعمال',
      p: [
        'Wakeel Pro کو کسی غیر قانونی کام کے لیے استعمال نہ کریں، کسی دوسرے چیمبر کے ڈیٹا تک پہنچنے کی کوشش نہ کریں، حفاظتی یا عہدوں کے اصولوں کو توڑنے کی کوشش نہ کریں، اور لائبریری کی بڑے پیمانے پر نقل نہ کریں یا سروس پر بوجھ نہ ڈالیں۔',
        'صرف وہ کاغذات اپ لوڈ کریں جنہیں رکھنے کی آپ کو اجازت ہو، جیسے اپنے کیس کی فائلیں اور اپنی ملکیت کی کتابیں۔',
        'لائبریری، اس کے تلاش کے نتائج یا خلاصوں کو بوٹس یا اسکرپٹس سے نہ کھینچیں، نہ نقل کریں، اور نہ کسی دوسری ویب سائٹ یا ایپ پر شائع کریں۔',
      ],
    },
    {
      h: 'حقِ اشاعت (کاپی رائٹ)',
      p: [
        'فیصلے اور قوانین سرکاری ریکارڈ ہیں، لیکن Wakeel Pro انہیں جس طرح جمع، ترتیب اور پیش کرتا ہے، اور خود ایپ، ہماری ملکیت ہے۔',
        'قانونی کتابوں کی مشترکہ لائبریری میں صرف سرکاری اشاعتیں، پبلک ڈومین کتابیں اور کھلے لائسنس والا کام ہے، ہر ایک کے ساتھ اس کا سرکاری ذریعہ اور لائسنس۔ ہم سرکاری نقل کا لنک دیتے ہیں اور کاپی رائٹ والی کتابیں، شرحیں یا لاء رپورٹس اپنے پاس نہیں رکھتے۔',
        `اگر آپ سمجھتے ہیں کہ Wakeel Pro پر کوئی چیز آپ کے کاپی رائٹ کی خلاف ورزی ہے تو صفحہ، کام اور اپنے رابطے کی تفصیل کے ساتھ ${E} پر لکھیں۔ ہم جائزہ لے کر خلاف ورزی والا مواد ہٹا دیں گے۔`,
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

const cookiesEn: LegalDoc = {
  title: 'Cookie Policy',
  intro: `This page explains what ${OPERATOR} stores in your browser and why. In short: we do not use advertising, analytics or tracking cookies, so we do not need to ask for cookie consent.`,
  sections: [
    {
      h: 'No tracking',
      p: [
        'We do not use Google Analytics or any other analytics, advertising pixels, social-media trackers or cookies from other companies.',
        'We do not follow you across other websites and we do not build a profile of you for advertising.',
      ],
    },
    {
      h: 'What we store in your browser, and why',
      p: [
        'Your sign-in: so you stay signed in between visits. Without it you would have to sign in on every page.',
        'Your practice data: a copy of your chamber’s cases, documents and settings is kept on your device so the app opens quickly and works in court without internet. You can lock it with the app lock in Settings.',
        'Your preferences: language (English or Urdu), light or dark theme, how lists are shown, reminder choices, your bookmarks and which dashboard cards you hid.',
        'These use your browser’s own storage (local storage and IndexedDB), not tracking cookies. They are strictly necessary for the app to work, which is why no consent banner is needed.',
      ],
    },
    {
      h: 'How to remove it',
      p: [
        'Signing out removes your sign-in. Deleting your account from Your account also clears this device, except a practice saved only in this browser, which the page asks you about, and work that other people using this browser have not sent yet.',
        'You can also clear it yourself at any time in your browser’s settings (site data for wakeelpropk.com). The app will then ask you to sign in again.',
      ],
    },
    {
      h: 'If this changes',
      p: [
        'If we ever add analytics or any cookie that is not strictly necessary, we will ask for your consent first and update this page.',
        `Questions: ${E}.`,
      ],
    },
  ],
};

const cookiesUr: LegalDoc = {
  title: 'کوکی پالیسی',
  intro: `یہ صفحہ بتاتا ہے کہ ${OPERATOR} آپ کے براؤزر میں کیا محفوظ کرتا ہے اور کیوں۔ مختصراً: ہم اشتہاری، تجزیاتی یا ٹریکنگ کوکیز استعمال نہیں کرتے، اس لیے کوکی کی اجازت مانگنے کی ضرورت نہیں۔`,
  sections: [
    {
      h: 'کوئی ٹریکنگ نہیں',
      p: [
        'ہم گوگل اینالیٹکس یا کوئی اور تجزیاتی آلہ، اشتہاری پکسل، سوشل میڈیا ٹریکر یا دوسری کمپنیوں کی کوکیز استعمال نہیں کرتے۔',
        'ہم دوسری ویب سائٹس پر آپ کا پیچھا نہیں کرتے اور اشتہارات کے لیے آپ کا کوئی خاکہ نہیں بناتے۔',
      ],
    },
    {
      h: 'ہم آپ کے براؤزر میں کیا رکھتے ہیں، اور کیوں',
      p: [
        'آپ کا لاگ اِن: تاکہ آپ ہر بار آنے پر سائن اِن رہیں۔ اس کے بغیر ہر صفحے پر دوبارہ سائن اِن کرنا پڑتا۔',
        'آپ کا ڈیٹا: آپ کے چیمبر کے مقدمات، کاغذات اور سیٹنگز کی ایک نقل آپ کے آلے پر رہتی ہے تاکہ ایپ جلد کھلے اور عدالت میں انٹرنیٹ کے بغیر بھی چلے۔ آپ اسے ترتیبات میں ایپ لاک سے محفوظ کر سکتے ہیں۔',
        'آپ کی ترجیحات: زبان (انگریزی یا اردو)، روشن یا گہرا رنگ، فہرستیں کیسے دکھیں، یاد دہانی کے انتخاب، آپ کے بُک مارکس اور ڈیش بورڈ کے وہ کارڈ جو آپ نے چھپائے۔',
        'یہ سب آپ کے براؤزر کی اپنی اسٹوریج (لوکل اسٹوریج اور IndexedDB) میں ہوتا ہے، ٹریکنگ کوکیز میں نہیں۔ یہ ایپ چلنے کے لیے لازمی ہیں، اسی لیے اجازت کے بینر کی ضرورت نہیں۔',
      ],
    },
    {
      h: 'اسے کیسے ہٹائیں',
      p: [
        'سائن آؤٹ کرنے سے آپ کا لاگ اِن ہٹ جاتا ہے۔ "آپ کا اکاؤنٹ" سے اکاؤنٹ مٹانے پر یہ آلہ بھی صاف ہو جاتا ہے، سوائے اس پریکٹس کے جو صرف اسی براؤزر میں محفوظ ہو (اس کے بارے میں صفحہ آپ سے پوچھتا ہے) اور اس کام کے جو یہ براؤزر استعمال کرنے والے دوسرے لوگوں نے ابھی نہیں بھیجا۔',
        'آپ کسی بھی وقت براؤزر کی سیٹنگز میں wakeelpropk.com کا سائٹ ڈیٹا خود بھی صاف کر سکتے ہیں۔ پھر ایپ دوبارہ سائن اِن کا کہے گی۔',
      ],
    },
    {
      h: 'اگر یہ بدلے',
      p: [
        'اگر ہم کبھی تجزیاتی آلہ یا کوئی ایسی کوکی شامل کریں جو لازمی نہ ہو، تو پہلے آپ کی اجازت لیں گے اور یہ صفحہ بدلیں گے۔',
        `سوالات: ${E}۔`,
      ],
    },
  ],
};

const refundsEn: LegalDoc = {
  title: 'Refund Policy',
  intro: `${OPERATOR} is free during the preview, so nothing is charged today. This policy sets out how refunds will work once paid plans and AI credits start. We will tell you the prices at least 30 days before anything becomes paid.`,
  sections: [
    {
      h: 'During the preview',
      p: ['Every plan is free while Wakeel Pro is in preview. We do not take card or bank details and nothing is charged.'],
    },
    {
      h: 'Plans (Solo, Chamber, Firm)',
      p: [
        'You can cancel at any time. You keep access until the end of the period you have paid for, and you are not charged again.',
        'If you ask within 7 days of your first payment for a plan, we refund that payment in full.',
        'After that, a part-used month or year is not refunded, except where the law requires it.',
      ],
    },
    {
      h: 'AI credits',
      p: [
        'Today credits cannot be bought: each plan includes a monthly number of credits per person, and we may give extra credits on request, free.',
        'Monthly credits you do not use are not refunded and do not carry over: they reset to your plan’s number on the 1st of each month. Extra credits we give stay until used. Credits included in a plan or given free have no cash value.',
        'If credits are sold later: credits you buy can be refunded within 7 days of purchase if none of them have been used. Credits that have been used are not refundable.',
      ],
    },
    {
      h: 'Mistakes and double charges',
      p: ['If you were charged by mistake or twice for the same thing, we refund the extra amount in full, whenever you tell us.'],
    },
    {
      h: 'How to ask for a refund',
      p: [
        `Write to ${E} from the email you sign in with, saying what was charged and when. We answer within 7 days.`,
        'Approved refunds go back to the way you paid (for example JazzCash, Easypaisa or bank) within 14 working days.',
      ],
    },
    {
      h: 'Your rights under the law',
      p: ['Nothing in this policy takes away a right you have under the consumer protection laws of Pakistan.'],
    },
  ],
};

const refundsUr: LegalDoc = {
  title: 'رقم کی واپسی کی پالیسی',
  intro: `${OPERATOR} پریویو کے دوران مفت ہے، اس لیے آج کوئی رقم وصول نہیں کی جاتی۔ یہ پالیسی بتاتی ہے کہ پیڈ پلان اور AI کریڈٹ شروع ہونے کے بعد رقم کی واپسی کیسے ہوگی۔ کسی چیز کی فیس شروع ہونے سے کم از کم 30 دن پہلے ہم آپ کو قیمت بتائیں گے۔`,
  sections: [
    {
      h: 'پریویو کے دوران',
      p: ['پریویو کے دوران ہر پلان مفت ہے۔ ہم کارڈ یا بینک کی تفصیل نہیں لیتے اور کوئی رقم وصول نہیں کی جاتی۔'],
    },
    {
      h: 'پلان (سولو، چیمبر، فرم)',
      p: [
        'آپ کسی بھی وقت منسوخ کر سکتے ہیں۔ جس مدت کی ادائیگی ہو چکی اس کے آخر تک رسائی رہے گی، اور دوبارہ رقم نہیں کٹے گی۔',
        'اگر آپ کسی پلان کی پہلی ادائیگی کے 7 دن کے اندر کہیں تو ہم وہ پوری رقم واپس کر دیں گے۔',
        'اس کے بعد جزوی استعمال شدہ مہینے یا سال کی رقم واپس نہیں ہوگی، سوائے اس کے کہ قانون تقاضا کرے۔',
      ],
    },
    {
      h: 'AI کریڈٹ',
      p: [
        'ابھی کریڈٹ خریدے نہیں جا سکتے: ہر پلان میں ہر شخص کے لیے ہر مہینے کچھ کریڈٹ شامل ہیں، اور درخواست پر ہم مفت اضافی کریڈٹ دے سکتے ہیں۔',
        'مہینے کے استعمال نہ ہونے والے کریڈٹ کی رقم واپس نہیں ہوتی اور وہ اگلے مہینے میں شامل نہیں ہوتے: ہر مہینے کی پہلی تاریخ کو وہ آپ کے پلان کی تعداد پر واپس آ جاتے ہیں۔ ہمارے دیے ہوئے اضافی کریڈٹ استعمال ہونے تک رہتے ہیں۔ پلان میں شامل یا مفت دیے گئے کریڈٹ کی کوئی نقد قیمت نہیں۔',
        'اگر بعد میں کریڈٹ فروخت ہوں: خریدے گئے کریڈٹ کی رقم خریداری کے 7 دن کے اندر واپس ہو سکتی ہے اگر ان میں سے کوئی استعمال نہ ہوا ہو۔ استعمال شدہ کریڈٹ کی رقم واپس نہیں ہوتی۔',
      ],
    },
    {
      h: 'غلطی یا دوہری کٹوتی',
      p: ['اگر غلطی سے یا ایک ہی چیز کے لیے دو بار رقم کٹ جائے تو جب بھی آپ بتائیں، زائد رقم پوری واپس کی جائے گی۔'],
    },
    {
      h: 'رقم کی واپسی کیسے مانگیں',
      p: [
        `جس ای میل سے آپ سائن اِن کرتے ہیں اس سے ${E} پر لکھیں کہ کیا اور کب کٹا۔ ہم 7 دن کے اندر جواب دیتے ہیں۔`,
        'منظور شدہ رقم 14 کاروباری دنوں میں اسی طریقے سے واپس جائے گی جس سے ادائیگی کی گئی تھی (مثلاً جاز کیش، ایزی پیسہ یا بینک)۔',
      ],
    },
    {
      h: 'قانون کے تحت آپ کے حقوق',
      p: ['اس پالیسی کی کوئی بات پاکستان کے صارفین کے تحفظ کے قوانین کے تحت آپ کا کوئی حق ختم نہیں کرتی۔'],
    },
  ],
};

export const LEGAL: Record<LegalKind, { en: LegalDoc; ur: LegalDoc }> = {
  terms: { en: termsEn, ur: termsUr },
  privacy: { en: privacyEn, ur: privacyUr },
  cookies: { en: cookiesEn, ur: cookiesUr },
  refunds: { en: refundsEn, ur: refundsUr },
};

/** Every legal page, for footers and cross-links. */
export const LEGAL_PAGES: { kind: LegalKind; href: string; en: string; ur: string }[] = [
  { kind: 'terms', href: '/terms/', en: 'Terms of Service', ur: 'شرائطِ استعمال' },
  { kind: 'privacy', href: '/privacy/', en: 'Privacy Policy', ur: 'پرائیویسی پالیسی' },
  { kind: 'cookies', href: '/cookies/', en: 'Cookie Policy', ur: 'کوکی پالیسی' },
  { kind: 'refunds', href: '/refunds/', en: 'Refund Policy', ur: 'رقم کی واپسی' },
];
