/**
 * Earlier cases a judgment names by case number ("Writ Petition No. 2469-P of 2022", "Crl. Appeal No. 590 of 2009"),
 * matched to the judgments of the same court that the library holds. Code only, and strict, since a wrong link is
 * worse than none:
 *   - the same kind of case, number, bench letter ("163-D" is the Dera Ghazi Khan bench's own register) and year;
 *   - our copy decided before the judgment that cites it;
 *   - a party's name from our copy written near the reference;
 *   - no two judgments of ours share that case number.
 */

const KINDS = [
  ['wp', String.raw`W\.?\s?P\.?|Writ\s+Petition|Const(?:itutional|\.)?\s*P(?:etition|\.)?|C\.?\s?P\.?\s?D\.?`],
  ['crr', String.raw`Cr(?:iminal|l)?\.?\s*R(?:evision|\.)|Crl\.?\s*Rev`],
  ['cra', String.raw`(?:J(?:ail|\.)?\s*)?Cr(?:iminal|l)?\.?\s*A(?:ppeal|\.|\b)`],
  ['crm', String.raw`Cr(?:iminal|l)?\.?\s*M(?:isc(?:ellaneous)?|\.)|Bail\s+Application`],
  ['cr', String.raw`C\.?\s?R\.?(?!\s*P\.?\s*C)|Civil\s+Revision`],
  ['rfa', String.raw`R\.?\s?F\.?\s?A\.?|Regular\s+First\s+Appeal|F\.?\s?A\.?\s?O\.?|First\s+Appeal`],
  ['rsa', String.raw`R\.?\s?S\.?\s?A\.?|Regular\s+Second\s+Appeal`],
  ['ica', String.raw`I\.?\s?C\.?\s?A\.?|Intra[\s-]+Court\s+Appeal`],
  ['cpla', String.raw`Civil\s+Petition|Criminal\s+Petition|C\.?\s?P\.?\s?L\.?\s?A\.?|Crl\.?\s*P\.?\s*L\.?\s*A\.?`],
];
const KIND_RES = KINDS.map(([k, re]) => [k, new RegExp(String.raw`\b(?:${re})`, 'i')]);
const kindOf = (s) => KIND_RES.find(([, re]) => re.test(s))?.[0];

const fullYear = (y) => (y.length === 2 ? (Number(y) > 40 ? '19' : '20') + y : y);

/** "W.P No. 2469-P of 2022", "Writ Petition-258-2019", "Crl. Appeal 132466/18" → "wp:2469P:2022"; null when unclear. */
export function caseKey(caseNo = '') {
  const k = kindOf(caseNo);
  const m = caseNo.match(/(?:No\.?\s*)?(?:[A-Z]\s*-\s*)?(\d{1,6})(?:\s*-\s*([A-Z]{1,2}))?\s*(?:of|\/|-)\s*((?:19|20)?\d{2})\b/i);
  if (!k || !m) return null;
  return `${k}:${Number(m[1])}${(m[2] ?? '').toUpperCase()}:${fullYear(m[3])}`;
}

const REF = new RegExp(
  String.raw`\b(${KINDS.map(([, re]) => `(?:${re})`).join('|')})[^.;\n]{0,25}?(?:No\.?\s*)?(?:[A-Z]\s*-\s*)?(\d{1,6})(?:\s*-\s*([A-Z]{1,2}))?\s*(?:of|\/)\s*((?:19|20)\d{2})\b`,
  'gi',
);

/** Every case-number reference in a text: its key, the words as written, and where it is. */
export function caseRefs(text) {
  const out = [];
  for (const m of text.matchAll(REF)) {
    const k = kindOf(m[1]);
    if (k) out.push({ key: `${k}:${Number(m[2])}${(m[3] ?? '').toUpperCase()}:${m[4]}`, ref: m[0].replace(/\s+/g, ' ').trim(), at: m.index, end: m.index + m[0].length });
  }
  return out;
}

/** Words of a case title that could identify it: not "Muhammad", "State", "Government", "others" and the like. */
const COMMON = new Set(
  ('muhammad mohammad others another state government pakistan province punjab sindh khyber pakhtunkhwa balochistan ' +
    'through secretary federation district officer police station house versus limited private federal islamabad ' +
    'lahore karachi peshawar quetta authority department chief deputy additional inspector general director national ' +
    'public company appellant respondent petitioner accused deceased sheikh malik begum ahmed ahmad hussain ullah ' +
    'commissioner collector board revenue chairman member members committee council corporation bank court judge ' +
    'session sessions civil criminal appeal petition application')
    .split(' '),
);
export const nameWords = (title = '') => [...new Set((title.toLowerCase().match(/[a-z]{5,}/g) ?? []).filter((w) => !COMMON.has(w)))];

/**
 * The judgments of ours that `j` names by case number. `own` maps a case key to our judgment of that court (keys two
 * of ours share are left out by the caller); `text` is j's body.
 */
export function matchCaseRefs(j, text, own) {
  const self = caseKey(j.caseNo);
  const found = new Map();
  for (const r of caseRefs(text)) {
    if (r.key === self) continue;
    const o = own.get(r.key);
    if (!o || o.id === j.id || found.has(o.id)) continue;
    if (!(o.date && j.date && o.date < j.date)) continue;
    // Sindh numbers each seat's cases separately (Karachi, Hyderabad, Sukkur…).
    if (o.seat && j.seat && o.seat !== j.seat) continue;
    const near = text.slice(Math.max(0, r.at - 300), r.end + 150).toLowerCase();
    if (!nameWords(o.title).some((w) => near.includes(w))) continue;
    found.set(o.id, r.ref);
  }
  return [...found].map(([id, ref]) => ({ id, ref }));
}
