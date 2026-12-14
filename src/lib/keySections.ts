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
  'qso-1984': ['qso', 'qanun', 'shahadat', 'evidence'],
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

/** "income tax 114" reads as the short name "income-tax" and the number 114. */
const JOINED: [RegExp, string][] = [
  [/\bincome\s+tax\b/g, 'income-tax'],
  [/\bsales\s+tax\b/g, 'sales-tax'],
];
const queryTokens = (query: string) =>
  JOINED.reduce((q, [re, to]) => q.replace(re, to), query.toLowerCase())
    .split(/[\s,]+/)
    .filter(Boolean);

/** The laws a section search should load for this query: all but the large ones, and any large one it names. */
export function lawsToLoad(query: string): string[] {
  const named = new Set(queryTokens(query).flatMap((t) => Object.entries(SHORT_NAMES).filter(([, n]) => n.includes(t)).map(([id]) => id)));
  return FULL_TEXT_IDS.filter((id) => !NAMED_ONLY.has(id) || named.has(id));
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
 * section number; a law's short name ("crpc") picks that law. Title matches rank above text matches.
 */
export function searchSections(laws: FullLaw[], query: string, limit = 20): SectionHit[] {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return [];
  const pickLaws = new Set<string>();
  const numbers: string[] = [];
  const words: string[] = [];
  for (const t of tokens) {
    const named = Object.entries(SHORT_NAMES).filter(([, names]) => names.includes(t));
    if (named.length && !['art', 'article', 'order', 'o.'].includes(t)) for (const [id] of named) pickLaws.add(id);
    else if (/^\d{1,3}[a-z]{0,3}$/.test(t)) numbers.push(t);
    else if (!['s', 's.', 'sec', 'sec.', 'section', 'art', 'art.', 'article', 'order', 'o.'].includes(t)) words.push(t);
  }
  if (numbers.length === 0 && words.length === 0) return [];
  const res = words.map(wordStart);
  const hits: SectionHit[] = [];
  for (const law of laws) {
    if (pickLaws.size ? !pickLaws.has(law.id) : NAMED_ONLY.has(law.id)) continue;
    for (const s of law.sections) {
      const no = s.no.toLowerCase();
      if (numbers.length && !numbers.includes(no)) continue;
      const title = s.title.toLowerCase();
      const text = s.text.toLowerCase();
      if (!res.every((r) => r.test(title) || r.test(text))) continue;
      const score = (numbers.length ? 100 : 0) + res.filter((r) => r.test(title)).length * 10 + (s.text ? 1 : 0);
      hits.push({
        lawId: law.id,
        law: law.title,
        short: SHORT_LABEL[law.id] ?? law.title,
        no: s.no,
        title: s.title,
        snippet: snippetAround(s.text, words),
        score,
      });
    }
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

const cache = new Map<string, Promise<FullLaw | null>>();

/** Loads full statutes, each once per page visit (about 5.8 MB for all but the tax laws, less over the wire). */
export function loadFullLaws(ids: string[]): Promise<FullLaw[]> {
  return Promise.all(
    ids.map((id) => {
      let p = cache.get(id);
      if (!p) {
        p = fetch(`/statutes/full/${id}.json`)
          .then((r) => (r.ok ? (r.json() as Promise<FullLaw>) : null))
          .catch(() => {
            cache.delete(id);
            return null;
          });
        cache.set(id, p);
      }
      return p;
    }),
  ).then((all) => all.filter((x): x is FullLaw => !!x));
}
