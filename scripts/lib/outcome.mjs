/**
 * The result of a judgment, read from its operative paragraph at the end ("…the petition is dismissed").
 * Code only: phrases a judge uses to dispose of a matter, found in the last part of the text.
 * Returns '' when no clear phrase is there; a wrong result is worse than none, so anything unusual is left blank.
 * Bail is named only where bail was asked for: a petition to cancel it is plainly Allowed (bail cancelled) or Dismissed.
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
/** "is allowed to occupy", "has been allowed bail": something a person may do or have. "Allowed to the following extent" or "to the effect that" is a result. */
const NOT_LEAVE = String.raw`(?!\s+to\s+(?!(?:[\w-]+\s+){0,3}?(?:extent|effect)\b)|\s+an?\s|\s+(?:(?:the|ad[- ]?interim|post[- ]?arrest|pre[- ]?arrest|concession\s+of)\s+)*bail\b)`;
/** What happened earlier, in a court below: "was remanded to", "has rightly been remanded to". */
const PAST = String.raw`(?<!\b(?:was|were|been|being|had|having|already|rightly|order)\b(?:[\s,]+\w+){0,2}[\s,]+)`;
const BAIL = String.raw`(?:ad[- ]?interim\s+)?(?:pre[- ]?arrest\s+|post[- ]?arrest\s+)?bail\b(?!\s+bonds?)`;

/** [result, pattern]: checked against each sentence of the operative part. */
const RULES = [
  ['Withdrawn', said(String.raw`(?:dismissed\s+as\s+|allowed\s+to\s+be\s+)?(?:withdrawn|not\s+pressed)\b`)],
  ['Withdrawn', /\b(?:is|are)\s+(?:\w+\s+)?(?:allowed|permitted)\s+to\s+withdraw\s+(?:[\w-]+\s+){0,4}?(?:petitions?|appeals?|revisions?|applications?|suits?|same|C\.?P\.?L\.?A)\b/i],
  ['Partly allowed', said(String.raw`(?:(?:partly|partially)\s+(?:allowed|accepted)|allowed\s+(?:partly|partially|in\s+part))\b`)],
  ['Remanded', /\b(?:case|matter|suit|appeal|file)\b(?:[^.]|\.(?=\S)){0,80}?\b(?:is|are|stands?|shall\s+stand|be)[\s,]+(?:hereby\s+)?remanded\b/i],
  ['Remand mentioned', new RegExp(String.raw`${PAST}\bremanded\s+(?:back\s+)?to\s+the\s+(?:learned\s+)?(?:trial|appellate|lower|family|civil|rent)`, 'i')],
  ['Bail confirmed', new RegExp(String.raw`\b${BAIL}(?:[^.]|\.(?=\S)){0,160}?\b(?:is|are|stands?|be)${ADV}confirmed\b|\b(?:we|I)\b[\s,]*(?:(?:are|am|thus|therefore|hence|accordingly|inclined|to|hereby)[\s,]+){0,5}confirm\s+(?:the\s+)?${BAIL}`, 'i')],
  ['Bail granted', new RegExp(String.raw`\b(?:is|are)\s+(?:hereby\s+)?(?:allowed|granted)\s+(?:the\s+)?(?:concession\s+of\s+)?${BAIL}|\b(?:we|I)\b[\s,]*(?:(?:are|am|thus|therefore|hence|accordingly|consequently|inclined|to|hereby)[\s,]+){0,5}admit\s+(?:[^.]|\.(?=\S)){0,80}?\bto\s+${BAIL}`, 'i')],
  ['Bail granted', new RegExp(String.raw`${PAST}\badmitted\s+to\s+(?:(?:ad[- ]?)?interim\s+)?(?:post[- ]?arrest\s+|pre[- ]?arrest\s+|protective\s+|transitory\s+)?bail\b|\b${BAIL}(?:[^.]|\.(?=\S)){0,60}?\b(?:is|are)${ADV}(?:granted|allowed\s+to)\b(?!\s+(?:only|when|where|if|in\s+(?:those|such|cases|matters))\b)`, 'i')],
  ['Bail refused', new RegExp(String.raw`\b${BAIL}(?:[^.]|\.(?=\S)){0,120}?\b(?:is|are|stands?)${ADV}(?:refused|declined)\b`, 'i')],
  ['Bail recalled', new RegExp(String.raw`(?<!\bon\s+)\b${BAIL}(?:(?!\bbonds?\b|\bsuret)(?:[^.;]|\.(?=\S))){0,160}?\b(?:is|are|stands?)${ADV}(?:re-?called|cancelled|canceled|withdrawn)\b`, 'i')],
  ['Acquitted', /\b(?:is|are)\s+(?:hereby\s+)?acquitted\b/i],
  ['Allowed', said(String.raw`(?:allowed\b(?!\s+(?:partly|partially|in\s+part)\b)|accepted\b)${NOT_LEAVE}`)],
  // "dismisscd": a common misreading of a scan. "Disposed off": a common misspelling.
  ['Dismissed', said(String.raw`dismiss(?:ed|cd)\b`)],
  ['Dismissed', /\b(?:no|not|without|devoid\s+of|bereft\s+of)\s+(?:any\s+)?(?:force|merits?|substance|maintainable)\b[\s,]+(?:and[\s,]+)?(?:(?:hence|therefore|accordingly)[\s,]+)+dismissed\b/i],
  ['Disposed of', said(String.raw`disposed\s+of+\b`)],
];

/** What the Bench says it does itself, or a one-line ending: [pattern, result from the word matched]. */
const NUMBERED = String.raw`(?:Crl?\.?|Criminal|Civil|Writ|Jail)\s*(?:Jail\s+)?(?:Appeals?|Petitions?|Revisions?|A\.?)\s*Nos?\b`;
const OBJECT = String.raw`(?:(?:prayer\s+\S+\s+of\s+)?(?:the|this|these|both|all|instant|present|titled|above|said)\b(?:[^.]|\.(?=\S)){0,60}?\b(?:petitions?|appeals?|revisions?|applications?|references?|suits?|reviews?|writs?)\b|${NUMBERED})`;
/** "this petition was converted into appeal and allowed": the Supreme Court's own order, even when it only recalls it. In a High Court it is a quotation. */
const CONVERTED = /\bconverted\s+into\s+(?:an?\s+)?(?:civil\s+|criminal\s+)?appeals?\s+and[\s,]+(?:is\s+|are\s+)?((?:partly\s+)?(?:allowed|accepted|dismissed))\b/i;
const ACTIVE = [
  // "we allow both these petitions", "I accept the appeal", "we are thus inclined to partly allow this appeal".
  new RegExp(String.raw`\b(?:we|I)\b[\s,]*(?:(?:are|am|thus|therefore|hence|accordingly|consequently|inclined|to|hereby)[\s,]+){0,5}((?:partly\s+|partially\s+)?(?:allow|accept|dismiss))\s+${OBJECT}`, 'i'),
  // "we dismiss Criminal Appeal No. 352 of 2009 … and allow Criminal Appeal No. 341 of 2009".
  new RegExp(String.raw`\b(?:we|I)\b[^;]{0,400}?\band\s+(allow|accept|dismiss(?!\s+(?:Crl?\.?|Criminal)\s*Rev))\s+${NUMBERED}`, 'i'),
  // "By allowing the instant writ petition, the order … is set aside", "while allowing this civil revision".
  new RegExp(String.raw`\b(?:by|while)\s+((?:partly\s+)?(?:allowing|accepting|dismissing))\s+(?:this|these|the\s+instant|the\s+present|instant|present)\b(?:[^.]|\.(?=\S)){0,40}?\b(?:petitions?|appeals?|revisions?|applications?)\b`, 'i'),
  // "I have dismissed the Petitioner's application for pre-arrest bail by a short order".
  new RegExp(String.raw`\b(?:I|we)\s+(?:have|had)\s+(allowed|accepted|dismissed)\s+(?:[^.]|\.(?=\S)){0,60}?\b(?:petitions?|appeals?|revisions?|applications?)\b`, 'i'),
  CONVERTED,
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
const CONSEQUENCE = /\bsuits?\b|infructuous|lost\s+(?:its|their)\s+(?:utility|efficacy)|enhancement|corollary(?!\s+(?:of|to)\s+(?:the\s+)?(?:above\s+|aforesaid\s+|foregoing\s+)?discussion)|cannot\s+proceed|become\s+redundant/i;

/** In an appeal, the complainant's own revision for a heavier sentence. */
const COMPLAINANTS = /^(?:(?!\bappeals?\b|\bpetitions?\b).)*\b(?:criminal|crl?\.?)\s*revision\b(?:(?!\bappeals?\b|\bpetitions?\b).)*$/i;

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

/** "cannot be allowed", "need not be remanded"; "W.P. No. 5965/97, which has been dismissed" is an earlier case. */
const NEGATED = /\b(?:cannot|can\s?not|not|never)\s+be\s+(?:\w+\s+){0,2}\w+$|\bwhich\s+ha(?:s|ve)\s+been\s+(?:\w+\s+){0,2}\w+$/i;

/** What the case is about, from its number or its opening lines: cancelling bail already granted, or asking for bail. */
const CANCEL_NO = /\bB\.?\s?C\.?\s?A\b|\d-?B\.?C\b|cancell?ation/i;
const CANCEL = /cancell?ation\s+of\s+(?:[\w-]+\s+){0,5}bail|\bbail\s+cancell?ation|\b497\s*\(\s*5\s*\)/i;
// The accused is the respondent: it is not his application.
const RESPONDENT_BAILED = /\baccused\s*[-/]\s*respondent|\brespondents?\s*[-/]\s*accused|\bbail\b[^.]{0,30}\b(?:to|of)\s+(?:the\s+)?(?:present\s+|said\s+|accused\s+)?respondents?\b|\brespondents?\b[^.]{0,30}\b(?:granted|allowed|admitted\s+to)\s+(?:(?:pre|post|ad|interim|arrest)[-\s]+)*bail\b/i;
// LHC numbers its bail applications "1234-B-20"; at Peshawar "-B" is the Bannu Bench and the letters are B.A.
const BAIL_NO = /\bbails?\b|\bM?\.?\s?B\.?\s?A\b|\bMisc.*\d-B\b|^\d+-B-\d/i;
const SEEKS_BAIL = /\b(?:seek(?:s|ing)?|sought|pray(?:s|ed|ing)?\s+for|for\s+(?:the\s+)?grant\s+of|applied\s+for)\s+(?:[\w-]+\s+){0,6}bail\b/i;
const DENIES_BAIL = /\b(?:not\s+(?:\w+\s+)?(?:entitled|inclined|persuaded)|no\s+case|failed\s+to\s+make\s+out)\b(?:(?!cancel|recall)[^.]){0,90}\bbail\b/i;
// In a High Court an appeal or a transfer application may speak of bail, but is not an application for it.
const OTHER_NO = /\bappeals?\b|\bacq|\btran|\bT\.\s?A\b/i;
function bailMatter(lines, caseNo, court) {
  const opening = lines.join(' ').replace(/\s+/g, ' ').slice(0, 1200);
  if (CANCEL_NO.test(caseNo) || CANCEL.test(opening) || RESPONDENT_BAILED.test(opening)) return 'cancel';
  if (BAIL_NO.test(caseNo)) return 'bail';
  if (OTHER_NO.test(caseNo) && !/^(?:sc|gbsac)$/.test(court)) return 'other';
  return SEEKS_BAIL.test(opening) || (!/writ|W\.?\s?P/i.test(caseNo) && DENIES_BAIL.test(operativePart(lines))) ? 'bail' : '';
}
/** Bail in the sentence that decides; "he is on bail" and "bail bonds" only say where the accused is. */
const BAIL_WORD = /(?<!\b(?:is|are|was|were|present|being|already)[\s,(]+(?:present\s+)?on\s+(?:[\w-]+\s+){0,2})\bbail\b(?!\s+bonds?)/i;

/** "is hereby admitted to bail": this court's own order, not what a judgment it quotes says ("once bail is granted …"). */
const ADMITS = /(?:\b(?:is|are|stands?|ordered\s+to\s+be|directed\s+to\s+be)[\s,]+(?:\w+[\s,]+){0,2}admitted|\badmit\b.{0,80})\s+to\b|(?<!\b(?:once|if|when|where)\b.{0,20})\bbail\s+is\s+(?:\w+\s+)?(?:allowed|granted)\s+to\s+(?:the\s+|both\s+)?(?:petitioners?|appellants?|applicants?|them|him|her)\b/i;

const SURETY_PAPERS = /\bforfeited\b|\breturn\s+of\s+(?:[\w-]+\s+){0,3}documents?\b/i;
const ASKS = /\bbail\s+(?:petition|application|plea)|\b(?:petition|application)s?\s+(?:for|seeking)\s+(?:[\w-]+\s+){0,3}bail\b/i;

/** Dismissed because nobody appeared to pursue it. */
const NON_PROSECUTION = /non-?\s?prosecution|for\s+want\s+of\s+prosecution|default\s+of\s+appearance/i;

/** The operative part: the last paragraphs before the signature. */
export function operativePart(lines) {
  const text = lines.join(' ').replace(/\s+/g, ' ');
  return text.slice(Math.max(0, text.length - 2500));
}

/** Words that point at something else: a connected case, a revision, the claim of one party. */
const OTHER_CASE = /\d|\bconnected\b|\brevision\b|\bcross\b|\bfiled\s+by\b|\bextent\b|\bsuits?\b/i;

/** Words that point at the case itself, not one heard with it: "this appeal", or its own number. */
function ownCase(caseNo) {
  const no = caseNo.replace(/^\D*(?:\d{6,}\.)?/, '').match(/^\d+/)?.[0];
  return new RegExp(`\\b(?:this(?!\\s+(?:court|bench))|instant|present|titled|in\\s+hand${no ? `|${no}` : ''})\\b`, 'i');
}

export function judgmentOutcome(lines, caseNo = '', court = '') {
  if (!Array.isArray(lines) || lines.length === 0) return '';
  const hits = [];
  const own = ownCase(caseNo);
  // "Crl." and "No." do not end what the Bench says it does itself: "we allow Crl. Appeal No. 80 of 2013".
  for (const whole of operativePart(lines).split(/(?<=[.;])(?<!\b(?:Crl?|Nos?|vs?)\.)\s+(?=[A-Z(\d])/)) {
    const found = [];
    for (const raw of whole.split(/(?<=[.;])\s+(?=[A-Z(\d])/)) {
      const s = raw.trim();
      for (const [result, re] of RULES) {
        const m = s.match(re);
        // "To the extent of prayer B the petition is not pressed": the rest was decided.
        if (m && !(result === 'Withdrawn' && /^\W*to\s+the\s+extent\s+of\b/i.test(s))) found.push([result, m, s]);
      }
    }
    for (const re of ACTIVE) {
      if (re === CONVERTED && /^(?:shc|lhc|ihc|phc)$/.test(court)) continue;
      const m = whole.trim().match(re);
      if (m) found.push([activeResult(m[1]), m, whole.trim(), re === CONVERTED]);
    }
    for (const [result, m, s, order] of found) {
      if (!order && (hedged(s, m.index + m[0].length) || NEGATED.test(m[0]))) continue;
      const words = s.slice(Math.max(0, m.index - 20), m.index + m[0].length).slice(-140);
      hits.push({ result, own: own.test(words), other: OTHER_CASE.test(words), asks: ASKS.test(s) && !/cancel|recall/i.test(s), sure: ADMITS.test(s) && !/\bnot\b/i.test(s), bail: BAIL_WORD.test(s), lost: NON_PROSECUTION.test(s), minor: (!result.startsWith('Remand') && CONSEQUENCE.test(/llowed$/.test(result) ? m[0] : s)) || (result === 'Dismissed' && !/rev|c\.?\s?r\b/i.test(caseNo) && COMPLAINANTS.test(s)) });
    }
  }
  if (!hits.length) return '';
  // Leave out what only follows from the decision, when the decision itself is there.
  const decided = hits.filter((h) => !h.minor);
  if (decided.length && decided.length < hits.length) hits.splice(0, hits.length, ...decided);
  const has = (r) => hits.some((h) => h.result === r);
  if (has('Remand mentioned')) {
    // No "is" or "are" with it: a remand, unless the matter was then dismissed.
    const next = has('Dismissed') || has('Remanded') ? [] : [{ result: 'Remanded' }];
    hits.splice(0, hits.length, ...hits.filter((h) => h.result !== 'Remand mentioned'), ...next);
  }
  if (has('Withdrawn')) return 'Withdrawn';
  if (hits.some((h) => h.result === 'Dismissed' && h.lost)) return 'Dismissed for non-prosecution';
  const asked = bailMatter(lines, caseNo, court);
  // Bail granted by another court is taken away: a petition for that has succeeded, whatever its number says.
  const cancels = (asked === 'cancel' && !hits.some((h) => h.sure && h.result === 'Bail granted')) || (!BAIL_NO.test(caseNo) && has('Bail recalled') && has('Allowed') && !has('Bail granted'));
  // Heard together with one to cancel another's bail: "the bail application is dismissed" is a refusal.
  if (cancels && !CANCEL_NO.test(caseNo) && !has('Allowed') && hits.some((h) => h.result === 'Dismissed' && h.asks)) return 'Bail refused';
  if (cancels && has('Bail recalled') && !has('Allowed') && !has('Partly allowed') && !has('Dismissed')) return 'Allowed';
  // An application for bail: "allowed" means bail is granted, "dismissed" that it is refused.
  const acquitted = has('Acquitted') && asked !== 'bail' && !has('Bail granted');
  const sentBack = has('Remanded') && !hits.some((h) => h.result.startsWith('Bail'));
  if (!cancels && !acquitted && !sentBack && !(asked === 'other' && has('Dismissed'))) {
    // Not every order in a bail case is about bail: the surety's papers may be returned years later.
    const end = operativePart(lines);
    const onBail = asked === 'bail' && BAIL_WORD.test(end) && !SURETY_PAPERS.test(end);
    const inBail = (h) => h.bail || (h.result === 'Allowed' ? onBail : asked === 'bail');
    const dismissed = has('Dismissed') && !has('Allowed');
    const granted = hits.some((h) => (h.result === 'Bail granted' && (!dismissed || h.sure)) || (inBail(h) && h.result === 'Allowed'));
    const refused = has('Bail refused') || (has('Bail recalled') && (asked === 'bail' || dismissed)) || hits.some((h) => inBail(h) && h.result === 'Dismissed');
    if ((granted || has('Bail confirmed')) && refused) return '';
    if (has('Bail confirmed')) return 'Bail confirmed';
    if (granted) return dismissed ? '' : 'Bail granted';
    if (refused) return 'Bail refused';
  }
  const main = hits.filter((h) => ['Allowed', 'Partly allowed', 'Dismissed', 'Disposed of', 'Remanded'].includes(h.result));
  if (main.length) {
    const kinds = new Set(main.map((h) => h.result));
    // "allowed … and the case is remanded" is a remand; two opposite results in one ending is left blank.
    if (kinds.has('Remanded')) return 'Remanded';
    if (kinds.has('Allowed') && kinds.has('Dismissed')) return '';
    // Partly allowed, and something else dismissed: an appeal heard with it, or one of the appellants.
    if (kinds.has('Partly allowed') && kinds.has('Dismissed')) {
      const dismissed = main.filter((h) => h.result === 'Dismissed');
      const partly = main.some((h) => h.own && h.result === 'Partly allowed');
      if (partly !== dismissed.some((h) => h.own)) {
        if (!partly) return 'Dismissed';
        if (main.at(-1).result === 'Partly allowed' || dismissed.every((h) => h.other)) return 'Partly allowed';
      }
      return '';
    }
    if (kinds.has('Partly allowed') && kinds.has('Allowed') && !kinds.has('Dismissed')) return 'Partly allowed';
    // A criminal appeal allowed and the accused acquitted: the acquittal says more.
    // "…stands disposed of in the above terms" after a real result only closes the judgment.
    const real = main.filter((h) => h.result !== 'Disposed of');
    if (has('Acquitted') && real.length && real.every((h) => h.result === 'Allowed')) return 'Acquitted';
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
