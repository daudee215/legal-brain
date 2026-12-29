/**
 * "Start in 10 minutes": the one-page guide a new lawyer gets on WhatsApp or on paper (/start/).
 * Menu names here must match the app's own labels (tests/unit/startGuide.test.ts checks the main ones).
 */
export interface GuideStep {
  h: string;
  p: string;
  link?: { href: string; label: string };
}

export interface Guide {
  title: string;
  intro: string;
  steps: GuideStep[];
  tipsTitle: string;
  tips: string[];
  help: string;
  print: string;
}

export const START_GUIDE: { en: Guide; ur: Guide } = {
  en: {
    title: 'Start in 10 minutes',
    intro:
      'Wakeel Pro keeps your cases, hearings, cause lists, clients and fees in one place, on your phone and your computer. These steps take about ten minutes. You can do them on a phone.',
    steps: [
      {
        h: 'Make your account',
        p: 'Open wakeelpropk.com in Chrome and press Sign up. Use an email you check. On a phone, open the browser menu and choose "Add to Home screen" so Wakeel Pro opens like an app.',
        link: { href: '/signup/', label: 'Sign up' },
      },
      {
        h: 'Name your chamber',
        p: 'Give your chamber or firm a name and your own name as it should appear. You are its senior. Working alone? Choose the Solo plan; you can change it later.',
      },
      {
        h: 'Add your cases',
        p: 'Cases & Clients → Add case. Case number, title, court and the next date are enough to begin. Have many cases in Excel? Settings → Data & Backup brings them all in at once.',
      },
      {
        h: 'Record today’s hearing',
        p: 'On Today, press Record outcome on a case: what happened and the next date. Then press "Tell the client on WhatsApp" to send them the update in English or Urdu.',
      },
      {
        h: 'Check the cause list',
        p: 'Daily Cause List brings in the court’s list for a day and marks which of your cases are fixed, with court room and serial number.',
      },
      {
        h: 'Turn on phone reminders',
        p: 'Your account → Hearing reminders on this phone. You get a reminder the night before and the morning of each hearing.',
      },
      {
        h: 'Put your letterhead on',
        p: 'Settings → Chamber profile (Look and feel if you work alone): your address, phone and logo go on receipts, reports and invoices. Add NTN and sales tax there if you are registered.',
      },
      {
        h: 'Bring in your junior and clerk',
        p: 'Chamber → Send invite, then send them the invite link; each person signs up with their own email and sees only what their role allows.',
      },
    ],
    tipsTitle: 'Good to know',
    tips: [
      'It works without internet. Changes are saved on the device and sent when the connection is back.',
      'Everything is in English and Urdu: press اردو at the top to switch.',
      'Your data is private to your chamber and backed up every night.',
      'The First steps card on the Dashboard ticks itself off as you go.',
    ],
    help: 'Stuck, or something wrong? Press your picture at the top right → "Report a problem / suggest". It comes straight to us, and we read every message.',
    print: 'Print this page',
  },
  ur: {
    title: '10 منٹ میں شروع کریں',
    intro:
      'Wakeel Pro آپ کے مقدمات، پیشیاں، کاز لسٹ، موکل اور فیس ایک جگہ رکھتا ہے، فون پر بھی اور کمپیوٹر پر بھی۔ یہ قدم تقریباً دس منٹ لیتے ہیں، اور فون پر بھی ہو سکتے ہیں۔',
    steps: [
      {
        h: 'اپنا اکاؤنٹ بنائیں',
        p: 'کروم میں wakeelpropk.com کھولیں اور Sign up دبائیں۔ وہ ای میل استعمال کریں جو آپ دیکھتے ہیں۔ فون پر براؤزر کے مینو سے \u2068Add to Home screen\u2069 چنیں تاکہ Wakeel Pro ایپ کی طرح کھلے۔',
        link: { href: '/signup/', label: 'سائن اپ' },
      },
      {
        h: 'اپنے چیمبر کا نام رکھیں',
        p: 'اپنے چیمبر یا فرم کا نام اور اپنا نام لکھیں جیسا دکھنا چاہیے۔ آپ اس کے سینئر ہیں۔ اکیلے کام کرتے ہیں؟ سولو پلان چنیں؛ بعد میں بدل سکتے ہیں۔',
      },
      {
        h: 'اپنے مقدمات درج کریں',
        p: 'مقدمات اور موکل ← نیا مقدمہ۔ شروع کرنے کے لیے مقدمہ نمبر، عنوان، عدالت اور اگلی تاریخ کافی ہیں۔ بہت سے مقدمات ایکسل میں ہیں؟ ترتیبات ← ڈیٹا اور بیک اپ سے سب ایک ساتھ آ جاتے ہیں۔',
      },
      {
        h: 'آج کی پیشی درج کریں',
        p: '"آج" پر کسی مقدمے میں "کارروائی درج کریں" دبائیں: کیا ہوا اور اگلی تاریخ۔ پھر "موکل کو واٹس ایپ پر بتائیں" دبا کر اردو یا انگریزی میں اطلاع بھیجیں۔',
      },
      {
        h: 'کاز لسٹ دیکھیں',
        p: 'روزانہ کاز لسٹ کسی دن کی عدالتی لسٹ لاتی ہے اور بتاتی ہے کہ آپ کے کون سے مقدمات لگے ہیں، کمرہ نمبر اور سیریل نمبر کے ساتھ۔',
      },
      {
        h: 'فون پر یاد دہانی آن کریں',
        p: 'آپ کا اکاؤنٹ ← اس فون پر پیشی کی یاد دہانی۔ ہر پیشی سے پہلی رات اور اسی صبح یاد دہانی آتی ہے۔',
      },
      {
        h: 'اپنا لیٹر ہیڈ لگائیں',
        p: 'ترتیبات ← چیمبر کا تعارف (اکیلے کام کرتے ہیں تو ظاہری شکل): آپ کا پتہ، فون اور لوگو رسیدوں، رپورٹس اور انوائس پر آتا ہے۔ اگر رجسٹرڈ ہیں تو وہیں این ٹی این اور سیلز ٹیکس لکھیں۔',
      },
      {
        h: 'اپنے جونیئر اور منشی کو شامل کریں',
        p: 'چیمبر ← دعوت بھیجیں، پھر انہیں دعوتی لنک بھیجیں؛ ہر شخص اپنی ای میل سے سائن اپ کرتا ہے اور صرف وہی دیکھتا ہے جس کی اس کے عہدے کو اجازت ہے۔',
      },
    ],
    tipsTitle: 'جاننے کی باتیں',
    tips: [
      'انٹرنیٹ کے بغیر بھی چلتا ہے۔ تبدیلیاں آلے پر محفوظ رہتی ہیں اور انٹرنیٹ آنے پر بھیج دی جاتی ہیں۔',
      'سب کچھ اردو اور انگریزی میں ہے: اوپر English / اردو دبا کر بدلیں۔',
      'آپ کا ڈیٹا صرف آپ کے چیمبر کا ہے اور ہر رات اس کا بیک اپ بنتا ہے۔',
      'ڈیش بورڈ پر "پہلے قدم" کارڈ ساتھ ساتھ خود نشان لگاتا جاتا ہے۔',
    ],
    help: 'کہیں رک گئے، یا کچھ غلط ہے؟ اوپر دائیں اپنی تصویر دبائیں ← "مسئلہ بتائیں / تجویز دیں"۔ پیغام سیدھا ہمیں آتا ہے اور ہم ہر پیغام پڑھتے ہیں۔',
    print: 'یہ صفحہ پرنٹ کریں',
  },
};
