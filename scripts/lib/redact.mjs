/**
 * Personal numbers of parties, witnesses and counsel have no legal value, so they are not republished: mobile
 * numbers and identity card numbers, including the old 3-2-6 kind and the courts' many ways of spacing them.
 */
const PATTERNS = [
  /(?:\+92[\s-]?|\b0)3\d{2}[\s-]?\d{7}\b/g,
  // 71501-1234567-1, with any dash and stray spaces; also with a digit missing or extra in the middle.
  /(?<!\d)\d{5} ?[-–—.] ?\d{6,8} ?[-–—.] ?\d(?!\d)/g,
  // The last dash left out: 17301- 91363335.
  /(?<!\d)\d{5} ?- ?\d{8}(?!\d)/g,
  // Old national identity cards: 101-54-532837.
  /(?<!\d)\d{3} ?- ?\d{2} ?- ?\d{6}(?!\d)/g,
];
// Anything long enough after "CNIC", "NIC" or "identity card", however it is punctuated.
const LABELLED = /(\b(?:C\.?N\.?I\.?C|N\.?I\.?C|identity card|I\.?D\.? ?card)(?![a-z])[^0-9"\n[\]]{0,30})(\d[\d \-–—./]{8,18}\d)/gi;
const REMOVED = '[number removed]';

export const redactPersonal = (text) =>
  PATTERNS.reduce((out, pattern) => out.replace(pattern, REMOVED), text).replace(LABELLED, (all, label, number) =>
    number.replace(/\D/g, '').length >= 10 ? label + REMOVED : all);

// A card number broken over two lines: "… CNIC 71501-" then "9945084-9 …".
const HEAD = /(?<!\d)\d{5} ?- ?(?:\d{7} ?- ?)?$/;
const TAIL = /^\s*(?:\d{7} ?- ?)?\d(?!\d)/;

/** Redact a judgment's lines or paragraphs, numbers split between two of them included. */
export function redactLines(lines) {
  const out = lines.map(redactPersonal);
  for (let i = 0; i + 1 < out.length; i++) {
    const head = out[i].match(HEAD)?.[0];
    const tail = out[i + 1].match(TAIL)?.[0];
    if (!head || !tail || !/^\d{5}-\d{7}-\d$/.test((head + tail).replace(/\s/g, ''))) continue;
    out[i] = out[i].slice(0, -head.length) + REMOVED;
    out[i + 1] = out[i + 1].slice(tail.length).trimStart();
  }
  return out;
}
