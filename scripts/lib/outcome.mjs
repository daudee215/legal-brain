/**
 * The result of a judgment, read from its operative paragraph at the end ("…the petition is dismissed").
 * Code only: phrases a judge uses to dispose of a matter, found in the last part of the text.
 * Returns '' when no clear phrase is there; a wrong result is worse than none, so anything unusual is left blank.
 *
 * Results: Allowed, Partly allowed, Dismissed, Disposed of, Bail granted, Bail confirmed, Bail refused,
 * Remanded, Withdrawn, Dismissed for non-prosecution, Acquitted.
 */

const SUBJECT = String.raw`(?:petitions?|appeals?|revisions?|applications?|suits?|references?|writs?|cases?|matters?|motions?|complaints?|reviews?|same|C\.?\s?P\.?s?|W\.?\s?P\.?s?|R\.?\s?F\.?A\.?s?|R\.?\s?S\.?A\.?s?|I\.?\s?C\.?\s?A\.?s?|Crl\.?(?:[^.]|\.(?=\S)){0,30}?|[A-Z]{2,6}(?:\s+No\.?\s*[\d/-]+(?:\s+of\s+\d{4})?)?)`;
/** Present tense only: "was dismissed" is nearly always what happened earlier, in a court below. */
const VERB = String.raw`(?:is|are|stands?|be|being|has\s+been|have\s+been|shall\s+stand)`;
/** "is, therefore, dismissed", "is accordingly allowed", "is hereby dismissed". */
const ADV = String.raw`[\s,]*(?:(?:accordingly|therefore|hence|thus|also|hereby|consequently|summarily|as\s+such)[\s,]+)*`;
const said = (result) => new RegExp(String.raw`\b${SUBJECT}\b(?:[^.]|\.(?=\S)){0,120}?\b${VERB}${ADV}${result}`, 'i');
const BAIL = String.raw`(?:ad[- ]?interim\s+)?(?:pre-?arrest\s+|post-?arrest\s+)?bail\b(?!\s+bonds?)`;

/** [result, pattern]: checked against each sentence of the operative part. */
const RULES = [
  ['Withdrawn', said(String.raw`(?:dismissed\s+as\s+)?(?:withdrawn|not\s+pressed)\b`)],
  ['Partly allowed', said(String.raw`(?:partly|partially)\s+(?:allowed|accepted)\b`)],
  ['Remanded', /\b(?:case|matter|suit|appeal|file)\b(?:[^.]|\.(?=\S)){0,80}?\b(?:is|are|stands?|shall\s+stand|be)[\s,]+(?:hereby\s+)?remanded\b|\bremanded\s+(?:back\s+)?to\s+the\s+(?:learned\s+)?(?:trial|appellate|lower|family|civil|rent)/i],
  ['Bail confirmed', new RegExp(String.raw`\b${BAIL}(?:[^.]|\.(?=\S)){0,160}?\b(?:is|are|stands?|be)${ADV}confirmed\b`, 'i')],
  ['Bail granted', new RegExp(String.raw`\badmitted\s+to\s+(?:post-?arrest\s+|pre-?arrest\s+|protective\s+|transitory\s+)?bail\b|\b${BAIL}(?:[^.]|\.(?=\S)){0,60}?\b(?:is|are)${ADV}granted\b`, 'i')],
  ['Bail refused', new RegExp(String.raw`\b${BAIL}(?:[^.]|\.(?=\S)){0,120}?\b(?:is|are|stands?)${ADV}(?:recalled|refused|declined)\b`, 'i')],
  ['Acquitted', /\b(?:is|are)\s+(?:hereby\s+)?acquitted\b/i],
  ['Allowed', said(String.raw`(?:allowed|accepted)\b`)],
  ['Dismissed', said(String.raw`dismissed\b`)],
  ['Disposed of', said(String.raw`disposed\s+of\b`)],
];

/** Before the result words, these mean a condition or an argument, not the decision ("if … the petition is dismissed"). */
const HEDGE = /\b(?:if|in\s+case|unless|liable\s+to\s+be|deserves?\s+to\s+be|may\s+be|would|could|should|ought|whereby|prayed|seeks?|sought|argued|contended|submitted|reasons?\s+for\s+the\s+short\s+order)\b/i;

/** Dismissed because nobody appeared to pursue it. */
const NON_PROSECUTION = /non-?\s?prosecution|for\s+want\s+of\s+prosecution|default\s+of\s+appearance/i;

/** The operative part: the last paragraphs before the signature. */
export function operativePart(lines) {
  const text = lines.join(' ').replace(/\s+/g, ' ');
  return text.slice(Math.max(0, text.length - 2500));
}

export function judgmentOutcome(lines) {
  if (!Array.isArray(lines) || lines.length === 0) return '';
  const sentences = operativePart(lines).split(/(?<=[.;])\s+(?=[A-Z(\d])/);
  const hits = [];
  for (const s of sentences) {
    for (const [result, re] of RULES) {
      const m = s.match(re);
      if (!m || HEDGE.test(s.slice(0, m.index + m[0].length))) continue;
      hits.push({ result, bail: /\bbail\b(?!\s+bonds?)/i.test(s), lost: NON_PROSECUTION.test(s) });
    }
  }
  if (!hits.length) return '';
  const has = (r) => hits.some((h) => h.result === r);
  if (has('Withdrawn')) return 'Withdrawn';
  if (hits.some((h) => h.result === 'Dismissed' && h.lost)) return 'Dismissed for non-prosecution';
  // A bail matter: "the application is allowed" means bail is granted, "dismissed" that it is refused.
  if (hits.some((h) => h.bail) || has('Bail granted') || has('Bail confirmed') || has('Bail refused')) {
    const granted = has('Bail granted') || hits.some((h) => h.bail && h.result === 'Allowed');
    const refused = has('Bail refused') || hits.some((h) => h.bail && h.result === 'Dismissed');
    if (has('Bail confirmed') && !refused) return 'Bail confirmed';
    if (granted && !refused) return 'Bail granted';
    if (refused && !granted) return 'Bail refused';
    if (granted && refused) return '';
  }
  const main = hits.filter((h) => ['Allowed', 'Partly allowed', 'Dismissed', 'Disposed of', 'Remanded'].includes(h.result));
  if (main.length) {
    const kinds = new Set(main.map((h) => h.result));
    // "allowed … and the case is remanded" is a remand; two opposite results in one ending is left blank.
    if (kinds.has('Remanded')) return 'Remanded';
    if (kinds.has('Allowed') && kinds.has('Dismissed')) return '';
    // "…stands disposed of in the above terms" after a real result only closes the judgment.
    const real = main.filter((h) => h.result !== 'Disposed of');
    return (real.length ? real : main).at(-1).result;
  }
  return has('Acquitted') ? 'Acquitted' : '';
}

/** The SHC publishes its own disposal ("Dismissed Merit", "Bail Granted."): the same words as ours. */
export function normaliseDisposal(d) {
  const s = (d || '').toLowerCase();
  if (/withdrawn|not pressed/.test(s)) return 'Withdrawn';
  if (/non-prosecution/.test(s)) return 'Dismissed for non-prosecution';
  if (/partly allowed/.test(s)) return 'Partly allowed';
  if (/bail confirmed/.test(s)) return 'Bail confirmed';
  if (/bail granted/.test(s)) return 'Bail granted';
  if (/bail (?:refused|declined|dismissed|recalled)/.test(s)) return 'Bail refused';
  if (/remand/.test(s)) return 'Remanded';
  if (/acquit/.test(s)) return 'Acquitted';
  if (/^allowed|accepted/.test(s)) return 'Allowed';
  if (/^dismissed/.test(s)) return 'Dismissed';
  if (/^disposed/.test(s)) return 'Disposed of';
  return '';
}
