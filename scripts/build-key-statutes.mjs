/**
 * Full official text, every section, of the key statutes the app links to (src/data/library.ts).
 * Source: the official Pakistan Code, Punjab Code, Sindh Code and KP Code PDFs, government publications of the law itself.
 *
 *   node scripts/build-key-statutes.mjs            # download (cached in .cache/statutes-full) and build
 *
 * Writes public/statutes/full/<id>.json: { id, title, source, fetchedAt, sections: [{ no, title, text }] }.
 * How it finds sections: the PDF opens with a table of contents ("302. Punishment of qatl-i-amd"); the body
 * repeats each heading at the start of a line. Walking the contents in order and only accepting the next
 * expected number stops footnote numbers and clause numbers being mistaken for sections.
 */
import fs from 'node:fs';
import path from 'node:path';

export const KEY_STATUTES = [
  { id: 'constitution-1973', title: 'Constitution of the Islamic Republic of Pakistan, 1973', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator9d8e2ecc414c6d3371ac41114b61a2c4.pdf' },
  { id: 'crpc-1898', title: 'Code of Criminal Procedure, 1898', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator7db1e56f0f1d39a6e67573ec6b0944e2.pdf' },
  { id: 'ppc-1860', title: 'Pakistan Penal Code, 1860', pdf: 'https://pakistancode.gov.pk/pdffiles/administratord5622ea3f15bfa00b17d2cf7770a8434.pdf' },
  { id: 'cpc-1908', title: 'Code of Civil Procedure, 1908', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator6598dabbad120033d4d42d717dcf9755.pdf' },
  { id: 'qso-1984', title: 'Qanun-e-Shahadat Order, 1984', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator01031a2c8cddc523d08a0df0ec37d7d0.pdf' },
  { id: 'limitation-1908', title: 'Limitation Act, 1908', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator3294e35255f255ea96b3356091fb4844.pdf' },
  { id: 'punjab-rent-2009', title: 'Punjab Rented Premises Act, 2009', pdf: 'https://punjabcode.punjab.gov.pk/uploads/articles/THE_PUNJAB_RENTED_PREMISES_ACT_2009.doc.pdf' },
  { id: 'family-courts-1964', title: 'Family Courts Act, 1964', pdf: 'https://pakistancode.gov.pk/pdffiles/administratorf08eaec19066a65a1b82cb4ad49feb4d.pdf' },
  { id: 'contract-1872', title: 'Contract Act, 1872', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator8332a6df32386960ac7d81a5cf7aade2.pdf' },
  { id: 'specific-relief-1877', title: 'Specific Relief Act, 1877', pdf: 'https://pakistancode.gov.pk/pdffiles/administratorf257754bbb3c6863d879492bc8cd8f6e.pdf' },
  { id: 'tpa-1882', title: 'Transfer of Property Act, 1882', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator77923ce792b475e339e1f46ba0442da3.pdf' },
  { id: 'succession-1925', title: 'Succession Act, 1925', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator4a6efe2b68e892d437aea98367cf6687.pdf' },
  { id: 'guardians-1890', title: 'Guardians and Wards Act, 1890', pdf: 'https://pakistancode.gov.pk/pdffiles/administratord265c726d2d564a9377ed7a8e04708ae.pdf' },
  { id: 'mflo-1961', title: 'Muslim Family Laws Ordinance, 1961', pdf: 'https://pakistancode.gov.pk/pdffiles/administratoreecaf3b490e2d43d2e3b50c0c068b5d7.pdf' },
  { id: 'court-fees-1870', title: 'Court Fees Act, 1870', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator9d60b89fa3dd51147d677e764c8772e3.pdf' },
  { id: 'nia-1881', title: 'Negotiable Instruments Act, 1881', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator2bbb145adb573172ec68151f4e70dfb5.pdf' },
  { id: 'illegal-dispossession-2005', title: 'Illegal Dispossession Act, 2005', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator8af69a2733e5a880a7795e33df01e2e8.pdf' },
  { id: 'firf-2001', title: 'Financial Institutions (Recovery of Finances) Ordinance, 2001', pdf: 'https://pakistancode.gov.pk/pdffiles/administratorcf20efcd7f792c08850503359c31ce76.pdf' },
  { id: 'ata-1997', title: 'Anti-Terrorism Act, 1997', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator0c000814bbb1b4188b0855eb6e5dd446.pdf' },
  { id: 'cnsa-1997', title: 'Control of Narcotic Substances Act, 1997', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator739c7aa745c5afab5decf2e100caf1c5.pdf' },
  { id: 'stamp-1899', title: 'Stamp Act, 1899 (as applied in Punjab)', pdf: 'https://punjabcode.punjab.gov.pk/uploads/articles/stamp-act-1899-doc1-doc-doc-pdf1.pdf' },
  { id: 'police-order-2002', title: 'Police Order, 2002', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator91032d4ee5bd880388b96d54d5540865.pdf' },
  { id: 'peca-2016', title: 'Prevention of Electronic Crimes Act, 2016', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator6a061efe0ed5bd153fa8b79b8eb4cba7.pdf' },
  { id: 'juvenile-2018', title: 'Juvenile Justice System Act, 2018', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator01c49d3cff67abf97e39c2e1d6dacc43.pdf' },
  { id: 'corruption-1947', title: 'Prevention of Corruption Act, 1947', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator6b1051bf89aaeb5e9afc3cf2b141fc0b.pdf' },
  { id: 'punjab-arms-1965', title: 'Punjab Arms Ordinance, 1965', pdf: 'https://punjabcode.punjab.gov.pk/uploads/articles/28-punjab-arms-ordinance-1965-xx-of-1965-doc-pdf.pdf' },
  { id: 'punjab-women-2016', title: 'Punjab Protection of Women against Violence Act, 2016', pdf: 'https://punjabcode.punjab.gov.pk/uploads/articles/punjab-protection-of-women-against-violence-act-2016-pdf2.pdf' },
  { id: 'arbitration-1940', title: 'Arbitration Act, 1940', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator0a802e3468735238090ceede22ccfd11.pdf' },
  { id: 'easements-1882', title: 'Easements Act, 1882', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator60670d614d75e2e43264070cfeefe0cb.pdf' },
  { id: 'partition-1893', title: 'Partition Act, 1893', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator32d19e5c21e9875c8aa6e9e234f86153.pdf' },
  { id: 'punjab-partition-2012', title: 'Punjab Partition of Immovable Property Act, 2012', pdf: 'https://punjabcode.punjab.gov.pk/uploads/articles/PUNJAB_PARTITION_OF_IMMOVABLE_PROPERTY_ACT%2C_2012.doc.pdf' },
  { id: 'punjab-preemption-1991', title: 'Punjab Pre-emption Act, 1991', pdf: 'https://punjabcode.punjab.gov.pk/uploads/articles/THE_PUNJAB_PRE-EMPTION_ACT%2C_1991.doc.pdf' },
  { id: 'punjab-land-revenue-1967', title: 'Punjab Land Revenue Act, 1967', pdf: 'https://punjabcode.punjab.gov.pk/uploads/articles/punjab-land-revenue-act-1967-pdf.pdf' },
  { id: 'punjab-tenancy-1887', title: 'Punjab Tenancy Act, 1887', pdf: 'https://punjabcode.punjab.gov.pk/uploads/articles/THE_PUNJAB_TENANCY_ACT%2C_18871.pdf' },
  { id: 'punjab-civil-courts-1962', title: 'Punjab Civil Courts Ordinance, 1962', pdf: 'https://punjabcode.punjab.gov.pk/uploads/articles/punjab-civil-courts-ordinance-1962-pdf.pdf' },
  { id: 'punjab-adr-2019', title: 'Punjab Alternate Dispute Resolution Act, 2019', pdf: 'https://punjabcode.punjab.gov.pk/uploads/articles/punjab-alternate-dispute-resolution-act-2019-docx2-pdf.pdf' },
  { id: 'punjab-consumer-2005', title: 'Punjab Consumer Protection Act, 2005', pdf: 'https://punjabcode.punjab.gov.pk/uploads/articles/the_punjab_consumer_protection_act_2005-pdf.pdf' },
  { id: 'shariat-application-1962', title: 'West Pakistan Muslim Personal Law (Shariat) Application Act, 1962', pdf: 'https://punjabcode.punjab.gov.pk/uploads/articles/west-pakistan-muslim-personal-law-shariat-application-act-1962-pdf.pdf' },
  { id: 'civil-servants-1973', title: 'Civil Servants Act, 1973', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator09f6f0996bae74d218dd6d1ecedd0318.pdf' },
  { id: 'companies-2017', title: 'Companies Act, 2017', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator89de324eeaa53c96ff701820d2e007e4.pdf' },
  { id: 'registration-1908', title: 'Registration Act, 1908 (as applied in Punjab)', pdf: 'https://punjabcode.punjab.gov.pk/uploads/articles/registration-act-1908-doc-pdf.pdf' },
  { id: 'dmma-1939', title: 'Dissolution of Muslim Marriages Act, 1939', pdf: 'https://pakistancode.gov.pk/pdffiles/administratorfb32d6015ae887e6d6b85018961842ea.pdf' },
  { id: 'nao-1999', title: 'National Accountability Ordinance, 1999', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator889746414e53d53e4398264cda458947.pdf' },
  { id: 'customs-1969', title: 'Customs Act, 1969', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator6d344e569c576550c200d66afb7b28f6.pdf' },
  { id: 'sales-tax-1990', title: 'Sales Tax Act, 1990', pdf: 'https://pakistancode.gov.pk/pdffiles/administratorf6d20932403661e059756ab223d8542b.pdf' },
  { id: 'law-reforms-1972', title: 'Law Reforms Ordinance, 1972', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator2f014178e3b389ac0e5fb767f5bd3102.pdf' },
  { id: 'elections-2017', title: 'Elections Act, 2017', pdf: 'https://pakistancode.gov.pk/pdffiles/administratorf21c97fb85cfdc593f840a4c008caa45.pdf' },
  { id: 'ira-2012', title: 'Industrial Relations Act, 2012', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator964ce81cc171ed5dcd0960630e922422.pdf' },
  { id: 'federal-excise-2005', title: 'Federal Excise Act, 2005', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator06f0200ef997b50983df81ea052e8011.pdf' },
  { id: 'service-tribunals-1973', title: 'Service Tribunals Act, 1973', pdf: 'https://pakistancode.gov.pk/pdffiles/administratora25489da1a9ed8c9c927a144f6511732.pdf' },
  { id: 'explosive-substances-1908', title: 'Explosive Substances Act, 1908', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator5dbb86c6777e1410c2ec051c7402c27c.pdf' },
  { id: 'zina-1979', title: 'Offence of Zina (Enforcement of Hudood) Ordinance, 1979', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator013dce43abb4246aff25c6c343830235.pdf' },
  { id: 'punjab-civil-servants-1974', title: 'Punjab Civil Servants Act, 1974', pdf: 'https://punjabcode.punjab.gov.pk/uploads/articles/the_punjab_civil_servants_act-_1974-pdf1.pdf' },
  { id: 'banking-companies-1962', title: 'Banking Companies Ordinance, 1962', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator53b33d7c0ff80d13e0b8f5e4bd578970.pdf' },
  { id: 'standing-orders-1968', title: 'Industrial and Commercial Employment (Standing Orders) Ordinance, 1968', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator5b5a573f3bc475ac52eaf06c3dba6c45.pdf' },
  { id: 'nadra-2000', title: 'National Database and Registration Authority Ordinance, 2000', pdf: 'https://pakistancode.gov.pk/pdffiles/administrator413b54beecc75f8df45c9a57fcea6d16.pdf' },
  { id: 'sindh-rent-1979', title: 'Sindh Rented Premises Ordinance, 1979', pdf: 'https://sindhlaws.gov.pk/Setup/Publications_SindhCode/PUB-15-000484.pdf' },
  { id: 'sindh-civil-servants-1973', title: 'Sindh Civil Servants Act, 1973', pdf: 'https://sindhlaws.gov.pk/Setup/Publications_SindhCode/PUB-15-000293.pdf' },
  { id: 'urban-rent-1959', title: 'West Pakistan Urban Rent Restriction Ordinance, 1959 (as applied in Khyber Pakhtunkhwa)', pdf: 'https://kpcode.kp.gov.pk/uploads/1959_06_THE_WEST_PAKISTAN_URBAN_RENT_RESTRICTION_ORDINANCE_1959.pdf' },
  { id: 'income-tax-2001', title: 'Income Tax Ordinance, 2001', pdf: 'https://pakistancode.gov.pk/pdffiles/administratorc09ecd376211abe32a7e44510f3fd719.pdf' },
];

const HEAD = /^(\d{1,3}[A-Z]{0,3})\.\s+(.*)$/;
/** Some contents pages drop the dot: "1 Short title, extent and commencement. 1" (the Registration and Customs Acts). */
const LOOSE_HEAD = /^(\d{1,3}[A-Z]{0,4})\.?\s+([A-Z\[*].*)$/;
/** A contents title without its dot leaders and page number: "Exemption. ......……....50" → "Exemption." */
const cleanTitle = (t, loose) => {
  const u = t.replace(/\s*(?:[.…·]\s*){3,}.*$/, '').replace(/\s+/g, ' ').trim();
  // A page number after the title, but not the number of a provision it names ("under section 8").
  if (!loose || /\b(?:sections?|articles?|orders?|rules?|schedules?|chapters?|parts?|clauses?|paragraphs?|regulations?)\s+\d{1,3}(?:\s*-\s*\d{1,3})?$/i.test(u)) return u;
  return u.replace(/\s+\d{1,3}(?:\s*-\s*\d{1,3})?$/, '');
};
/** In the body an inserted provision starts with the amendment bracket: "[10A. Right to fair trial." */
const BODY_HEAD = /^\[?(\d{1,3}[A-Z]{0,4})\.\s*(.*)$/;
/** A heading printed with no dot ("[27A Valuation of immovable property.", "12 Term of office of …", "(2E) Removal of
 *  Chairperson and members." in the PECA, where "(2E)" is otherwise a sub-section label): taken only when its
 *  title matches the contents closely, since plain text lines also start with a number. */
const noDot = (line) => {
  const m = line.match(BODY_HEAD_NODOT);
  return m ? [m[0], m[1] ?? m[2], m[3]] : null;
};
const BODY_HEAD_NODOT = /^\[?(?:\((\d{1,3}[A-Z]{1,4})\)|(\d{1,3}[A-Z]{0,4}))\s+[“"]?([A-Z].*)$/;
/** Page furniture and amendment footnotes, not law. */
const NOISE = [
  /^Page \d+ of \d+$/i,
  /^_{2,}$/,
  /^\d{1,3}$/,
  /^\d{1,3}[a-z]$/, // a footnote mark with a letter ("31b", the Customs Act)
  /^\[[:;.,]?\]$/,
  /^(?:\d{1,3}\s*)?(?:Ins|Subs|Added|Omitted|Rep|Renumbered|The words?|Original|Now see|For the|Sub-?section|Clause|Proviso)\b.{0,160}\b(?:by|vide|ibid)\b.*\b(?:Act|Ord(?:inance)?|P\.?O\.?|Order|A\.?O\.?|Regulation|Law)\b.*$/i,
];
/** An amendment note printed as its own line: "Clause (9AB) inserted through Finance Act, 2026." (the Sales Tax Act). */
const NOTE = /^(?:\d{1,3}\s+)?(?:New |The |Earlier |After |Clause|Section|Sub-?section|Sub-?clause|Words?|Expression|Comma|Figures?|Proviso|Explanation|Para(?:graph)?)[^.]{0,160}\b(?:inserted|substituted|omitted|added|renumbered|re-numbered)\s+(?:through|by|vide)\b[^.]{0,80}\b(?:Act|Ordinance|Order)\b[^.]{0,40}\.?$/i;
/** The last words before old wording is quoted: "The substituted section read as follows:". */
const LEAD_IN = /\b(?:reads?\s+as|(?:was|were)\s+as|as)\s+(?:follows?|under)\b\W*$|\bread\W*$|\breproduced\s+(?:as\s+)?(?:below|under)\W*$/i;

/**
 * Laws whose official PDF prints what a section used to say in small type: at the foot of each page (the tax laws) or
 * in "LEGAL REFERENCE" notes after each chapter (the Customs Act). `size` is the largest type those notes use; `to` is
 * where the rule stops, since the Income Tax Ordinance's own schedules have rate tables in the same small type.
 */
const SMALL_PRINT = {
  'income-tax-2001': { size: 9.4, to: /^THE FIRST SCHEDULE$/ },
  'sales-tax-1990': { size: 6.9 },
  'customs-1969': { size: 9.4, everywhere: true },
};
const FOOTNOTE_MARK = /^(?:\d{1,4}[a-z]?|\*)$/;
const FOOTNOTE = /\b(?:inserted|substituted|omitted|added|deleted|re-?numbered|amended|corrected|expressions?|words?|figures?|commas?|semi-?colon|full stop|earlier|vide|remained effective)\b/i;

/** The law's own lines, from pdfText's [text, type size, page] lines: without the footnotes that quote its old wording. */
export function dropFootnotes(id, lines) {
  const rule = SMALL_PRINT[id];
  if (!rule) return lines.map(([text]) => text);
  if (rule.everywhere) return lines.filter(([text, size]) => size > rule.size && !/^LEGAL REFERENCES?$/i.test(text)).map(([text]) => text);
  // The heading itself, not the line of the contents page that names it.
  const stop = rule.to ? lines.findLastIndex(([text, size]) => size > rule.size && rule.to.test(text)) : lines.length;
  const out = [];
  let open = false; // the page before ended inside a quotation
  for (let from = 0; from < stop; ) {
    let to = from;
    while (to < stop && lines[to][2] === lines[from][2]) to++;
    const page = lines.slice(from, to).filter(([text]) => text !== '..');
    from = to;
    // The run of small type that ends the page.
    let foot = page.length;
    while (foot > 0 && page[foot - 1][1] <= rule.size) foot--;
    const run = page.slice(foot).map(([text]) => text);
    const first = run.findIndex((text, i) => FOOTNOTE_MARK.test(text) && FOOTNOTE.test(`${run[i + 1]} ${run[i + 2]}`));
    // Before the first footnote of the page: a footnote running on from the page before, or a table of the law itself
    // in small type (the penalties of section 182), whose columns are narrow.
    const head = (first < 0 ? run : run.slice(0, first)).filter((text) => !FOOTNOTE_MARK.test(text));
    const runsOn = !head.length || head.some((text) => text.length >= 65) || (open && head.length < 20);
    const cut = foot + (runsOn ? 0 : first < 0 ? run.length : first);
    out.push(...page.slice(0, cut).map(([text]) => text));
    const notes = page.slice(cut).map(([text]) => text);
    open = notes.length > 0 && LEAD_IN.test(notes.at(-1));
  }
  return [...out, ...lines.slice(stop).map(([text]) => text)];
}

const isNoise = (line) => NOISE.some((re) => re.test(line.trim())) || NOTE.test(line.trim());
/** A running page header such as "Sales Tax Act, 1990", repeated on every page. */
const runningHeaders = (lines) => {
  const n = new Map();
  for (const l of lines) if (l.length < 60 && /\b(?:Act|Ordinance|Order),?\s+(?:No\.?\s+[IVXLC]+\s+of\s+)?\d{4}\b/i.test(l)) n.set(l, (n.get(l) ?? 0) + 1);
  // Ten times in a long law; in a short one (the Sindh Rented Premises Ordinance has eleven pages) a line in capitals
  // naming the law, on most pages, is its page header too.
  const capitals = (l) => { const u = l.replace(/\bNo\./, ''); return u === u.toUpperCase(); };
  return new Set([...n].filter(([l, c]) => c >= 10 || (c >= 4 && capitals(l))).map(([l]) => l));
};

const num = (no) => {
  const m = no.match(/^(\d+)([A-Z]*)$/);
  return m ? [Number(m[1]), m[2]] : [Infinity, ''];
};
const after = (a, b) => {
  const [x, xs] = num(a);
  const [y, ys] = num(b);
  return x > y || (x === y && xs > ys);
};

/** Contents entries in order, up to where the body starts (the second "1." heading). */
export function contents(lines, loose = false) {
  const toc = [];
  let start = -1;
  for (const [i, raw] of lines.entries()) {
    const m = raw.trim().match(loose ? LOOSE_HEAD : HEAD) ?? (toc.length > 3 && raw.trim() === `${toc[0].no}.` ? [raw, toc[0].no, ''] : null);
    if (!m) continue;
    if (m[1] === toc[0]?.no && toc.length > 3) {
      start = i;
      break;
    }
    // The same number again after an "Omitted" line: a section put back later (Income Tax s.236Y, omitted in 2021,
    // inserted again in 2022). The later, live entry is the one in force.
    if (toc.length && m[1] === toc.at(-1).no && /omitted|repealed/i.test(toc.at(-1).title) && !/omitted|repealed/i.test(m[2])) {
      toc.at(-1).title = cleanTitle(m[2], loose);
      continue;
    }
    if (toc.length && !after(m[1], toc.at(-1).no)) continue;
    toc.push({ no: m[1], title: cleanTitle(m[2], loose) });
  }
  // A contents page that prints page numbers after most titles (the Income Tax Ordinance): drop them from all.
  const paged = toc.filter((t) => /\s\d{1,4}$/.test(t.title)).length;
  if (toc.length > 10 && paged > toc.length * 0.6) for (const t of toc) t.title = t.title.replace(/\s+\d{1,4}$/, '');
  return { toc, start };
}

/** Every title on the contents pages by its number, however it is printed ("440 Mischief committed…", "[13-A.Tenant to be …"). */
function contentsTitles(lines, start) {
  const titles = new Map();
  for (const [i, line] of lines.slice(0, start).entries()) {
    const m = line.trim().match(/^\W{0,3}(\d{1,3})\s?-?\s?([A-Z]{0,4})\.?\s*([A-Z].*)$/);
    if (!m) continue;
    // The rest of a title that wrapped ("…on repairs under the orders of a" / "local authority.").
    const more = /^[a-z]/.test(lines[i + 1] ?? '') && !/[.\]]$/.test(m[3]) ? ` ${lines[i + 1]}` : '';
    titles.set(m[1] + m[2], cleanTitle(m[3] + more, true).replace(/\s*…+\s*\d+$|[\s.\]]+$/, ''));
  }
  return titles;
}

const key = (t) => t.toLowerCase().replace(/\[[^\]]*\]?/g, '').replace(/[^a-z]/g, '').slice(0, 14);
/** The same with a bracketed amendment kept: "[Short title]. This Ordinance…" (the NAB Ordinance). */
const keyKept = (t) => t.toLowerCase().replace(/[^a-z]/g, '').slice(0, 14);

/** Does this body line open the contents entry? Same number, and the title starts the same way (or it is a
 *  bracketed repealed heading). That keeps numbered lists inside a section from being taken for sections. */
function opens(line, next, entry) {
  const m = line.match(BODY_HEAD);
  if (!m) {
    const d = noDot(line);
    if (!d || d[1] !== entry.no) return null;
    const want = key(entry.title);
    return want.length >= 10 && key(d[2]).startsWith(want.slice(0, 12)) ? d : null;
  }
  if (m[1] !== entry.no) return null;
  const rest = m[2] || next || '';
  const want = key(entry.title);
  const got = key(rest);
  const repealed = /^\[/.test(m[2]) || /repealed|omitted/i.test(entry.title);
  if (repealed && /^\[|repealed|omitted|^\*(?:\s*\*){2}/i.test(rest)) return [m[0], m[1], m[2]];
  const n = Math.min(want.length, 10);
  const like = (g) => n >= 3 && g.length >= Math.min(n, 5) && (g.startsWith(want.slice(0, n)) || want.startsWith(g.slice(0, n)));
  if (like(got) || like(keyKept(rest))) return [m[0], m[1], m[2]];
  return null;
}

/** Old wording quoted in a note: "The original section 133 read as follows:" / "133. Reference to High Court.- (1) …". */
const quoted = (body, i) => LEAD_IN.test(`${body[i - 2] ?? ''} ${body[i - 1] ?? ''}`);

/**
 * Where each contents entry starts in the body. Every line that could open an entry is a candidate; the answer is
 * the longest run of candidates in contents order and page order together. A footnote quoting a section's old
 * wording further down (the Customs Act has many) cannot then pull the reading past the real sections.
 */
function chain(toc, body, margin = false) {
  const byNo = new Map();
  for (const [i, line] of body.entries()) {
    const m = line.match(BODY_HEAD) ?? noDot(line);
    if (m) byNo.set(m[1], [...(byNo.get(m[1]) ?? []), i]);
  }
  const cands = [];
  for (const [k, entry] of toc.entries()) {
    for (const i of byNo.get(entry.no) ?? []) {
      if (quoted(body, i)) continue;
      // Margin notes: the number alone opens the section; contents and page order keep lists out.
      const m = margin ? body[i].match(BODY_HEAD) : opens(body[i], body[i + 1], entry);
      if (m) cands.push({ k, entry, at: i, rest: m[2], len: 1, prev: -1 });
    }
  }
  // Longest chain, rising in both; on a tie the earlier line wins (the real heading comes before later quotes).
  let best = -1;
  for (const [x, c] of cands.entries()) {
    for (let y = 0; y < x; y++) {
      const d = cands[y];
      if (d.k < c.k && d.at < c.at && (d.len + 1 > c.len || (d.len + 1 === c.len && d.at < cands[c.prev].at))) {
        c.len = d.len + 1;
        c.prev = y;
      }
    }
    if (best < 0 || c.len > cands[best].len || (c.len === cands[best].len && c.at < cands[best].at)) best = x;
  }
  const out = [];
  for (let x = best; x >= 0; x = cands[x].prev) out.unshift(cands[x]);
  return out.map(({ entry, at, rest }) => ({ entry, at, rest }));
}

/** Cut the body into sections, finding each contents entry in the text. */
export function splitSections(lines) {
  const strict = splitWith(lines, false);
  // Also read contents entries printed without a dot ('29A Provision regarding consumer loans' in the Income Tax
  // Ordinance, among entries with one), and keep whichever reading
  const loose = splitWith(lines, true);
  // finds more sections; when both find the same, the one that found more of them by their contents entry.
  const best = (loose.sections.length - strict.sections.length || strict.missed - loose.missed) > 0 ? loose.sections : strict.sections;
  // The Sindh and KP codes print each heading as a margin note beside a bare number ('1. (1) This Ordinance may be
  // called …' with 'Short title and' / 'commencement.' beside it). Read that way only when the headings were not found.
  const toc = contents(lines).toc;
  if (toc.length >= 5 && best.length < toc.length / 2) {
    const margin = splitWith(lines, false, true).sections;
    if (margin.length > best.length) return margin;
  }
  return best;
}

/** Letters only, the whole of it: to match a margin note split over lines against its contents title. */
const letters = (t) => t.toLowerCase().replace(/[^a-z]/g, '');

/**
 * Blank the margin note of each section: the run of up to five lines, after its number, whose letters together are
 * its contents title (or the start of it, when the note is shorter).
 */
function dropMarginNotes(body, found) {
  for (const [k, { entry, at }] of found.entries()) {
    const end = Math.min(k + 1 < found.length ? found[k + 1].at : body.length, at + 80);
    const want = letters(entry.title);
    if (want.length < 4) continue;
    run: for (let i = at + 1; i < end; i++) {
      let got = '';
      for (let j = i; j < Math.min(i + 5, end); j++) {
        got += letters(body[j]);
        if (!want.startsWith(got)) break;
        if (got === want || (got.length >= 12 && got.length >= want.length * 0.8)) {
          for (let x = i; x <= j; x++) body[x] = '';
          break run;
        }
      }
    }
  }
}

function splitWith(lines, loose, margin = false) {
  const { toc, start } = contents(lines, loose);
  if (start < 0 || toc.length < 3) return { sections: [], missed: 0 };
  const trimmed = lines.slice(start).map((l) => l.trim());
  const headers = runningHeaders(trimmed);
  const body = trimmed.filter((l) => l && !isNoise(l) && !headers.has(l));
  const found = chain(toc, body, margin);
  if (margin) dropMarginNotes(body, found);
  // A section the contents call by a shorter name ("Offences and penalties" for "Offences, Penalties and
  // Punishment"): looked for only between its found neighbours, on the first word of its title. Failing that, a
  // heading worded differently in the contents ("Power to High Court" / "Power of High Court", "Issues of process" /
  // "Issus of process") or with no title on its line ("195." in the CrPC): taken when it is the only line with that
  // number between the neighbours. Two such lines (a footnote quoting old wording) and it is left out.
  for (const [k, entry] of toc.entries()) {
    if (found.some((x) => x.entry === entry)) continue;
    const prev = found.filter((x) => toc.indexOf(x.entry) < k).at(-1);
    const next = found.find((x) => toc.indexOf(x.entry) > k);
    if (!prev || !next) continue;
    const word = key(entry.title).slice(0, 6);
    const same = [];
    const misprints = [];
    for (let i = prev.at + 1; i < next.at; i++) {
      const m = body[i].match(BODY_HEAD);
      if (m?.[1] === entry.no) same.push([i, m]);
      // The number misprinted: "130. Drawing of lots" for section 131 of the Elections Act, "2IF. Remissions" in the ATA.
      else if (m && key(entry.title).length >= 10 && key(m[2]).startsWith(key(entry.title))) misprints.push([i, m]);
      // No dot, and a title too short to be sure of anywhere else: "(2K) Fund." in the PECA.
      else if (!m && noDot(body[i])?.[1] === entry.no && letters(noDot(body[i])[2]) === letters(entry.title)) same.push([i, noDot(body[i])]);
    }
    if (!same.length) same.push(...misprints);
    const byTitle = word.length >= 5 && same.find(([i, m]) => key(m[2] || body[i + 1] || '').startsWith(word));
    const pick = byTitle || (same.length === 1 ? same[0] : null);
    if (pick) found.push({ entry, at: pick[0], rest: pick[1][2], own: !byTitle && !!pick[1][2] });
  }
  found.sort((a, b) => a.at - b.at);
  const extra = missedSections(body, found, contentsTitles(lines, start));
  found.push(...extra);
  found.sort((a, b) => a.at - b.at);
  // The schedules (the CPC's Orders and Rules, the Limitation Act's table of periods) follow the last section.
  const lastAt = found.at(-1)?.at ?? 0;
  const schedAt = body.findIndex((l, i) => i > lastAt && SCHEDULE.test(l) && !CONTD.test(l));
  // With no schedule, printed forms can follow the last section (the Elections Act ends with "FORM A", a nomination
  // paper): they are not part of that section.
  const formAt = schedAt > 0 ? -1 : body.findIndex((l, i) => i > lastAt && /^FORM[\s-]+[A-Z0-9]{1,3}\.?$/.test(l));
  const sectionsEnd = schedAt > 0 ? schedAt : formAt > 0 ? formAt : body.length;
  const sections = found.map(({ entry, at, rest, own, missed }, k) => {
    const end = k + 1 < found.length ? found[k + 1].at : sectionsEnd;
    if (missed) return { no: entry.no, ...ownHeading(joinLines(dropHeadings([rest, ...body.slice(at + 1, end)])).replace(LEAD, ''), entry.title) };
    const title = entry.title.replace(/[.:\s]+$/, '');
    const t = title.toLowerCase();
    const first = rest.toLowerCase().startsWith(t) ? rest.slice(t.length).replace(/^[\s.:\-—–]+/, '') : rest;
    let text = dropTitle(joinLines(dropHeadings([first, ...body.slice(at + 1, end)])).replace(LEAD, ''), title).replace(LEAD, '');
    // Found under its own wording: drop that heading ("Issus of process.", "Qatl-e-amd. Whoever"), but keep an
    // omitted section's old heading, the only clue to what it was.
    let heading = title;
    if (own && !/omitted|repealed|deleted|void/i.test(title)) {
      const h = text.match(/^\[?[A-Z][^.\n]{2,200}?\.(?:\s*[-–—]\s*|\s+)/);
      if (h) {
        text = text.slice(h[0].length);
        // The contents page itself can be wrong (the Punjab Arms Ordinance lists 11A under 14A's title): when the
        // body's heading shares no word with it, the body's heading is the title.
        const own = h[0].replace(/[[\]]/g, '').replace(/[\s.:\-–—]+$/, '').replace(/\s+/g, ' ').trim();
        const words = (x) => new Set(x.toLowerCase().match(/[a-z]{4,}/g) ?? []);
        const tw = words(title);
        if (![...words(own)].some((w) => tw.has(w))) heading = own;
      }
    }
    // A heading that wrapped onto the next line: "…within the jurisdiction" + "of Revenue Officers.– (1) …".
    const wrap = !first && text.match(WRAPPED);
    if (wrap) return { no: entry.no, title: `${title} ${wrap[1]}`, text: text.slice(wrap[0].length) };
    return { no: entry.no, ...leftoverHeading(heading, text) };
  });
  // A section the contents page itself says is gone ("Omitted by the Finance Act, 2021"), with nothing left of it in the
  // body: listed with no text, so that a reader who looks for the number is told so.
  for (const [k, entry] of toc.entries()) {
    if (!/^\W*(?:omitted|repealed|deleted)\b|\bre-?numbered as\b|\bomitted\W*$/i.test(entry.title) || sections.some((x) => x.no === entry.no)) continue;
    const before = sections.findLastIndex((x) => toc.slice(0, k).some((t) => t.no === x.no));
    if (before >= 0) sections.splice(before + 1, 0, { no: entry.no, title: entry.title.replace(/^[*\]\s]+|\s\d{1,3}$|[.:\s]+$/g, ''), text: '' });
  }
  return { sections: schedAt > 0 ? [...sections, ...splitSchedules(body.slice(schedAt))] : sections, missed: extra.length };
}

/**
 * Sections the contents page leaves out, or prints without a dot, so that nothing looked for them and their text ran on
 * under the section before ("440. Mischief committed after preparation…" inside section 439 of the PPC): a line that
 * opens with a number falling between those of the two sections around it. Taken only when it is the one line with that
 * number there, and not old wording quoted in a note.
 */
function missedSections(body, found, titles) {
  const missed = [];
  for (const [k, prev] of found.entries()) {
    const next = found[k + 1];
    if (!next) break;
    const at = new Map();
    for (let i = prev.at + 1; i < next.at; i++) {
      const m = body[i].match(BODY_HEAD);
      if (!m || !after(m[1], prev.entry.no) || !after(next.entry.no, m[1]) || !/^[[("“]*[A-Z(]/.test(m[2] || body[i + 1]) || quoted(body, i)) continue;
      at.set(m[1], [...(at.get(m[1]) ?? []), { at: i, rest: m[2] }]);
    }
    let last = prev;
    for (const [no, places] of at) {
      if (places.length > 1 || !after(no, last.entry.no)) continue;
      // Two entries run together on the contents page ("Interest when time fixed 353 Rate of interest").
      const joined = last.entry.title.match(new RegExp(`^(.*?)\\s*${no}(?:\\s+([A-Z].*))?$`));
      if (joined) last.entry.title = joined[1];
      last = { entry: { no, title: joined?.[2] ?? titles.get(no) ?? '' }, missed: true, ...places[0] };
      missed.push(last);
    }
  }
  return missed;
}

/**
 * The heading printed at the start of a section's text ("Removal of doubts.– Notwithstanding …"), or the one the
 * contents page gives. With neither, its opening words stand in for a title, since the law itself gives it none.
 */
function ownHeading(text, title) {
  const m = text.match(/^[[\s]*([A-Z][^.\n]{2,200}?)\]?\.(?:\]?\s*[-–—]+\]?\s*|\]?\s+|$)/);
  const lead = m?.[1].replace(/[[\]]/g, '').replace(/\s+/g, ' ').trim() ?? '';
  const verb = /\b(?:shall|may|is|are|was|were|has|have|had|means|includes|will|can|must)\b/i;
  const ended = m && (/[-–—]/.test(m[0].slice(m[1].length)) || !verb.test(lead));
  const same = title.length >= 8 && letters(lead).startsWith(letters(title).slice(0, 12));
  if (lead && (same || (ended && lead.length <= 120))) return { title: same && letters(lead) === letters(title) ? title : lead, text: text.slice(m[0].length) };
  return { title: title || `${text.replace(/^\(1\)\s*|[[\]]/g, '').split(/\s+/).slice(0, 9).join(' ').replace(/[,;:.]$/, '')}…`, text };
}

/**
 * The text still opening with its heading, ended by ".—" as statutes end headings: the full heading when the contents
 * gave a shortened one ("Term of office of … Head of a Federal Law" + "Enforcement Agency.—(1) The term …"), or its
 * last words when it wrapped ("Enforcement Agency.—(1) The Provincial Government shall …"). Dropped from the text,
 * and the fuller wording kept as the title. A sentence (it has a verb) or an Explanation is never taken for one.
 */
export function leftoverHeading(title, text) {
  // Footnote marks left on a line of their own before the text ("5,24" in the Customs Act, s.5).
  text = text.replace(/^\d{1,3}(?:\s*,\s*\d{1,3})+\s*\n/, '');
  const m = text.match(/^\[?([A-Z][^\n.]{1,250}?)\]?\.\s*[—–-]+\s*(?=[\[(A-Z"“])/);
  if (!m || /omitted|repealed|deleted|void/i.test(title)) return { title, text };
  const lead = m[1].replace(/[[\]]/g, "").replace(/\s+/g, " ").trim();
  if (/^(?:Explanation|Illustration|Provided|Exception|Note)\b/i.test(lead)) return { title, text };
  const rest = text.slice(m[0].length);
  const tk = key(title).slice(0, 10);
  if (tk.length >= 6 && key(lead).startsWith(tk)) return { title: lead.length > title.length ? lead : title, text: rest };
  const verb = /\b(?:shall|may|is|are|was|were|be|been|has|have|had|means|includes|will|can|must)\b/i;
  if (lead.length <= 80 && !verb.test(lead) && lead.split(" ").length <= 10) return { title: `${title.replace(/[.\s]+$/, "")} ${lead}`, text: rest };
  return { title, text };
}

/** "[Proscription of person].– [(1) The …" → "[(1) The …": a heading in amendment brackets, when it is the whole title. */
function dropTitle(rest, title) {
  const want = title.toLowerCase().replace(/[^a-z]/g, '');
  if (want.length < 4) return rest;
  let k = 0;
  let i = 0;
  for (; i < rest.length && k < want.length; i++) {
    const c = rest[i].toLowerCase();
    if (/[a-z]/.test(c)) {
      if (c !== want[k]) return rest;
      k++;
    } else if (!/[\s[\]*,()\-.]/.test(c)) return rest;
  }
  // Only a heading: the title must end in a bracket or a stop, so "Bail may be taken" keeps its first word.
  if (k < want.length || !/^\s*[\].:—–-]/.test(rest.slice(i)) && !/\]\s*$/.test(rest.slice(0, i))) return rest;
  return rest.slice(i).replace(/^[\]\s.:\-—–]+/, '');
}

const WRAPPED = /^([a-z][^.\n(]{0,80}?)\.\s?[–—-]+\s*/;
/** A footnote mark ("__ 2 ") or a dash left at the start of a section's text by the PDF layout. */
/** "CHAPTER IV", "PART II", "Chapter XII", "Part III.—Six months": a heading line. Not a sentence of the text that
 *  happens to start "Chapter shall apply to all arbitrations" (the Arbitration Act, s.26) or "Part of the land". */
const HEADING_LINE = /^(?:(?:CHAPTER|PART|SCHEDULE)\b|(?:Chapter|Part|Schedule)\s+(?:[IVXLCDM]+|\d+[A-Z]?)(?=[\s.:—–-]|$))/;
const LEAD = /^(?:_{2,}\s*\d{0,3}\s*|[⸺—–-]+\s*)+/;
const ORDINALS = ['FIRST', 'SECOND', 'THIRD', 'FOURTH', 'FIFTH', 'SIXTH', 'SEVENTH', 'EIGHTH', 'NINTH', 'TENTH', 'ELEVENTH', 'TWELFTH', 'THIRTEENTH', 'FOURTEENTH', 'FIFTEENTH'];
const ORDINAL = Object.fromEntries(ORDINALS.map((word, i) => [word, i + 1]));
const ROMAN = Object.fromEntries(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'].map((n, i) => [n, i + 1]));
// "THE SECOND SCHEDULE", "SCHEDULE II", and with an amendment bracket or quote mark: "[SCHEDULE 1" (the Stamp Act's
// duties), "[THE SEVENTH SCHEDULE]" (the Income Tax Ordinance).
const SCHEDULE = new RegExp(String.raw`^[\["“]{0,2}(?:THE\s+)?(?:(${ORDINALS.join('|')})\s+)?SCHEDULE(?:\s*[–\-—]?\s*([IVX]+|\d{1,2}))?\b\.?[\]"”]{0,2}$`, 'i');
const CONTD = /contd/i;
const ORDER = /^ORDER\s+([IVXL]+[A-Z]?)\.?$/;
/** The CPC's forms: "APPENDIX A" then "PLEADINGS". */
const APPENDIX = /^APPENDIX\s+([A-H])$/;
const dropHeadings = (lines) =>
  lines.filter((l) => l && !HEADING_LINE.test(l) && !(l.length > 6 && l === l.toUpperCase() && /[A-Z]{4}/.test(l)));
const titleCase = (s) => s.toLowerCase().replace(/(^|[\s(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/[.\s]+$/, '');

/** Each schedule as its own entry ("Sch. 1"), and a schedule made of Orders (the CPC) as one entry per Order. */
export function splitSchedules(lines) {
  const parts = [];
  let cur = null;
  let last = 0;
  for (const [i, line] of lines.entries()) {
    // A heading is in capitals; "Fifth Schedule" in a table cell (the Companies Act's classification) is text. An
    // inserted one may not be: "[The Fifteenth Schedule" above "[See section 114C]" (the Income Tax Ordinance).
    const capitals = line === line.toUpperCase() || (/^\[The /.test(line) && /^[[(]See section/i.test(lines[i + 1] ?? ''));
    const s = !CONTD.test(line) && capitals && line.match(SCHEDULE);
    const o = line.match(ORDER);
    const a = line.match(APPENDIX);
    const named = s && (ORDINAL[(s[1] ?? '').toUpperCase()] ?? ROMAN[(s[2] ?? '').toUpperCase()] ?? (Number(s[2]) || 0));
    const n = s && (named || last + 1);
    // Schedules only count upwards, and a bare "SCHEDULE" after a numbered one (the property schedule printed in
    // the CPC's mortgage forms) is text of the current part.
    if (s && cur && (n <= last || (!named && last > 0))) cur.lines.push(line);
    else if (a && cur) {
      cur = { no: `App. ${a[1]}`, title: `Appendix ${a[1]}: ${titleCase(lines[i + 1] ?? '')}`.replace(/:\s*$/, ''), lines: [], skip: 1 };
      parts.push(cur);
    } else if (s) {
      last = n;
      cur ={ no: `Sch. ${n}`, title: lines[i + 1] && !ORDER.test(lines[i + 1]) && !SCHEDULE.test(lines[i + 1]) ? `Schedule ${n}: ${titleCase(lines[i + 1])}` : `Schedule ${n}`, lines: [] };
      parts.push(cur);
    } else if (o) {
      cur = { no: `O. ${o[1]}`, title: titleCase(lines[i + 1] ?? `Order ${o[1]}`), lines: [], skip: 1 };
      parts.push(cur);
    } else if (cur) {
      if (cur.skip) cur.skip--;
      else cur.lines.push(line);
    }
  }
  // A schedule heading with nothing under it but Orders is only a divider; "[***]" stands for one that was omitted.
  return parts
    .map((p) => ({ no: p.no, title: p.title, text: joinLines(p.lines.filter((l) => !(CONTD.test(l) && SCHEDULE.test(l.replace(/[.\s—–-]*contd\.?/i, ''))))) }))
    .map((p) => (p.text.length <= 40 && /^\[?\*{3}/.test(p.text) ? { ...p, title: p.title.replace(/: .*/, ': [omitted]'), text: '[Omitted]' } : p))
    .filter((p) => (p.text.length > 40 || p.text === '[Omitted]') && !/^dated\b/.test(p.text)); // "dated …": the end of the footnote that says it was omitted
}

/** Re-flow PDF lines into paragraphs: a new paragraph at "(1)", "(a)", "1. " (a rule), "Explanation", "Illustration", "Provided". */
/**
 * A heading number the PDF prints with a lower-case "l" for a "1" ("[4l7. Appeal in case of acquittal" in the CrPC,
 * "l31G." in the Negotiable Instruments Act). Only a number at the start of a line that also has a real digit and is
 * followed by a heading dot; capital I and O stay as they are, since "175I" and "337O" are real section numbers.
 */
export function fixDigits(lines) {
  return lines.map((l) => l.replace(/^(\s*\W{0,2})([\dl]*\d[\dl]*)(?=[A-Z]{0,4}\.\s)/, (_, pre, no) => pre + no.replace(/l/g, "1")));
}

/**
 * Heading numbers the official PDFs print in odd ways, put in the usual "[245A. Title" form: a hyphen or space before
 * the letter ("[245-A.", "462 I.", "11-I."), a space before the dot ("[3DD ."), a comma for the dot ("[185, Appellate",
 * "[26A, Punishment"), and "{", "*" or "[ " in front ("{187.", "*59.", "[ 478."). Also a second bracket or a quote mark
 * ("[(14A. Provision", '["21-A. All appeals', '["22". Final order'), and no dot at all before the text of an inserted
 * section ("[5 (1) When the", "[5-A Notwithstanding", "[4AB] Subject to", "[232" above its heading). Line starts only, and
 * a section is still taken only where its number and title fit the contents, so a line of text that happens to look like
 * this is not read as a heading. "[(3A). If the" is a sub-section, and stays as it is.
 */
export function fixHeadings(lines) {
  return fixDigits(lines).map((l, i, all) =>
    l
      .replace(/^(\s*)[{*]\s*(?=\d)/, "$1[")
      .replace(/^(\s*)\[\s+(?=\d)/, "$1[")
      .replace(/^(\s*\[?\d{1,3})[-\s]([A-Z]{1,4})\s?\.(?=\s|$)/, "$1$2.")
      .replace(/^(\s*\[?\d{1,3}[A-Z]{0,4})\s+\.(?=\s|$)/, "$1.")
      .replace(/^(\s*\[?\d{1,3}[A-Z]{0,4}),\s+(?=[A-Z])/, "$1. ")
      .replace(/^(\s*\[)\((\d{1,3}[A-Z]{0,3})\.\s*(?=[A-Z])/, "$1$2. ")
      .replace(/^(\s*\[)\((\d{1,3}[A-Z]{0,3})\)\.\s*(?=[A-Z][^.]*\.[-–—])/, "$1$2. ")
      .replace(/^(\s*\[)["“](\d{1,3})[-.]?([A-Z]{0,3})["”]?\.?\s*(?=\(1\)|[A-Z])/, "$1$2$3. ")
      .replace(/^(\s*\[\d{1,3})[-.]?([A-Z]{0,3})\s?(?=\(1\)\s?[A-Z])/, "$1$2. ")
      .replace(/^(\s*\[\d{1,3})-([A-Z]{1,2})\s(?=[A-Z])/, "$1$2. ")
      .replace(/^(\s*\[\d{1,3}[A-Z]{2,3})\]\s(?=[A-Z])/, "$1. ")
      .replace(/^(\s*\[?\d{1,3}[A-Z]{1,2})\s(?=Omitted\.\]?$)/, "$1. ")
      // The heading follows, after a footnote mark on its own line perhaps.
      .replace(/^(\s*\[\d{1,3}[A-Z]{0,4})$/, /^(?:\d{1,3} )?\[[A-Z][a-z]/.test(`${all[i + 1]} ${all[i + 2]}`) ? "$1." : "$1"),
  );
}

export function joinLines(lines) {
  const paras = [];
  for (const line of lines) {
    const fresh = /^(?:\(\w{1,5}\)|Explanation|Illustrations?|Provided|Exception|\d{1,3}[A-Z]?\.\s)/.test(line);
    if (!paras.length || fresh) paras.push(line);
    else paras[paras.length - 1] += (paras[paras.length - 1].endsWith('-') ? '' : ' ') + line;
  }
  return paras.map((p) => p.replace(/\s+/g, ' ').trim()).join('\n');
}

async function download(url, file) {
  if (fs.existsSync(file) && fs.statSync(file).size > 10_000) return;
  const r = await fetch(url, { headers: { 'user-agent': 'WakeelPro statutes (wakeelpropk.com)' }, signal: AbortSignal.timeout(180_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}

async function main() {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { pdfText } = await import('./import-shc-judgments.mjs');
  const cache = path.join('.cache', 'statutes-full');
  const out = path.join('public', 'statutes', 'full');
  fs.mkdirSync(cache, { recursive: true });
  fs.mkdirSync(out, { recursive: true });
  for (const s of KEY_STATUTES) {
    const pdf = path.join(cache, `${s.id}.pdf`);
    await download(s.pdf, pdf);
    const text = fixHeadings(dropFootnotes(s.id, await pdfText(pdf, getDocument, { sized: true })));
    const sections = splitSections(text);
    const toc = [contents(text), contents(text, true)].sort((a, b) => b.toc.length - a.toc.length)[0].toc;
    // A short law (the Prevention of Corruption Act has 9 sections) passes when most of its contents were found.
    if (sections.length < Math.min(10, Math.ceil(toc.length * 0.85))) throw new Error(`${s.id}: only ${sections.length} of ${toc.length} sections found`);
    fs.writeFileSync(path.join(out, `${s.id}.json`), JSON.stringify({ id: s.id, title: s.title, source: s.pdf, fetchedAt: fs.statSync(pdf).mtime.toISOString().slice(0, 10), sections }));
    const empty = sections.filter((x) => !x.text).length;
    console.log(`${s.id}: ${sections.length} of ${toc.length} sections (${empty} with no text)`);
  }
}

if (process.argv[1]?.endsWith('build-key-statutes.mjs')) {
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
