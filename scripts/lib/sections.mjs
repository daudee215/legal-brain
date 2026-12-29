/**
 * The sections a judgment cites, as "law:no" ("crpc-1898:497", "cpc-1908:O. XXXIX", "constitution-1973:199").
 * Code only: a section number (or a list of them) followed closely by a law's name. A number counts only when that
 * law's official full text has a section with that number, so a stray "section 9999" or a misread law is dropped.
 */

/** After "Income Tax Ordinance": the repealed one of 1979 (or an older one), whose sections have other numbers. */
export const NOT_1979 = String.raw`(?!\s*,?\s*(?:of\s+)?(?:\([^)]*\)\s*)?19\d\d|\s*,?\s*\([^)0-9]*19\d\d)`;

const TAX_2001 = /Income\s+Tax\s+Ordinance\W{0,4}(?:of\s+)?(?:\([^)]*\)\s*)?2001/i;
const TAX_1979 = new RegExp(TAX_2001.source.replace('2001', '1979'), 'i');
const times = (text, year) => (text.match(new RegExp(String.raw`\bOrdinance\W{0,4}(?:of\s+)?(?:\([^)]*\)\s*)?${year}|\b${year}\s+Ordinance`, 'gi')) ?? []).length;
/** A judgment about the 1979 one often goes on to write "section 62 of the Income Tax Ordinance", with no year. */
const about1979 = (text) => TAX_1979.test(text) && times(text, 1979) > times(text, 2001);

/** Whether a judgment cites the Income Tax Ordinance, 2001. */
export const citesTax2001 = (text) => TAX_2001.test(text) || (new RegExp(String.raw`Income\s+Tax\s+Ordinance${NOT_1979}`, 'i').test(text) && !about1979(text));

/** Law names as judgments write them, for the laws with full text. Ambiguous ones ("the Act") are left out. */
export const LAW_NAMES = [
  ['crpc-1898', String.raw`Cr\.?\s?P\.?\s?C\.?|Code\s+of\s+Criminal\s+Procedure`],
  ['ppc-1860', String.raw`P\.?\s?P\.?\s?C\.?|Pakistan\s+Penal\s+Code`],
  ['cpc-1908', String.raw`C\.?\s?P\.?\s?C\.?|Code\s+of\s+Civil\s+Procedure`],
  ['qso-1984', String.raw`Q\.?\s?S\.?\s?O\.?|Qanun-?e-?Shahadat(?:\s+Order)?`],
  ['constitution-1973', String.raw`(?:the\s+)?Constitution(?:\s+of\s+(?:the\s+)?Islamic\s+Republic\s+of\s+Pakistan)?(?:,?\s+1973)?`],
  ['limitation-1908', String.raw`Limitation\s+Act`],
  ['specific-relief-1877', String.raw`Specific\s+Relief\s+Act`],
  ['contract-1872', String.raw`Contract\s+Act`],
  ['tpa-1882', String.raw`Transfer\s+of\s+Property\s+Act|T\.?\s?P\.?\s?A\.?`],
  ['family-courts-1964', String.raw`(?:West\s+Pakistan\s+)?Family\s+Courts\s+Act`],
  ['mflo-1961', String.raw`Muslim\s+Family\s+Laws?\s+Ordinance|M\.?\s?F\.?\s?L\.?\s?O\.?`],
  ['guardians-1890', String.raw`Guardians?\s+and\s+Wards\s+Act`],
  ['succession-1925', String.raw`Succession\s+Act`],
  ['punjab-rent-2009', String.raw`Punjab\s+Rented\s+Premises\s+Act`],
  ['court-fees-1870', String.raw`Court[- ]?Fees?\s+Act`],
  ['nia-1881', String.raw`Negotiable\s+Instruments\s+Act`],
  ['illegal-dispossession-2005', String.raw`Illegal\s+Dispossession\s+Act`],
  ['firf-2001', String.raw`Financial\s+Institutions\s+\(Recovery\s+of\s+Finances\)\s+Ordinance|F\.?I\.?\(?R\.?F\.?\)?\s+Ordinance`],
  ['ata-1997', String.raw`Anti-?Terrorism\s+Act|A\.?\s?T\.?\s?A\.?`],
  ['cnsa-1997', String.raw`Control\s+of\s+Narcotic\s+Substances\s+Act|C\.?\s?N\.?\s?S\.?\s?A\.?`],
  ['stamp-1899', String.raw`Stamp\s+Act`],
  ['police-order-2002', String.raw`Police\s+Order`],
  ['peca-2016', String.raw`Prevention\s+of\s+Electronic\s+Crimes\s+Act|PECA`],
  ['juvenile-2018', String.raw`Juvenile\s+Justice\s+System\s+Act`],
  ['corruption-1947', String.raw`Prevention\s+of\s+Corruption\s+Act`],
  ['punjab-arms-1965', String.raw`Punjab\s+Arms\s+Ordinance`],
  ['arbitration-1940', String.raw`Arbitration\s+Act`],
  ['easements-1882', String.raw`Easements\s+Act`],
  ['punjab-preemption-1991', String.raw`Punjab\s+Pre-?emption\s+Act`],
  ['punjab-land-revenue-1967', String.raw`(?:Punjab|West\s+Pakistan)\s+Land\s+Revenue\s+Act`],
  ['punjab-tenancy-1887', String.raw`Punjab\s+Tenancy\s+Act`],
  ['civil-servants-1973', String.raw`(?<!(?:Punjab|Sindh|Khyber\s+Pakhtunkhwa|N\.?W\.?F\.?P\.?|Balochistan)\s+)Civil\s+Servants\s+Act`],
  ['companies-2017', String.raw`Companies\s+Act,?\s+2017`],
  ['registration-1908', String.raw`(?<!(?:Societies|Deaths|Marks|Vehicles|Partnership)\s+)Registration\s+Act`],
  ['dmma-1939', String.raw`Dissolution\s+of\s+Muslim\s+Marriages?\s+Act|D\.?\s?M\.?\s?M\.?\s?A\.?`],
  ['nao-1999', String.raw`National\s+Accountability\s+(?:Bureau\s+)?Ordinance|NAB\s+Ordinance|N\.?A\.?O\.?(?:,?\s+1999)?`],
  ['customs-1969', String.raw`Customs\s+Act`],
  ['sales-tax-1990', String.raw`Sales\s+Tax\s+Act`],
  ['law-reforms-1972', String.raw`Law\s+Reforms?\s+Ordinance`],
  ['elections-2017', String.raw`Elections?\s+Act,?\s+2017`],
  ['ira-2012', String.raw`(?<!(?:Punjab|Sindh|Khyber\s+Pakhtunkhwa|Balochistan)\s+)Industrial\s+Relations\s+Act,?\s+2012`],
  ['federal-excise-2005', String.raw`Federal\s+Excise\s+Act`],
  ['service-tribunals-1973', String.raw`(?<!(?:Punjab|Sindh|Khyber\s+Pakhtunkhwa|N\.?W\.?F\.?P\.?|Balochistan)\s+)Service\s+Tribunals?\s+Act`],
  ['explosive-substances-1908', String.raw`Explosive\s+Substances\s+Act`],
  ['zina-1979', String.raw`Offence\s+of\s+Zina\s+\(Enforcement\s+of\s+Hud(?:oo|u)d\)\s+Ordinance|Zina\s+Ordinance`],
  ['punjab-civil-servants-1974', String.raw`Punjab\s+Civil\s+Servants\s+Act`],
  ['banking-companies-1962', String.raw`Banking\s+Companies\s+Ordinance`],
  ['standing-orders-1968', String.raw`Standing\s+Orders\)?\s+Ordinance`],
  ['nadra-2000', String.raw`National\s+Database\s+and\s+Registration\s+Authority\s+Ordinance|NADRA\s+Ordinance`],
  ['sindh-rent-1979', String.raw`Sindh?\s+Rented\s+Premises\s+Ordinance`],
  ['sindh-civil-servants-1973', String.raw`Sindh?\s+Civil\s+Servants\s+Act`],
  ['urban-rent-1959', String.raw`(?:West\s+Pakistan\s+)?Urban\s+Rent\s+Restriction\s+Ordinance`],
  ['income-tax-2001', String.raw`Income\s+Tax\s+Ordinance(?:,?\s+2001|${NOT_1979})`],
];

const NO = String.raw`\d{1,3}(?:-?[A-Z]{1,3})?`;
/** "(2)", "(b)", "(1)(c)" after a number: kept off the section number itself. */
const SUB = String.raw`(?:\s?\([0-9a-zA-Z]{1,5}\))*`;
const LIST = String.raw`${NO}${SUB}(?:\s*(?:,|/|&|and|read\s+with|r/w)\s*${NO}${SUB})*`;
const WORD = String.raw`(?:Sections?|Secs?\.|Ss?\.|u/ss?\.?|Articles?|Arts?\.)`;
/** Up to a few words between the numbers and the law: "of the", "of", "ibid" is not followed. */
const GAP = String.raw`\s*,?\s*(?:of\s+(?:the\s+)?)?`;

const NAMED = LAW_NAMES.map(([id, name]) => [id, new RegExp(String.raw`\b${WORD}\s*(${LIST})${GAP}(?:${name})(?![A-Za-z])`, 'gi')]);
const ORDER = /\bO(?:rder|\.)\s*([IVXL]{1,7}-?[A-Z]?)\b[^.]{0,40}?\b(?:C\.?\s?P\.?\s?C\.?|Code\s+of\s+Civil\s+Procedure)/g;

/** "9-C" of the narcotics Act is how lawyers write section 9(c); a letter after any other number is a section of its own. */
const CLAUSES = { 'cnsa-1997': /^9[A-D]$/ };

const clean = (no) => no.replace(/-/g, '').toUpperCase();

/**
 * The sections cited, most often first. `valid` maps a law id to the set of its section numbers (full text).
 * Returns at most `max` of them.
 */
export function sectionsCited(text, valid, max = 8) {
  const n = new Map();
  const add = (law, cited) => {
    const no = !valid[law]?.has(cited) && CLAUSES[law]?.test(cited) ? cited.slice(0, -1) : cited;
    if (!valid[law]?.has(no)) return;
    const key = `${law}:${no}`;
    n.set(key, (n.get(key) ?? 0) + 1);
  };
  for (const [law, re] of NAMED) {
    re.lastIndex = 0;
    const skipBare = law === 'income-tax-2001' && about1979(text);
    for (const m of text.matchAll(re)) {
      if (skipBare && !TAX_2001.test(text.slice(m.index, m.index + m[0].length + 15))) continue;
      // "497(2)" is section 497: the bracketed sub-section is dropped before the numbers are read.
      for (const one of m[1].replace(/\([^)]*\)/g, '').matchAll(new RegExp(`(${NO})`, 'g'))) add(law, clean(one[1]));
    }
  }
  for (const m of text.matchAll(ORDER)) add('cpc-1908', `O. ${m[1].replace(/-/g, '').toUpperCase()}`);
  return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([k]) => k);
}

