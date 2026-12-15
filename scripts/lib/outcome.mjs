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
/** "is admitted and allowed": a writ petition admitted to regular hearing and decided at once. */
const said = (result) => new RegExp(String.raw`\b${SUBJECT}\b(?:[^.]|\.(?=\S)){0,120}?\b${VERB}${ADV}(?:admitted\s+and\s+)?${result}`, 'i');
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
  // "dismisscd": a common misreading of a scan. "Disposed off": a common misspelling.
  ['Dismissed', said(String.raw`dismiss(?:ed|cd)\b`)],
  ['Disposed of', said(String.raw`disposed\s+of+\b`)],
];

/** What the Bench says it does itself, or a one-line ending: [pattern, result from the word matched]. */
const OBJECT = String.raw`(?:the|this|these|both|all|instant|present|titled|above|said)\b(?:[^.]|\.(?=\S)){0,60}?\b(?:petitions?|appeals?|revisions?|applications?|references?|suits?|reviews?|writs?)\b`;
const ACTIVE = [
  // "we allow both these petitions", "I accept the appeal", "we are thus inclined to partly allow this appeal".
  new RegExp(String.raw`\b(?:we|I)\b[\s,]*(?:(?:are|am|thus|therefore|hence|accordingly|consequently|inclined|to|hereby)[\s,]+){0,5}((?:partly\s+|partially\s+)?(?:allow|accept|dismiss))\s+${OBJECT}`, 'i'),
  // "By allowing the instant writ petition, the order … is set aside", "while allowing this civil revision".
  new RegExp(String.raw`\b(?:by|while)\s+((?:partly\s+)?(?:allowing|accepting|dismissing))\s+(?:this|these|the\s+instant|the\s+present|instant|present)\b(?:[^.]|\.(?=\S)){0,40}?\b(?:petitions?|appeals?|revisions?|applications?)\b`, 'i'),
  // "I have dismissed the Petitioner's application for pre-arrest bail by a short order".
  new RegExp(String.raw`\b(?:I|we)\s+(?:have|had)\s+(allowed|accepted|dismissed)\s+(?:[^.]|\.(?=\S)){0,60}?\b(?:petitions?|appeals?|revisions?|applications?)\b`, 'i'),
  // The Supreme Court refusing leave to appeal: the petition fails.
  /\bleave\s+(?:to\s+appeal\s+)?(?:is\s+|stands\s+)?(declined|refused)\b/i,
  // A one-word ending ("21. Dismissed.", "Disposed of accordingly.") or a reporter's line ("Appeal accepted.", "Case remanded.").
  /^(?:\d+[.-]\s*)?((?:partly\s+)?(?:dismissed|allowed|accepted)|disposed\s+of+)(?:\s+accordingly)?\.?$/i,
  /(?:^|\s)(?:Appeals?|Petitions?|Revisions?|Applications?|References?|Writ\s+petitions?|Case)\s+((?:partly\s+)?(?:accepted|allowed|dismissed)|remanded|disposed\s+of)\.?$/,
];
function activeResult(word) {
  const w = word.toLowerCase();
  if (/^part/.test(w)) return 'Partly allowed';
  if (/^(?:allow|accept)/.test(w)) return 'Allowed';
  if (/^(?:dismiss|declined|refused)/.test(w)) return 'Dismissed';
  if (/^remand/.test(w)) return 'Remanded';
  return 'Disposed of';
}

/** A result that only follows from the real one: the suit dismissed once the appeal is allowed, a revision gone with the appeal. */
const CONSEQUENCE = /\bsuits?\b|infructuous|lost\s+(?:its|their)\s+(?:utility|efficacy)|enhancement|cannot\s+proceed|become\s+redundant/i;

/** Before the result words, these mean a condition or an argument, not the decision ("if … the petition is dismissed"). */
const HEDGE = /\b(?:if|in\s+case|unless|liable\s+to\s+be|deserves?\s+to\s+be|may\s+be|would|could|should|ought|whereby|prayed|seeks?|sought|argued|contended|submitted|reasons?\s+for\s+the\s+short\s+order)\b/i;

/** "…, therefore, the petition is dismissed": a hedge word before the turn belongs to the argument, not the decision. */
const TURN = /[,;:]\s*(?:therefore|hence|thus|consequently|resultantly|accordingly|as\s+such)\b[\s,]*(?=(?:the|this|these|instant|present|both|same|I|we)\b)/gi;
function hedged(sentence, end) {
  let before = sentence.slice(0, end);
  const turns = [...before.matchAll(TURN)];
  if (turns.length) before = before.slice(turns.at(-1).index);
  return HEDGE.test(before);
}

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
  for (const raw of sentences) {
    const s = raw.trim();
    const found = [];
    for (const [result, re] of RULES) {
      const m = s.match(re);
      if (m) found.push([result, m]);
    }
    for (const re of ACTIVE) {
      const m = s.match(re);
      if (m) found.push([activeResult(m[1]), m]);
    }
    for (const [result, m] of found) {
      if (hedged(s, m.index + m[0].length)) continue;
      hits.push({ result, bail: /\bbail\b(?!\s+bonds?)/i.test(s), lost: NON_PROSECUTION.test(s), minor: result !== 'Remanded' && CONSEQUENCE.test(s) });
    }
  }
  if (!hits.length) return '';
  // Leave out what only follows from the decision, when the decision itself is there.
  const decided = hits.filter((h) => !h.minor);
  if (decided.length && decided.length < hits.length) hits.splice(0, hits.length, ...decided);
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
    // A criminal appeal allowed and the accused acquitted: the acquittal says more.
    if (has('Acquitted') && kinds.size === 1 && kinds.has('Allowed')) return 'Acquitted';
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
