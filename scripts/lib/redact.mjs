/**
 * Personal numbers of parties, witnesses and counsel have no legal value, so they are not republished: mobile, passport
 * and identity card numbers, including the old 3-2-6 kind and the courts' many ways of spacing them.
 */
const PATTERNS = [
  // 0300-1234567, 0320- 1234567, 0300 123 4567, 0335-8 123456, +92 300 1234567, 923001234567; also run into a word ("No0300-1234567").
  /(?:\+92[\s-]{0,2}|(?<!\d)(?:00)?92[\s-]{0,2}|(?<!\d)0)3\d{2}\s?[-–—]?\s?(?:\d{7}|\d{3}[\s-]\d{4}|\d{4}[\s-]\d{3}|\d[\s-]\d{6})(?!\d)/g,
  // 71501-1234567-1, with any dash and stray spaces; also with a digit missing or extra in the middle.
  /(?<!\d)\d{5} ?[-–—.] ?\d{6,8} ?[-–—.] ?\d(?!\d)/g,
  // The first dash one place late: 173011-123456-1.
  /(?<!\d)\d{6} ?[-–—] ?\d{6} ?[-–—] ?\d(?!\d)/g,
  // The last dash left out: 17301- 12345678.
  /(?<!\d)\d{5} ?- ?\d{8}(?!\d)/g,
  // Old national identity cards: 101-54-123456.
  /(?<!\d)\d{3} ?- ?\d{2} ?- ?\d{6}(?!\d)/g,
];
// Anything long enough after "CNIC" (also typed "CINC"), "NIC", "identity card" or "driving licence" (often the same
// number), however it is punctuated.
const LABELLED = /(\b(?:C\.?N\.?I\.?C|C\.?I\.?N\.?C|N\.?I\.?C|identity card|I\.?D\.? ?card|driving licen[cs]e)(?![a-z])[^0-9"\n[\]]{0,30})(\d[\d \-–—./]{8,18}\d)/gi;
const REMOVED = '[number removed]';

// A passport number has one to three letters: only near the word, since a cheque or a form has the same kind of number.
const PASSPORT = /(\bpassports?\b[^0-9\n[\]]{0,45}?)\b([A-Z]{1,3} ?[-–—.]? ?\d{6,8})\b(?!-\d)/gi;
const PASSPORT_LIKE = /\b[A-Z]{2} ?[-–—.]? ?\d{6,7}\b(?!-\d)|(?<=\[number removed\] (?:and|&|or) )[A-Z] ?-? ?\d{6,8}\b/g;

function redactPassports(text) {
  if (!/passport/i.test(text)) return text;
  // The same number is often given again further on ("… Passport No. E123456 … the said E123456 …").
  const known = new Set([...text.matchAll(PASSPORT)].map((m) => m[2]).filter((n) => /^[A-Z]/.test(n)));
  return [...known].reduce((out, number) => out.replaceAll(number, REMOVED), text).replace(PASSPORT_LIKE, REMOVED);
}

export const redactPersonal = (text) =>
  redactPassports(
    PATTERNS.reduce((out, pattern) => out.replace(pattern, REMOVED), text).replace(LABELLED, (all, label, number) =>
      number.replace(/\D/g, '').length >= 10 ? label + REMOVED : all),
  );

// A card number broken over two lines: "… CNIC 71501-" then "1234567-1 …".
const HEAD = /(?<!\d)\d{5} ?- ?(?:\d{7} ?- ?)?$/;
const TAIL = /^\s*(?:\d{7} ?- ?)?\d(?!\d)/;

// The number alone on the next line, after "… bearing CNIC No."
const LABEL = /\b(?:C\.?N\.?I\.?C|N\.?I\.?C|identity card)\.? ?(?:no\.?|number|#)? ?:? ?$/i;
const NUMBER = /^\s*\d(?:[ \-–—]?\d){12}(?!\d)/;

/**
 * A judgment's row in the list, which anyone can open without signing in, with no personal number in it. `redacted` is
 * set, so that the page says so, when a number was removed from the row or (the second argument) from the text.
 */
export function redactRow(row, redacted = false) {
  const clean = Object.fromEntries(['title', 'caseNo', 'summary'].map((key) => [key, redactPersonal(row[key] ?? '')]));
  const hit = redacted || Object.entries(clean).some(([key, value]) => value !== (row[key] ?? ''));
  return { ...row, ...clean, ...(hit ? { redacted: true } : {}) };
}

/** Redact a judgment's lines or paragraphs, numbers split between two of them included. */
export function redactLines(lines) {
  const out = lines.map(redactPersonal);
  for (let i = 0; i + 1 < out.length; i++) {
    if (LABEL.test(out[i])) out[i + 1] = out[i + 1].replace(NUMBER, REMOVED);
    const head = out[i].match(HEAD)?.[0];
    const tail = out[i + 1].match(TAIL)?.[0];
    if (!head || !tail || !/^\d{5}-\d{7}-\d$/.test((head + tail).replace(/\s/g, ''))) continue;
    out[i] = out[i].slice(0, -head.length) + REMOVED;
    out[i + 1] = out[i + 1].slice(tail.length).trimStart();
  }
  return out;
}
