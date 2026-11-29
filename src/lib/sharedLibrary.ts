/**
 * The shared Law Books library: a curated catalogue that we (the operators) fill, open to every user.
 *
 * It holds ONLY material that is lawful to share: bare Acts and other government publications, Gazette
 * items, Law and Justice Commission of Pakistan reports, books that are in the public domain, and openly
 * licensed works. Never copyrighted textbooks, commentaries or law reports (PLD, SCMR, YLR, CLC, MLD …).
 *
 * Every entry names where it officially lives (`sourceUrl`) and why we may list it (`licence`, `basis`).
 * We LINK to the official copy. A copy hosted on our own site (`pdf.hosted`) is allowed only when the
 * licence clearly permits redistribution (public domain or an open licence), and its file must sit under
 * public/library/. Each URL here was checked by hand to resolve when it was added (`checked`).
 *
 * To add an entry: verify the official page and PDF open, pick the right licence, and add a line of `basis`
 * a reader can check. Copyright complaints go to SUPPORT_EMAIL (see the Terms) and the entry comes out.
 */

import { searchItems } from './search';

export type SharedCategory = 'acts' | 'gazette' | 'commission' | 'publicDomain' | 'open';

/** Order of the category filter chips. */
export const SHARED_CATEGORIES: SharedCategory[] = ['acts', 'gazette', 'commission', 'publicDomain', 'open'];

export type SharedLicence =
  | { kind: 'government' }
  | { kind: 'publicDomain' }
  /** An open licence that allows redistribution, e.g. "CC BY 4.0". */
  | { kind: 'open'; name: string; url: string };

export interface SharedEntry {
  id: string;
  title: string;
  /** Author, or the government body that issued it. */
  issuer: string;
  /** Year of the Act, report or edition. Left out when the official page does not state it. */
  year?: number;
  category: SharedCategory;
  licence: SharedLicence;
  /** One line a reader can check: why this may be shared. */
  basis: string;
  /** The official page the entry comes from. */
  sourceUrl: string;
  /** The PDF: a link to the official copy, or (only for public-domain / open works) one hosted by us. */
  pdf?: { href: string; hosted: boolean };
  /** Old editions: the law has changed since. Shown as a warning on the card. */
  historical?: boolean;
  /** When the URLs were last checked by hand (YYYY-MM-DD). */
  checked: string;
}

const PK_CODE = 'https://pakistancode.gov.pk/english/';
const PK_PDF = 'https://pakistancode.gov.pk/pdffiles/administrator';
const MOLJ = 'Ministry of Law and Justice, Government of Pakistan';
const PK_BASIS = 'Official text published by the Government of Pakistan on the Pakistan Code website.';

function act(id: string, title: string, year: number, page: string, pdf: string): SharedEntry {
  return {
    id,
    title,
    issuer: MOLJ,
    year,
    category: 'acts',
    licence: { kind: 'government' },
    basis: PK_BASIS,
    sourceUrl: `${PK_CODE}UY2FqaJw1-apaUY2Fqa-${page}-sg-jjjjjjjjjjjjj`,
    pdf: { href: `${PK_PDF}${pdf}.pdf`, hosted: false },
    checked: '2026-11-29',
  };
}

const NA_ACTS = 'https://www.na.gov.pk/en/acts-tenure.php';
const NA_PDF = 'https://www.na.gov.pk/uploads/documents/';

function gazette(id: string, title: string, year: number, issuer: string, pdf: string, published: string): SharedEntry {
  return {
    id,
    title,
    issuer,
    year,
    category: 'gazette',
    licence: { kind: 'government' },
    basis: `As published in the Gazette of Pakistan, Extraordinary, ${published}; copy from the National Assembly website.`,
    sourceUrl: NA_ACTS,
    pdf: { href: `${NA_PDF}${pdf}.pdf`, hosted: false },
    checked: '2026-11-29',
  };
}

const LJCP = 'https://ljcp.gov.pk/Publications';
const LJCP_PDF = 'https://ljcp.gov.pk/SiteImage/Publication/';
const LJCP_NAME = 'Law and Justice Commission of Pakistan';

function report(id: string, no: number, title: string, pdf: string, year?: number): SharedEntry {
  return {
    id,
    title: `Law Reform Report No. ${no}: ${title}`,
    issuer: LJCP_NAME,
    year,
    category: 'commission',
    licence: { kind: 'government' },
    basis: 'Report published by the Law and Justice Commission of Pakistan on its website.',
    sourceUrl: LJCP,
    pdf: { href: `${LJCP_PDF}${pdf}`, hosted: false },
    checked: '2026-11-29',
  };
}

function oldBook(id: string, title: string, issuer: string, year: number, archiveId: string, basis: string): SharedEntry {
  return {
    id,
    title,
    issuer,
    year,
    category: 'publicDomain',
    licence: { kind: 'publicDomain' },
    basis,
    sourceUrl: `https://archive.org/details/${archiveId}`,
    pdf: { href: `https://archive.org/download/${archiveId}/${archiveId}.pdf`, hosted: false },
    historical: true,
    checked: '2026-11-29',
  };
}

export const SHARED_LIBRARY: SharedEntry[] = [
  act('constitution-1973', 'Constitution of the Islamic Republic of Pakistan', 1973, 'apaUY2Fvbpw%3D', '9d8e2ecc414c6d3371ac41114b61a2c4'),
  act('ppc-1860', 'Pakistan Penal Code (Act XLV of 1860)', 1860, 'apaUY2Npa5lo', 'd5622ea3f15bfa00b17d2cf7770a8434'),
  act('crpc-1898', 'Code of Criminal Procedure (Act V of 1898)', 1898, 'apaUY2Npa5lp', '7db1e56f0f1d39a6e67573ec6b0944e2'),
  act('cpc-1908', 'Code of Civil Procedure (Act V of 1908)', 1908, 'apeb', '6598dabbad120033d4d42d717dcf9755'),
  act('qso-1984', 'Qanun-e-Shahadat Order, 1984', 1984, 'apaUY2Npa5plaw%3D%3D', '01031a2c8cddc523d08a0df0ec37d7d0'),
  act('limitation-1908', 'Limitation Act, 1908', 1908, 'apab', '3294e35255f255ea96b3356091fb4844'),
  act('contract-1872', 'Contract Act, 1872', 1872, 'a50%3D', '8332a6df32386960ac7d81a5cf7aade2'),
  act('specific-relief-1877', 'Specific Relief Act, 1877', 1877, 'bJ4%3D', 'f257754bbb3c6863d879492bc8cd8f6e'),
  act('tpa-1882', 'Transfer of Property Act, 1882', 1882, 'bpk%3D', '77923ce792b475e339e1f46ba0442da3'),
  act('succession-1925', 'Succession Act, 1925', 1925, 'ap6Z', '4a6efe2b68e892d437aea98367cf6687'),
  act('guardians-1890', 'Guardians and Wards Act, 1890', 1890, 'cJc%3D', 'd265c726d2d564a9377ed7a8e04708ae'),
  act('mflo-1961', 'Muslim Family Laws Ordinance, 1961', 1961, 'apaUY2Npa5po', 'eecaf3b490e2d43d2e3b50c0c068b5d7'),
  act('stamp-1899', 'Stamp Act, 1899', 1899, 'cpg%3D', '999043d9ce6f33fcbb5ecd8a58f5c79d'),

  gazette('gz-crpc-amend-2026', 'Code of Criminal Procedure (Amendment) Act, 2026 (Act No. XXXVI of 2026)', 2026, 'National Assembly Secretariat', '6a27b92def6c0_429', '3 June 2026'),
  gazette('gz-firf-amend-2026', 'Financial Institutions (Recovery of Finances) (Amendment) Act, 2026 (Act No. XLVI of 2026)', 2026, 'Senate Secretariat', '6a87f616e19a1_320', '17 August 2026'),
  gazette('gz-finance-2026', 'Finance Act, 2026 (Act No. XLIII of 2026)', 2026, 'National Assembly Secretariat', '6a422720f05a0_626', '26 June 2026'),

  report('ljcp-144', 144, 'Proposed Family Courts Bill, 2026 (reform of the Family Courts Act, 1964)', 'FamilyCourtsBill%202026.pdf', 2026),
  report('ljcp-142', 142, 'Establishment of the International Commercial Court of Pakistan', '3aug2026.pdf', 2026),
  report('ljcp-141', 141, 'Amendment in Order XXXIII, Rule 1 of the Code of Civil Procedure, 1908 (suits by paupers)', 'LRR141.pdf', 2026),
  report('ljcp-138', 138, 'Amendments to the Muslim Family Laws Ordinance, 1961 (Nikahnama), the Family Courts Act, 1964 and the Dowry and Bridal Gifts (Restriction) Act, 1976', '138.pdf'),
  report('ljcp-130', 130, 'Amendment in the Illegal Dispossession Act, 2005', '130.pdf'),
  report('ljcp-129', 129, 'Amendment to section 489-F of the Pakistan Penal Code, 1860', '129.pdf'),

  oldBook('mulla-mahomedan-1905', 'Principles of Mahomedan Law (1st edition)', 'Dinshah Fardunji Mulla', 1905, 'principlesofmaho00mulluoft', 'Published 1905; the author died in 1934, so the copyright has long expired.'),
  oldBook('ameer-ali-handbook-1903', "Student's Hand-book of Mahommedan Law", 'Syed Ameer Ali', 1903, 'studentshandbook00alia', 'Published 1903; the author died in 1928, so the copyright has long expired.'),
  oldBook('stokes-codes-1', 'The Anglo-Indian Codes, Vol. 1: Substantive Law', 'Whitley Stokes (ed.)', 1887, 'angloindiancodes01stokuoft', 'Published 1887; the editor died in 1909, so the copyright has long expired.'),
  oldBook('stokes-codes-2', 'The Anglo-Indian Codes, Vol. 2: Adjective Law', 'Whitley Stokes (ed.)', 1888, 'angloindiancodes02stokuoft', 'Published 1888; the editor died in 1909, so the copyright has long expired.'),
  oldBook('stephen-evidence-1887', 'A Digest of the Law of Evidence', 'James Fitzjames Stephen', 1887, 'digestoflawofevi00stepuoft', 'Published 1887; the author died in 1894, so the copyright has long expired.'),
];

/** Entries matching the search words (all of them) and the category ('' = all), in catalogue order. */
export function filterShared(entries: SharedEntry[], q: string, category: SharedCategory | ''): SharedEntry[] {
  return searchItems(
    entries.filter((e) => !category || e.category === category),
    q,
    (e) => [e.title, e.issuer, e.year ? String(e.year) : '', e.basis],
  );
}

/** Categories that have at least one entry, in chip order. */
export function usedCategories(entries: SharedEntry[]): SharedCategory[] {
  return SHARED_CATEGORIES.filter((c) => entries.some((e) => e.category === c));
}
