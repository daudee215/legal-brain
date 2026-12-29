/** English and Urdu strings for the court-fee calculator. Keys are prefixed `fee.`. */
export const FEES = {
  'fee.title': { en: 'Court fee calculator', ur: 'کورٹ فیس کیلکولیٹر' },
  'fee.place': { en: 'Where are you filing?', ur: 'آپ کہاں دائر کر رہے ہیں؟' },
  'fee.place.punjab': { en: 'Punjab', ur: 'پنجاب' },
  'fee.place.ict': { en: 'Islamabad (ICT)', ur: 'اسلام آباد (آئی سی ٹی)' },
  'fee.place.kp': { en: 'Khyber Pakhtunkhwa', ur: 'خیبر پختونخوا' },
  'fee.place.notYet': {
    en: 'Sindh and Balochistan are not covered yet: their official codes publish the amendments, not one current schedule.',
    ur: 'سندھ اور بلوچستان ابھی شامل نہیں: ان کے سرکاری کوڈ صرف ترامیم شائع کرتے ہیں، ایک موجودہ شیڈول نہیں۔',
  },
  'fee.rateKp': { en: '7.5% of the value, at least Rs 500 and at most Rs 15,000', ur: 'مالیت کا 7.5 فیصد، کم از کم 500 اور زیادہ سے زیادہ 15,000 روپے' },
  'fee.minimumKp': { en: 'The Rs 500 minimum applies.', ur: '500 روپے کی کم از کم حد لاگو ہے۔' },
  'fee.exemptKp': {
    en: 'A civil case of up to Rs 25,000: the KP Court Fees (Abolition) Ordinance, 1978, s.2(b) says no court fee is payable (unless the court finds the claim false and frivolous, s.2A).',
    ur: '25,000 روپے تک کا دیوانی مقدمہ: خیبر پختونخوا کورٹ فیس (تنسیخ) آرڈیننس 1978، دفعہ 2(ب) کے تحت کوئی کورٹ فیس نہیں (جب تک عدالت دعوے کو جھوٹا اور بے بنیاد نہ پائے، دفعہ 2الف)۔',
  },
  'fee.sourceKp': {
    en: 'From the Court Fees Act, 1870, Schedule I, No. 1 as substituted by the KP Finance Act 2011, in the KP Code’s text, checked {date}. No later KP Finance Act on the KP Code changes it (2012 and 2023 are not published there). Check before filing.',
    ur: 'کورٹ فیس ایکٹ 1870، شیڈول اول، نمبر 1 سے، جیسا کہ خیبر پختونخوا فنانس ایکٹ 2011 نے بدلا، کے پی کوڈ کے متن کے مطابق، تاریخِ جانچ {date}۔ کے پی کوڈ پر بعد کا کوئی فنانس ایکٹ اسے نہیں بدلتا (2012 اور 2023 وہاں شائع نہیں)۔ دائر کرنے سے پہلے تصدیق کر لیں۔',
  },
  'fee.rateIct': { en: 'Slab scale of the federal Schedule I, at most Rs 3,000', ur: 'وفاقی شیڈول اول کی سلیب شرح، زیادہ سے زیادہ 3,000 روپے' },
  'fee.cappedIct': { en: 'The Rs 3,000 maximum applies.', ur: '3,000 روپے کی حد لاگو ہے۔' },
  'fee.s35aMore': {
    en: 'Section 35A of the Act makes the fee 15% more on a suit above Rs 15,000. That is not added here: ask the filing office how it is applied before you pay.',
    ur: 'ایکٹ کی دفعہ 35-اے کے تحت 15,000 روپے سے زیادہ مالیت کے دعوے کی فیس 15 فیصد زیادہ ہے۔ یہ یہاں شامل نہیں: ادائیگی سے پہلے دفتر سے پوچھ لیں کہ یہ کیسے لگتی ہے۔',
  },
  'fee.s35aLess': {
    en: 'Section 35A of the Act makes the fee 15% less on a suit above Rs 2,000 and up to Rs 15,000. That is not taken off here: ask the filing office how it is applied before you pay.',
    ur: 'ایکٹ کی دفعہ 35-اے کے تحت 2,000 روپے سے زیادہ اور 15,000 روپے تک مالیت کے دعوے کی فیس 15 فیصد کم ہے۔ یہ یہاں منہا نہیں کی گئی: ادائیگی سے پہلے دفتر سے پوچھ لیں کہ یہ کیسے لگتی ہے۔',
  },
  'fee.sourceIct': {
    en: 'From the Court Fees Act, 1870, Schedule I, as published by Pakistan Code (the federal text, which applies in Islamabad), checked {date}. Check the current schedule before filing.',
    ur: 'کورٹ فیس ایکٹ 1870، شیڈول اول سے، جیسا کہ پاکستان کوڈ نے شائع کیا (وفاقی متن، جو اسلام آباد میں نافذ ہے)، تاریخِ جانچ {date}۔ دائر کرنے سے پہلے موجودہ شیڈول دیکھ لیں۔',
  },
  'fee.kind': { en: 'What are you filing?', ur: 'آپ کیا دائر کر رہے ہیں؟' },
  'fee.kind.plaint': { en: 'Plaint (or written statement with a set-off or counter-claim)', ur: 'دعویٰ (یا جوابِ دعویٰ جس میں مجرائی یا جوابی دعویٰ ہو)' },
  'fee.kind.appeal': { en: 'Memorandum of appeal or cross-objection', ur: 'میمو اپیل یا کراس آبجیکشن' },
  'fee.kind.possession-s9': { en: 'Plaint in a suit for possession under s.9 Specific Relief Act', ur: 'دفعہ 9 قانونِ دادرسیِ خاص کے تحت قبضے کا دعویٰ' },
  'fee.kind.review-early': { en: 'Review of judgment, before the 90th day from the decree', ur: 'نظرِ ثانی، ڈگری سے 90ویں دن سے پہلے' },
  'fee.kind.review-late': { en: 'Review of judgment, on or after the 90th day from the decree', ur: 'نظرِ ثانی، ڈگری سے 90ویں دن یا اس کے بعد' },
  'fee.value': { en: 'Value of the subject-matter (Rs)', ur: 'مالیتِ دعویٰ (روپے)' },
  'fee.result': { en: 'Court fee', ur: 'کورٹ فیس' },
  'fee.rate': { en: '7.5% of the value, at most Rs 15,000, rounded to the nearest 50 paisa', ur: 'مالیت کا 7.5 فیصد، زیادہ سے زیادہ 15,000 روپے، قریب ترین 50 پیسے تک' },
  'fee.half': { en: 'Half of the fee on a plaint of this value (Rs {full})', ur: 'اس مالیت کے دعوے کی فیس (Rs {full}) کا نصف' },
  'fee.capped': { en: 'The Rs 15,000 maximum applies.', ur: '15,000 روپے کی حد لاگو ہے۔' },
  'fee.exempt': {
    en: 'A civil suit of up to Rs 25,000: the Punjab Court Fees (Abolition) Ordinance, 1983 may abolish the fee. Read the Ordinance.',
    ur: '25,000 روپے تک کا دیوانی دعویٰ: پنجاب کورٹ فیس (تنسیخ) آرڈیننس 1983 کے تحت فیس ختم ہو سکتی ہے۔ آرڈیننس پڑھ لیں۔',
  },
  'fee.source': {
    en: 'From the Court Fees Act, 1870, Schedule I, as published by the Punjab Code (amended up to the Punjab Finance Act 2024), checked {date}. Check the current schedule before filing; other provinces have their own rates.',
    ur: 'کورٹ فیس ایکٹ 1870، شیڈول اول سے، جیسا کہ پنجاب کوڈ نے شائع کیا (پنجاب فنانس ایکٹ 2024 تک ترامیم کے ساتھ)، تاریخِ جانچ {date}۔ دائر کرنے سے پہلے موجودہ شیڈول دیکھ لیں؛ دوسرے صوبوں کی شرحیں الگ ہیں۔',
  },
  'fee.official': { en: 'Official text', ur: 'سرکاری متن' },
};
