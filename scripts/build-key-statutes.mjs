/**
 * Full official text, every section, of the key statutes the app links to (src/data/library.ts).
 * Source: the official Pakistan Code and Punjab Code PDFs, government publications of the law itself.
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
];

const HEAD = /^(\d{1,3}[A-Z]{0,3})\.\s+(.*)$/;
/** In the body an inserted provision starts with the amendment bracket: "[10A. Right to fair trial." */
const BODY_HEAD = /^\[?(\d{1,3}[A-Z]{0,3})\.\s*(.*)$/;
/** Page furniture and amendment footnotes, not law. */
const NOISE = [
  /^Page \d+ of \d+$/i,
  /^_{2,}$/,
  /^\d{1,3}$/,
  /^\[[:;.,]?\]$/,
  /^(?:\d{1,3}\s*)?(?:Ins|Subs|Added|Omitted|Rep|Renumbered|The words?|Original|Now see|For the|Sub-?section|Clause|Proviso)\b.{0,160}\b(?:by|vide|ibid)\b.*\b(?:Act|Ord(?:inance)?|P\.?O\.?|Order|A\.?O\.?|Regulation|Law)\b.*$/i,
];
const isNoise = (line) => NOISE.some((re) => re.test(line.trim()));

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
export function contents(lines) {
  const toc = [];
  let start = -1;
  for (const [i, raw] of lines.entries()) {
    const m = raw.trim().match(HEAD);
    if (!m) continue;
    if (m[1] === toc[0]?.no && toc.length > 3) {
      start = i;
      break;
    }
    if (toc.length && !after(m[1], toc.at(-1).no)) continue;
    toc.push({ no: m[1], title: m[2].replace(/\s+/g, ' ').trim() });
  }
  return { toc, start };
}

const key = (t) => t.toLowerCase().replace(/\[[^\]]*\]?/g, '').replace(/[^a-z]/g, '').slice(0, 14);

/** Does this body line open the contents entry? Same number, and the title starts the same way (or it is a
 *  bracketed repealed heading). That keeps numbered lists inside a section from being taken for sections. */
function opens(line, next, entry) {
  const m = line.match(BODY_HEAD);
  if (!m || m[1] !== entry.no) return null;
  const rest = m[2] || next || '';
  const want = key(entry.title);
  const got = key(rest);
  const repealed = /^\[/.test(m[2]) || /repealed|omitted/i.test(entry.title);
  if (repealed && /^\[|repealed|omitted/i.test(rest)) return [m[0], m[1], m[2]];
  const n = Math.min(want.length, 10);
  if (n >= 3 && got.length >= Math.min(n, 5) && (got.startsWith(want.slice(0, n)) || want.startsWith(got.slice(0, n)))) return [m[0], m[1], m[2]];
  return null;
}

/** Cut the body into sections, finding each contents entry in turn further down the text. */
export function splitSections(lines) {
  const { toc, start } = contents(lines);
  if (start < 0 || toc.length < 3) return [];
  const body = lines.slice(start).map((l) => l.trim()).filter((l) => l && !isNoise(l));
  const found = [];
  let pos = 0;
  for (const entry of toc) {
    for (let i = pos; i < Math.min(body.length, pos + 4000); i++) {
      const m = opens(body[i], body[i + 1], entry);
      if (!m) continue;
      found.push({ entry, at: i, rest: m[2] });
      pos = i + 1;
      break;
    }
  }
  // The schedules (the CPC's Orders and Rules, the Limitation Act's table of periods) follow the last section.
  const lastAt = found.at(-1)?.at ?? 0;
  const schedAt = body.findIndex((l, i) => i > lastAt && SCHEDULE.test(l) && !CONTD.test(l));
  const sectionsEnd = schedAt > 0 ? schedAt : body.length;
  const sections = found.map(({ entry, at, rest }, k) => {
    const end = k + 1 < found.length ? found[k + 1].at : sectionsEnd;
    const title = entry.title.replace(/[.:\s]+$/, '');
    const t = title.toLowerCase();
    const first = rest.toLowerCase().startsWith(t) ? rest.slice(t.length).replace(/^[\s.:\-—–]+/, '') : rest;
    const text = joinLines(dropHeadings([first, ...body.slice(at + 1, end)])).replace(LEAD, '');
    // A heading that wrapped onto the next line: "…within the jurisdiction" + "of Revenue Officers.– (1) …".
    const wrap = !first && text.match(WRAPPED);
    return wrap ? { no: entry.no, title: `${title} ${wrap[1]}`, text: text.slice(wrap[0].length) } : { no: entry.no, title, text };
  });
  return schedAt > 0 ? [...sections, ...splitSchedules(body.slice(schedAt))] : sections;
}

const WRAPPED = /^([a-z][^.\n(]{0,80}?)\.\s?[–—-]+\s*/;
/** A footnote mark ("__ 2 ") or a dash left at the start of a section's text by the PDF layout. */
const LEAD = /^(?:_{2,}\s*\d{0,3}\s*|[⸺—–-]+\s*)+/;
const ORDINAL = { FIRST: 1, SECOND: 2, THIRD: 3, FOURTH: 4, FIFTH: 5, SIXTH: 6, SEVENTH: 7, EIGHTH: 8, NINTH: 9 };
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9 };
// "THE SECOND SCHEDULE", "SCHEDULE II", and with an amendment bracket "[SCHEDULE 1" (the Stamp Act's duties).
const SCHEDULE = /^\[?(?:THE\s+)?(?:(FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH|NINTH)\s+)?SCHEDULE(?:\s*[–\-—]?\s*([IVX]+|\d{1,2}))?\b\.?$/i;
const CONTD = /contd/i;
const ORDER = /^ORDER\s+([IVXL]+[A-Z]?)\.?$/;
/** The CPC's forms: "APPENDIX A" then "PLEADINGS". */
const APPENDIX = /^APPENDIX\s+([A-H])$/;
const dropHeadings = (lines) =>
  lines.filter((l) => l && !/^(?:CHAPTER|PART|SCHEDULE)\b/i.test(l) && !(l.length > 6 && l === l.toUpperCase() && /[A-Z]{4}/.test(l)));
const titleCase = (s) => s.toLowerCase().replace(/(^|[\s(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/[.\s]+$/, '');

/** Each schedule as its own entry ("Sch. 1"), and a schedule made of Orders (the CPC) as one entry per Order. */
export function splitSchedules(lines) {
  const parts = [];
  let cur = null;
  let last = 0;
  for (const [i, line] of lines.entries()) {
    // A heading is in capitals; "Fifth Schedule" in a table cell (the Companies Act's classification) is text.
    const s = !CONTD.test(line) && line === line.toUpperCase() && line.match(SCHEDULE);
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
  // A schedule heading with nothing under it but Orders is only a divider.
  return parts
    .map((p) => ({ no: p.no, title: p.title, text: joinLines(p.lines.filter((l) => !(CONTD.test(l) && SCHEDULE.test(l.replace(/[.\s—–-]*contd\.?/i, ''))))) }))
    .filter((p) => p.text.length > 40);
}

/** Re-flow PDF lines into paragraphs: a new paragraph at "(1)", "(a)", "1. " (a rule), "Explanation", "Illustration", "Provided". */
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
    const sections = splitSections(await pdfText(pdf, getDocument));
    const { toc } = contents(await pdfText(pdf, getDocument));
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
