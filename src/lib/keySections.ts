/** Search across every section of the key statutes' full official text (public/statutes/full/*.json). */

export type FullSection = { no: string; title: string; text: string };
export type FullLaw = { id: string; title: string; sections: FullSection[] };
export type SectionHit = { lawId: string; law: string; short: string; no: string; title: string; snippet: string; score: number };

/** Short names lawyers type, so "497 crpc" or "ppc 302" narrows to that law. */
export const SHORT_NAMES: Record<string, string[]> = {
  'constitution-1973': ['constitution', 'const', 'art', 'article'],
  'crpc-1898': ['crpc', 'cr.p.c', 'cr.p.c.', 'ccp'],
  'ppc-1860': ['ppc', 'p.p.c', 'p.p.c.', 'penal'],
  'cpc-1908': ['cpc', 'c.p.c', 'c.p.c.', 'order', 'o.'],
  'qso-1984': ['qso', 'qanun', 'shahadat', 'qanun-e-shahadat', 'evidence'],
  'limitation-1908': ['limitation'],
  'family-courts-1964': ['family'],
  'punjab-rent-2009': ['rent', 'rented', 'tenant', 'landlord'],
  'contract-1872': ['contract'],
  'specific-relief-1877': ['sra', 'specific'],
  'tpa-1882': ['tpa'],
  'succession-1925': ['succession'],
  'guardians-1890': ['guardians', 'guardian', 'gwa'],
  'mflo-1961': ['mflo', 'family'],
  'court-fees-1870': ['fees', 'court-fees'],
  'nia-1881': ['nia', 'negotiable'],
  'illegal-dispossession-2005': ['dispossession'],
  'firf-2001': ['firf', 'banking'],
  'ata-1997': ['ata', 'terrorism'],
  'cnsa-1997': ['cnsa', 'narcotic', 'narcotics'],
  'stamp-1899': ['stamp'],
  'police-order-2002': ['police-order'],
  'peca-2016': ['peca', 'cyber'],
  'juvenile-2018': ['juvenile', 'jjsa'],
  'corruption-1947': ['corruption'],
  'punjab-arms-1965': ['arms'],
  'punjab-women-2016': ['ppwava'],
  'arbitration-1940': ['arbitration'],
  'easements-1882': ['easements', 'easement'],
  'partition-1893': ['partition'],
  'punjab-partition-2012': ['partition'],
  'punjab-preemption-1991': ['pre-emption', 'preemption'],
  'punjab-land-revenue-1967': ['land-revenue', 'plra'],
  'punjab-tenancy-1887': ['tenancy'],
  'punjab-civil-courts-1962': ['civil-courts'],
  'punjab-adr-2019': ['adr'],
  'punjab-consumer-2005': ['consumer'],
  'shariat-application-1962': ['shariat'],
  'civil-servants-1973': ['servants'],
  'companies-2017': ['companies'],
  'registration-1908': ['registration'],
  'dmma-1939': ['dmma', 'dissolution'],
  'nao-1999': ['nao', 'nab', 'accountability'],
  'customs-1969': ['customs'],
  'sales-tax-1990': ['sales-tax', 'gst'],
  'income-tax-2001': ['income-tax', 'ito'],
  'sindh-rent-1979': ['srpo', 'sindh-rent'],
  'sindh-civil-servants-1973': ['sindh-servants'],
  'urban-rent-1959': ['urro', 'urban-rent'],
  'law-reforms-1972': ['law-reforms', 'lro'],
  'elections-2017': ['elections', 'election'],
  'ira-2012': ['ira', 'industrial-relations'],
  'federal-excise-2005': ['excise', 'fed'],
  'service-tribunals-1973': ['tribunals', 'service-tribunals'],
  'explosive-substances-1908': ['explosive', 'explosives'],
  'zina-1979': ['zina', 'hudood'],
  'punjab-civil-servants-1974': ['punjab-servants'],
  'banking-companies-1962': ['banking', 'bco'],
  'standing-orders-1968': ['standing-orders'],
  'nadra-2000': ['nadra'],
};
/**
 * Those that are also ordinary words: "evidence 17" means the QSO, but "giving false evidence" is a section of the
 * PPC. Next to a section number they name the law; otherwise they are searched for in every law.
 */
const ORDINARY = new Set(
  (
    'qanun-e-shahadat evidence limitation family rent rented tenant landlord contract specific succession guardians guardian fees negotiable dispossession banking ' +
    'terrorism narcotic narcotics stamp juvenile corruption arms arbitration easements easement partition pre-emption preemption tenancy consumer servants ' +
    'companies registration dissolution accountability customs elections election excise tribunals explosive explosives zina hudood'
  ).split(' '),
);
const SHORT_LABEL: Record<string, string> = {
  'constitution-1973': 'Constitution',
  'crpc-1898': 'CrPC',
  'ppc-1860': 'PPC',
  'cpc-1908': 'CPC',
  'qso-1984': 'QSO',
  'limitation-1908': 'Limitation Act',
  'family-courts-1964': 'Family Courts Act',
  'punjab-rent-2009': 'Punjab Rent Act',
  'contract-1872': 'Contract Act',
  'specific-relief-1877': 'Specific Relief Act',
  'tpa-1882': 'TPA',
  'succession-1925': 'Succession Act',
  'guardians-1890': 'Guardians and Wards Act',
  'mflo-1961': 'MFLO',
  'court-fees-1870': 'Court Fees Act',
  'nia-1881': 'NI Act',
  'illegal-dispossession-2005': 'Illegal Dispossession Act',
  'firf-2001': 'FIRF Ordinance',
  'ata-1997': 'ATA',
  'cnsa-1997': 'CNSA',
  'stamp-1899': 'Stamp Act',
  'police-order-2002': 'Police Order',
  'peca-2016': 'PECA',
  'juvenile-2018': 'Juvenile Justice Act',
  'corruption-1947': 'Prevention of Corruption Act',
  'punjab-arms-1965': 'Arms Ordinance',
  'punjab-women-2016': 'Women Protection Act',
  'arbitration-1940': 'Arbitration Act',
  'easements-1882': 'Easements Act',
  'partition-1893': 'Partition Act',
  'punjab-partition-2012': 'Punjab Partition Act',
  'punjab-preemption-1991': 'Pre-emption Act',
  'punjab-land-revenue-1967': 'Land Revenue Act',
  'punjab-tenancy-1887': 'Tenancy Act',
  'punjab-civil-courts-1962': 'Civil Courts Ordinance',
  'punjab-adr-2019': 'ADR Act',
  'punjab-consumer-2005': 'Consumer Protection Act',
  'shariat-application-1962': 'Shariat Application Act',
  'civil-servants-1973': 'Civil Servants Act',
  'companies-2017': 'Companies Act',
  'registration-1908': 'Registration Act',
  'dmma-1939': 'DMMA',
  'nao-1999': 'NAB Ordinance',
  'customs-1969': 'Customs Act',
  'sales-tax-1990': 'Sales Tax Act',
  'income-tax-2001': 'Income Tax Ordinance',
  'law-reforms-1972': 'Law Reforms Ordinance',
  'elections-2017': 'Elections Act',
  'ira-2012': 'Industrial Relations Act',
  'federal-excise-2005': 'Federal Excise Act',
  'service-tribunals-1973': 'Service Tribunals Act',
  'explosive-substances-1908': 'Explosive Substances Act',
  'zina-1979': 'Zina Ordinance',
  'punjab-civil-servants-1974': 'Punjab Civil Servants Act',
  'banking-companies-1962': 'Banking Companies Ordinance',
  'standing-orders-1968': 'Standing Orders Ordinance',
  'nadra-2000': 'NADRA Ordinance',
  'sindh-rent-1979': 'Sindh Rented Premises Ordinance',
  'sindh-civil-servants-1973': 'Sindh Civil Servants Act',
  'urban-rent-1959': 'Urban Rent Restriction Ordinance',
};

/** "CrPC", "Stamp Act": the short name shown beside a section number. */
export const lawShort = (id: string) => SHORT_LABEL[id] ?? id;

/** Every law with its full official text in public/statutes/full/. */
export const FULL_TEXT_IDS = Object.keys(SHORT_LABEL);

/** The tax laws are large (about 2.9 MB together): a section search loads them only when it names one. */
export const NAMED_ONLY = new Set(['income-tax-2001', 'sales-tax-1990', 'customs-1969']);

/** "income tax 114" reads as the short name "income-tax" and the number 114; "police order 155" is not Order 155 of the CPC. */
const JOINED: [RegExp, string][] = [
  [/\bincome\s+tax\b/g, 'income-tax'],
  [/\bsales\s+tax\b/g, 'sales-tax'],
  [/\bpolice\s+order(?=\s.*\d)/g, 'police-order'],
  [/\bstanding\s+orders?(?=\s.*\d)/g, 'standing-orders'],
  [/\bqanun[\s-]e[\s-]shahadat\s+order\b/g, 'qanun-e-shahadat'],
];
/** Lower case, with every kind of hyphen as "-". */
const tidy = (s: string) => s.toLowerCase().replace(/[\u2010-\u2015\u2212]/g, '-');

/**
 * A section number as the law files store it: "489-F" → "489f", "302(b)" and "302/34" → "302", "s.497" → "497".
 * '' when the text is not one.
 */
function sectionNo(typed: string): string {
  const m = /^(?:(?:u\/)?ss?|sec|sections?|arts?|articles?)?\.?\s*(\d{1,3})-?([a-z]{0,4})(?:\([^)]*\))*(?:\/\d.*)?$/.exec(typed);
  return m ? m[1] + m[2] : '';
}

const roman = (n: number) => ['', 'x', 'xx', 'xxx', 'xl', 'l'][Math.floor(n / 10)] + ['', 'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix'][n % 10];
const RULES = /(^|[\s,(])(?:rules?|rr?)\.?\s*\d+[a-z]?(?:\([^)]*\))*(?:\s*(?:,|&|and|to|-)\s*\d+[a-z]?(?:\([^)]*\))*)*(?![a-z0-9])/g;

/**
 * "order 39 rule 1", "O. XXXIX": the Order, as the CPC's file stores it ("o. xxxix"), and what else was typed, without
 * the rules (an Order's rules are all in its own text). Null when no Order is named.
 */
function orderIn(q: string): { no: string; n: number; rest: string } | null {
  const m = /(^|[\s,(])(?:order\.?\s*|o\.\s*|o\s+|o(?=\d))(\d{1,2}|[ivxl]+)(?![a-z0-9])/.exec(q);
  if (!m) return null;
  const n = /\d/.test(m[2]) ? Number(m[2]) : Array.from({ length: 59 }, (_, i) => i + 1).find((i) => roman(i) === m[2]);
  if (!n) return null;
  const rest = (q.slice(0, m.index) + ' ' + q.slice(m.index + m[0].length)).replace(RULES, ' ').trim();
  return { no: `o. ${n < 60 ? roman(n) : n}`, n, rest };
}

/** The one section of this law that a link or a typed number means, or undefined. As written first: "Sch. 1", "O. XXXIX". */
export function findSection<S extends { no: string }>(lawId: string, sections: S[], typed: string): S | undefined {
  const t = tidy(typed).trim();
  const byNo = (no: string) => sections.find((s) => s.no.toLowerCase() === no);
  const exact = byNo(t);
  if (exact) return exact;
  const order = orderIn(t);
  if (order && !order.rest) return sections.some((s) => s.no.startsWith('O. ')) ? byNo(order.no) : byNo(String(order.n));
  const no = sectionNo(t);
  // the Limitation Act's articles are the rows of its schedule
  if (no && lawId === 'limitation-1908' && t.startsWith('art')) return byNo('sch. 1');
  return no ? byNo(no) : undefined;
}

/** "sch. 2 crpc", "rule 11 cpc": the number after one of these is not a section's. */
const NOT_SECTION = /^(?:rules?|rr?|sch|schedules?|chapters?|ch|parts?|clauses?|forms?|appendix|app)\.?$/;
const FILLER = new Set(['s', 's.', 'ss', 'ss.', 'u/s', 'u/s.', 'sec', 'sec.', 'section', 'sections', 'art', 'art.', 'article', 'order', 'o.']);
/** names that are filler here: "art 199", "interim order" */
const lawsNamed = (t: string) => (FILLER.has(t) ? [] : Object.entries(SHORT_NAMES).filter(([, names]) => names.includes(t)).map(([id]) => id));

/** What was typed: the laws it names, section numbers (as stored) and words. */
function readQuery(query: string) {
  const q = JOINED.reduce((s, [re, to]) => s.replace(re, to), tidy(query));
  const tokensOf = (s: string) => s.split(/[\s,]+/).filter(Boolean);
  const all = tokensOf(q);
  /** laws named by a true short name ("ppc") */
  const laws = new Set(all.filter((t) => !ORDINARY.has(t)).flatMap(lawsNamed));
  // an Order belongs to the CPC, unless another law is named ("qso order 17")
  const order = [...laws].every((id) => id === 'cpc-1908') ? orderIn(q) : null;
  if (order) laws.add('cpc-1908');
  /** ordinary words that also name a law ("evidence"), and those laws */
  const ordinary: string[] = [];
  const maybe = new Set<string>();
  const numbers: string[] = order ? [order.no] : [];
  const words: string[] = [];
  for (const t of order ? tokensOf(order.rest) : all) {
    const named = lawsNamed(t);
    const no = sectionNo(t);
    if (named.length && !ORDINARY.has(t)) continue;
    if (named.some((id) => laws.has(id))) continue; // "cnsa narcotics": the same law again
    if (named.length) {
      ordinary.push(t);
      named.forEach((id) => maybe.add(id));
    } else if (no) numbers.push(no);
    else if (!FILLER.has(t)) words.push(t);
  }
  // "section 5 limitation act" can only mean that Act
  if (numbers.length && all.some((t) => t === 'act' || t === 'ordinance')) {
    maybe.forEach((id) => laws.add(id));
    maybe.clear();
    ordinary.length = 0;
  }
  // the Limitation Act's articles are the rows of its schedule: show it from that row
  if ((maybe.has('limitation-1908') || laws.has('limitation-1908')) && numbers.length && /(^|\s)art(icle)?\.?\s*\d/.test(q))
    return { laws: new Set(['limitation-1908']), ordinary: [], maybe: new Set<string>(), numbers: ['sch. 1'], words, from: numbers.map((n) => `${n}.`) };
  return { laws, ordinary, maybe, numbers, words, from: [] as string[] };
}

/** The laws a section search should load for this query: only those it names, else all but the large ones. */
export function lawsToLoad(query: string): string[] {
  const { laws, maybe } = readQuery(query);
  return FULL_TEXT_IDS.filter((id) => (laws.size ? laws.has(id) : !NAMED_ONLY.has(id) || maybe.has(id)));
}

/** "Art. 199", "S. 497", or "O. XXXIX" / "Sch. 1" as written. */
export function sectionLabel(lawId: string, no: string): string {
  if (!/^\d/.test(no)) return no;
  return lawId === 'constitution-1973' ? `Art. ${no}` : `S. ${no}`;
}

/** "crpc-1898:497" → "CrPC S. 497", for a section a judgment cites (Case Law lists record them so). */
export function citeLabel(key: string): string {
  const i = key.indexOf(':');
  const law = key.slice(0, i);
  return `${lawShort(law)} ${sectionLabel(law, key.slice(i + 1))}`;
}

/** The law page and section a cited-section key opens. */
export const citeHref = (key: string) => {
  const i = key.indexOf(':');
  return `/app/laws/${key.slice(0, i)}/#s-${encodeURIComponent(key.slice(i + 1))}`;
};

/** Matches a word only from its start: "fair" finds "fair" and "fairness", not "affairs". */
const wordStart = (w: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u');

function snippetAround(text: string, words: string[], size = 160): string {
  const lower = text.toLowerCase();
  const at =
    words
      .map((w) => lower.search(wordStart(w)))
      .filter((i) => i >= 0)
      .sort((a, b) => a - b)[0] ?? 0;
  const start = Math.max(0, at - 50);
  const cut = text
    .slice(start, start + size)
    .replace(/\s+/g, ' ')
    .trim();
  return `${start > 0 ? '…' : ''}${cut}${start + size < text.length ? '…' : ''}`;
}

/**
 * Every query word must appear in the section's number, title or text. A bare number ("497", "12A") must be the
 * section number; a law's short name ("crpc") picks that law, and a number in a named law is shown whatever the other
 * words, unless they say it is the number of a schedule or a rule. Title matches rank above text matches.
 */
export function searchSections(all: FullLaw[], query: string, limit = 20): SectionHit[] {
  const { laws, ordinary, maybe, numbers, words, from } = readQuery(query);
  const everyWord = [...words, ...ordinary];
  if (numbers.length === 0 && everyWord.length === 0) return [];
  const titleRes = everyWord.map(wordStart);
  const hits: SectionHit[] = [];
  const look = (inLaw: (id: string) => boolean, needed: string[], bonus = 0) => {
    const res = needed.map(wordStart);
    for (const law of all) {
      if (!inLaw(law.id)) continue;
      for (const s of law.sections) {
        const no = s.no.toLowerCase();
        if (numbers.length && !numbers.includes(no)) continue;
        const title = s.title.toLowerCase();
        const text = s.text.toLowerCase();
        if (!res.every((r) => r.test(title) || r.test(text))) continue;
        const score = (numbers.length ? 100 : 0) + titleRes.filter((r) => r.test(title)).length * 10 + (s.text ? 1 : 0) + bonus;
        hits.push({
          lawId: law.id,
          law: law.title,
          short: SHORT_LABEL[law.id] ?? law.title,
          no: s.no,
          title: s.title,
          snippet: snippetAround(s.text, from.length ? from : needed),
          score,
        });
      }
    }
  };
  if (laws.size) {
    look((id) => laws.has(id), everyWord);
    if (numbers.length && !hits.length && !words.some((w) => NOT_SECTION.test(w))) look((id) => laws.has(id), []);
  } else {
    // "evidence 17" is the QSO's; "section 193 false evidence" is not there, so then it is a word in any law.
    look((id) => maybe.has(id), words.length || numbers.length ? words : everyWord, 5);
    if (!numbers.length || !hits.length) look((id) => !maybe.has(id) && !NAMED_ONLY.has(id), everyWord);
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

const cache = new Map<string, Promise<FullLaw>>();

/** One full statute, fetched once per page visit. One that failed is asked for again next time. */
export function loadFullLaw(id: string): Promise<FullLaw> {
  let p = cache.get(id);
  if (!p) {
    p = fetch(`/statutes/full/${id}.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`${id} ${r.status}`);
        return r.json() as Promise<FullLaw>;
      })
      .catch((e) => {
        cache.delete(id);
        throw e;
      });
    cache.set(id, p);
  }
  return p;
}
