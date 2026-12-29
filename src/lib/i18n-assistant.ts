import type { Entry } from './i18n-dict';

/** English and Urdu for the AI assistant page and its operator card. */
export const ASSISTANT = {
  'assistant.title': { en: 'AI Legal Assistant', ur: 'اے آئی قانونی معاون' },
  'assistant.subtitle': {
    en: 'Ask in English or Urdu. Answers are drawn from the judgments and statutes in Wakeel Pro, with citations you can open.',
    ur: 'انگریزی یا اردو میں پوچھیں۔ جواب Wakeel Pro میں موجود فیصلوں اور قوانین سے دیا جاتا ہے، ایسے حوالوں کے ساتھ جنہیں آپ کھول سکتے ہیں۔',
  },
  'assistant.signIn.title': { en: 'Sign in to use the AI assistant', ur: 'اے آئی معاون استعمال کرنے کے لیے سائن اِن کریں' },
  // Whether the assistant works can only be asked with an account, so a signed-out visitor is told here. Take this out when the AI key is set.
  'assistant.signIn.body': {
    en: 'The assistant is not switched on yet. When it is, it will work with your own account, so your credits and questions stay private to you. The practice on this device is not affected.',
    ur: 'معاون ابھی شروع نہیں ہوا۔ شروع ہونے پر یہ آپ کے اپنے اکاؤنٹ سے چلے گا، تاکہ آپ کے کریڈٹ اور سوالات صرف آپ تک رہیں۔ اس آلے پر موجود پریکٹس پر کوئی اثر نہیں پڑتا۔',
  },
  'assistant.signIn.button': { en: 'Sign in', ur: 'سائن اِن کریں' },
  'assistant.setup.title': { en: 'AI is being set up', ur: 'اے آئی ابھی تیار کیا جا رہا ہے' },
  'assistant.setup.body': {
    en: 'The assistant is not switched on yet. Until then, search Case Law and Laws & Statutes for authorities.',
    ur: 'معاون ابھی شروع نہیں ہوا۔ تب تک حوالوں کے لیے کیس لا اور قوانین میں تلاش کریں۔',
  },
  'assistant.retry': { en: 'Try again', ur: 'دوبارہ کوشش کریں' },
  'assistant.loading': { en: 'Checking your credits…', ur: 'آپ کے کریڈٹ دیکھے جا رہے ہیں…' },
  'assistant.credits': { en: '{n} credits left this month', ur: 'اس مہینے {n} کریڈٹ باقی' },
  'assistant.creditsBonus': { en: '{n} credits left ({b} bonus)', ur: '{n} کریڈٹ باقی ({b} اضافی)' },
  'assistant.resets': { en: 'Resets to {a} on {date}', ur: '{date} کو دوبارہ {a} ہو جائیں گے' },
  'assistant.label': { en: 'Your question', ur: 'آپ کا سوال' },
  'assistant.placeholder': {
    en: 'e.g. When can bail be granted on the ground of further inquiry?',
    ur: 'مثلاً: مزید انکوائری کی بنیاد پر ضمانت کب ملتی ہے؟',
  },
  'assistant.ask': { en: 'Ask', ur: 'پوچھیں' },
  'assistant.asking': { en: 'Searching the library and writing an answer…', ur: 'لائبریری میں تلاش اور جواب لکھا جا رہا ہے…' },
  'assistant.costNote': {
    en: '1 credit per question (2 for a very long answer). A common question answered before is free.',
    ur: 'ہر سوال پر 1 کریڈٹ (بہت لمبے جواب پر 2)۔ پہلے سے جواب دیا گیا عام سوال مفت ہے۔',
  },
  'assistant.privacyNote': {
    en: 'Your question and the matching library passages are sent to Anthropic (Claude) to write the answer. Avoid typing client names or personal details. Your chats are kept only on this device.',
    ur: 'جواب لکھنے کے لیے آپ کا سوال اور لائبریری کے متعلقہ اقتباسات Anthropic (Claude) کو بھیجے جاتے ہیں۔ موکل کے نام یا ذاتی تفصیل نہ لکھیں۔ آپ کی گفتگو صرف اسی آلے پر رہتی ہے۔',
  },
  'assistant.out.title': { en: 'You have used this month’s AI credits', ur: 'اس مہینے کے اے آئی کریڈٹ ختم ہو گئے' },
  'assistant.out.body': {
    en: 'Your credits reset to {a} on {date}. If you need more before then, ask us.',
    ur: '{date} کو آپ کے کریڈٹ دوبارہ {a} ہو جائیں گے۔ اس سے پہلے مزید چاہییں تو ہم سے پوچھیں۔',
  },
  'assistant.out.request': { en: 'Request more credits', ur: 'مزید کریڈٹ کی درخواست' },
  'assistant.sources': { en: 'Sources from the library', ur: 'لائبریری کے حوالے' },
  'assistant.noSources': {
    en: 'No matching passages were found in the library, so this answer is not grounded on a source.',
    ur: 'لائبریری میں کوئی متعلقہ اقتباس نہیں ملا، اس لیے یہ جواب کسی حوالے پر مبنی نہیں۔',
  },
  'assistant.notCited': {
    en: 'This answer does not cite any passage from the library, so it is not grounded on a source.',
    ur: 'اس جواب میں لائبریری کے کسی اقتباس کا حوالہ نہیں، اس لیے یہ کسی حوالے پر مبنی نہیں۔',
  },
  'assistant.unusedSources': { en: 'Also found, not used in this answer', ur: 'یہ بھی ملے، مگر اس جواب میں استعمال نہیں ہوئے' },
  'assistant.disclaimer': {
    en: 'Not legal advice. AI answers can be wrong: verify against the official text before relying on it.',
    ur: 'یہ قانونی مشورہ نہیں۔ اے آئی کا جواب غلط ہو سکتا ہے: انحصار سے پہلے سرکاری متن سے تصدیق کریں۔',
  },
  'assistant.cached': { en: 'Saved answer: no credit used', ur: 'محفوظ جواب: کوئی کریڈٹ استعمال نہیں ہوا' },
  'assistant.truncated': { en: 'The answer was cut short. Ask a narrower question for the rest.', ur: 'جواب ادھورا رہ گیا۔ باقی کے لیے مختصر سوال پوچھیں۔' },
  'assistant.refused': { en: 'The assistant could not answer this question. No credit was used.', ur: 'معاون اس سوال کا جواب نہیں دے سکا۔ کوئی کریڈٹ استعمال نہیں ہوا۔' },
  'assistant.error': {
    en: 'Something went wrong and the answer did not come through. No credit was used. Please try again.',
    ur: 'کچھ خرابی ہوئی اور جواب نہیں آیا۔ کوئی کریڈٹ استعمال نہیں ہوا۔ دوبارہ کوشش کریں۔',
  },
  'assistant.lost': {
    en: 'The connection dropped before the answer arrived. A credit may have been used. Check your connection, then ask again.',
    ur: 'جواب آنے سے پہلے کنکشن ٹوٹ گیا۔ ہو سکتا ہے ایک کریڈٹ استعمال ہو گیا ہو۔ اپنا کنکشن دیکھیں، پھر دوبارہ پوچھیں۔',
  },
  'assistant.offline': { en: 'You are offline. Connect to the internet to ask the assistant.', ur: 'آپ آف لائن ہیں۔ معاون سے پوچھنے کے لیے انٹرنیٹ سے جڑیں۔' },
  'assistant.signedOut': { en: 'Your sign-in has expired. Please sign in again.', ur: 'آپ کا سائن اِن ختم ہو گیا۔ دوبارہ سائن اِن کریں۔' },
  'assistant.history': { en: 'Your questions (kept on this device only)', ur: 'آپ کے سوالات (صرف اسی آلے پر)' },
  'assistant.clear': { en: 'Clear chats on this device', ur: 'اس آلے سے گفتگو مٹائیں' },
  'assistant.kind.judgment': { en: 'Judgment', ur: 'فیصلہ' },
  'assistant.kind.statute': { en: 'Statute summary', ur: 'قانون کا خلاصہ' },
  'assistant.you': { en: 'You asked', ur: 'آپ کا سوال' },
  'admin.ai.title': { en: 'AI assistant this month', ur: 'اس مہینے اے آئی معاون' },
  'admin.ai.note': { en: 'Counts only. Nobody, including us, can read people’s questions here.', ur: 'صرف تعداد۔ یہاں کسی کے سوالات کوئی نہیں پڑھ سکتا، ہم بھی نہیں۔' },
  'admin.ai.questions': { en: 'Questions', ur: 'سوالات' },
  'admin.ai.cached': { en: 'Saved answers', ur: 'محفوظ جوابات' },
  'admin.ai.credits': { en: 'Credits used', ur: 'استعمال شدہ کریڈٹ' },
  'admin.ai.people': { en: 'People', ur: 'افراد' },
  'admin.ai.tokens': { en: 'Tokens in / out', ur: 'ٹوکن اندر / باہر' },
  'admin.ai.notSetUp': { en: 'Run supabase/ai.sql to see AI usage.', ur: 'اے آئی کا استعمال دیکھنے کے لیے supabase/ai.sql چلائیں۔' },
  'admin.ai.grant': { en: 'Give bonus credits', ur: 'اضافی کریڈٹ دیں' },
  'admin.ai.email': { en: 'Their sign-in email', ur: 'ان کی سائن اِن ای میل' },
  'admin.ai.amount': { en: 'Credits', ur: 'کریڈٹ' },
  'admin.ai.granting': { en: 'Giving…', ur: 'دیے جا رہے ہیں…' },
  'admin.ai.granted': { en: '{email} now has {n} bonus credits.', ur: '{email} کے پاس اب {n} اضافی کریڈٹ ہیں۔' },
} satisfies Record<string, Entry>;
