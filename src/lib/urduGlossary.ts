/**
 * Common Urdu legal words → the English our library is written in. Used by the assistant's keyword retrieval and
 * to give Smart search's model an English hint for Urdu queries (its Urdu ↔ English matching is weaker than its
 * English ↔ English matching).
 */
export const URDU_GLOSSARY: [string, string[]][] = [
  ['ضمانت', ['bail']],
  ['قبل از گرفتاری', ['pre-arrest', 'bail']],
  ['قتل', ['qatl', 'murder', '302']],
  ['طلاق', ['talaq', 'divorce']],
  ['خلع', ['khula']],
  ['نان نفقہ', ['maintenance']],
  ['خرچہ', ['maintenance']],
  ['حضانت', ['custody']],
  ['تحویل', ['custody']],
  ['حوالگی', ['custody']],
  ['کرایہ', ['rent', 'tenant']],
  ['کرایہ دار', ['tenant']],
  ['مالک مکان', ['landlord']],
  ['بے دخلی', ['ejectment', 'eviction']],
  ['وراثت', ['inheritance', 'succession']],
  ['جائیداد', ['property']],
  ['زمین', ['land']],
  ['معاہدہ', ['contract', 'agreement']],
  ['دھوکہ', ['cheating', 'fraud']],
  ['چیک', ['cheque', '489-f']],
  ['حکم امتناعی', ['injunction']],
  ['اپیل', ['appeal']],
  ['نظرثانی', ['revision', 'review']],
  ['رٹ', ['writ', '199']],
  ['آئین', ['constitution']],
  ['ایف آئی آر', ['fir', '154']],
  ['منشیات', ['narcotics']],
  ['گواہ', ['witness']],
  ['شہادت', ['evidence']],
  ['میعاد', ['limitation']],
  ['ہراسانی', ['harassment']],
  ['ملازمت', ['service', 'employment']],
  ['پنشن', ['pension']],
  ['ٹیکس', ['tax']],
  ['ڈکیتی', ['dacoity', 'robbery']],
  ['چوری', ['theft']],
  ['اغوا', ['abduction', 'kidnapping']],
  ['زنا', ['zina']],
  ['دفعہ', ['section']],
  ['بچے', ['child', 'minor']],
  ['ماں', ['mother']],
  ['عورت', ['woman']],
  ['ملزم', ['accused']],
  ['پولیس', ['police']],
];

/** English words for the Urdu legal terms in `text` (in glossary order, without repeats). */
export function urduToEnglish(text: string): string[] {
  const out = new Set<string>();
  for (const [ur, en] of URDU_GLOSSARY) if (text.includes(ur)) en.forEach((w) => out.add(w));
  return [...out];
}

/** The text Smart search embeds: an Urdu query gets its glossary English words added, e.g. "ضمانت کب ملے گی (bail)". */
export function withEnglishHint(text: string): string {
  const en = urduToEnglish(text);
  return en.length ? `${text} (${en.join(' ')})` : text;
}
