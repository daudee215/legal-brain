/**
 * Common Urdu legal words → the English our library is written in. Used by the assistant's keyword retrieval and
 * to give Smart search's model an English hint for Urdu queries (its Urdu ↔ English matching is weaker than its
 * English ↔ English matching).
 *
 * Words are matched whole, because کورٹ (court) and رپورٹ (report) end in the letters of رٹ (writ). The plural endings in
 * ENDINGS are allowed on every word; any other form is listed after a "|".
 */
export const URDU_GLOSSARY: [string, string[]][] = [
  ['ضمانت|ضمانتی', ['bail']],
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
  ['کرایہ دار|کرایہ داری', ['tenant']],
  ['مالک مکان', ['landlord']],
  ['بے دخلی', ['ejectment', 'eviction']],
  ['وراثت|وراثتی', ['inheritance', 'succession']],
  ['جائیداد', ['property']],
  ['زمین|زمیندار', ['land']],
  ['معاہدہ', ['contract', 'agreement']],
  ['دھوکہ', ['cheating', 'fraud']],
  ['چیک', ['cheque', '489-f']],
  ['حکم امتناعی', ['injunction']],
  ['اپیل|اپیلانٹ', ['appeal']],
  ['نظرثانی|نظر ثانی', ['review']],
  ['نگرانی', ['revision']],
  ['رٹ', ['writ', '199']],
  ['آئین|آئینی', ['constitution']],
  ['ایف آئی آر', ['fir', '154']],
  ['منشیات', ['narcotics']],
  ['گواہ|گواہان|گواہی', ['witness']],
  ['شہادت', ['evidence']],
  ['میعاد', ['limitation']],
  ['ہراسانی', ['harassment']],
  ['ملازمت', ['service', 'employment']],
  ['پنشن|پنشنر|پنشنرز', ['pension']],
  ['ٹیکس|ٹیکسز', ['tax']],
  ['ڈکیتی', ['dacoity', 'robbery']],
  ['چوری', ['theft']],
  ['اغوا|اغواء|اغواکار', ['abduction', 'kidnapping']],
  ['زنا', ['zina']],
  ['دفعہ', ['section']],
  ['بچے', ['child', 'minor']],
  ['ماں', ['mother']],
  ['عورت', ['woman']],
  ['ملزم|ملزمہ|ملزمان', ['accused']],
  ['پولیس', ['police']],
];

/** ضمانت → ضمانتیں, گواہ → گواہوں, چوری → چوریاں. */
const ENDINGS = ['', 'یں', 'وں', 'اں'];

/** The words of a text, without vowel marks (نظرِ ثانی is نظر ثانی) and with Arabic letter forms made Urdu. */
const wordsOf = (text: string) =>
  text
    .normalize('NFC')
    .replace(/[\p{M}\u0640]/gu, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .split(/[^\p{L}]+/u)
    .filter(Boolean);

/** Is `term` (one or more words) in `words`, in order? Only its last word may carry a plural ending. */
function hasTerm(words: string[], term: string[]): boolean {
  const last = term.length - 1;
  return words.some((_, at) => term.every((w, i) => (i < last ? words[at + i] === w : ENDINGS.some((e) => words[at + i] === w + e))));
}

/** English words for the Urdu legal terms in `text` (in glossary order, without repeats). */
export function urduToEnglish(text: string): string[] {
  const words = wordsOf(text);
  const out = new Set<string>();
  for (const [forms, en] of URDU_GLOSSARY) if (forms.split('|').some((f) => hasTerm(words, f.split(' ')))) en.forEach((w) => out.add(w));
  return [...out];
}

/** The text Smart search embeds: an Urdu query gets its glossary English words added, e.g. "ضمانت کب ملے گی (bail)". */
export function withEnglishHint(text: string): string {
  const en = urduToEnglish(text);
  return en.length ? `${text} (${en.join(' ')})` : text;
}
