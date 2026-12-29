/**
 * Judges' names in the Case Law lists: one spelling per judge, and the Bench read from the text when the import found none.
 *
 * Names come from bench lines that a scan or a PDF often garbles ("Hon'blc Mr. Justice Wigar Ahmad", "Justice Dr. Khurshid lqbal").
 * A court's roster is built from its own judgments: a name found often is a judge; a rarer name that differs from one
 * only by the letters a scan confuses (q/g/o, l/i/1, rn/m…) is that judge, misread. Two names that differ in any other way
 * ("Wiqar Ahmad", "Waqar Ahmad Seth") stay two judges. A name read from the text is used only when it is on the roster
 * and the judgment falls within the years that judge is seen sitting on that court.
 */

/** Letters a scan or a PDF font mixes up, as groups; a swap inside a group is cheap. */
const SIMILAR = ['aoqg', 'il1jt|!', 'ec', 'rna', 'mn', 'uv', 'hk', 'sz5', '0o', '8b', 'yv'];
const CLOSE = new Map();
for (const group of SIMILAR) for (const a of group) for (const b of group) if (a !== b) CLOSE.set(a + b, true);
/** Two letters read as one, or the other way: "rn" for "m", "ii" or "fi" for "h"/"u", "li" for "h". */
const PAIRS = { rn: 'm', ii: 'uh', fi: 'h', li: 'h', ll: 'h', cl: 'd', vv: 'w' };

const key = (name) => name.toLowerCase().replace(/^justice\s+/, '').replace(/[^a-z0-9|!]/g, '');

/** A cost of turning what was read into a known name: cheap for the usual misreadings, dear for anything else. */
export function misreadCost(read, known) {
  const a = key(read);
  const b = key(known);
  const d = Array.from({ length: a.length + 1 }, () => new Float64Array(b.length + 1));
  for (let i = 0; i <= a.length; i++) d[i][0] = i * 0.6;
  for (let j = 0; j <= b.length; j++) d[0][j] = j * 0.6;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const x = a[i - 1];
      const y = b[j - 1];
      let best = d[i - 1][j - 1] + (x === y ? 0 : CLOSE.has(x + y) ? 0.2 : 1);
      best = Math.min(best, d[i - 1][j] + 0.6, d[i][j - 1] + 0.6);
      if (i >= 2 && PAIRS[a.slice(i - 2, i)]?.includes(y)) best = Math.min(best, d[i - 2][j - 1] + 0.3);
      d[i][j] = best;
    }
  }
  return d[a.length][b.length];
}

/** Within reach of a misreading: about one dropped letter in twelve, or a few confused ones. */
const near = (cost, known) => cost <= 0.08 * key(known).length;

/** "Justice Ijaz Anwar and", "Justice X, CJ", "Justice Farah Jamshed)": the name alone. */
export function cleanName(name) {
  const bare = name
    .trim()
    .replace(/^Justice\s+/i, '')
    .replace(/^(?:(?:Senior\s+Pu[i]?s[i]?ne|Acting\s+Chief|Chief|Judge|Mr|Mrs|Ms|Mb)(?:[.\s]+|$))+/i, '')
    // A name has no comma: "Mushir Alam, Chairman", "Mian Saqib Nisar, HACJ".
    .split(/\s+(?:and|&)\s+|\s*&\s*|\s+Hon\b|,/i)[0]
    .replace(/[\s,.'’)(]*\b(?:and|&|H?CJ|ACJ|J)\b[\s.,)']*$/i, '')
    .replace(/[\s,.;:'’)(*-]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!bare) return '';
  // "Muhammad Hasan (Akber)", "Ali Haider 'Ada'": put back the bracket or quote the trimming took.
  const whole = bare.split('(').length > bare.split(')').length ? `${bare})` : (bare.match(/'/g) || []).length % 2 ? `${bare}'` : bare;
  const shaped = whole === whole.toUpperCase() || whole === whole.toLowerCase()
    ? whole.toLowerCase().replace(/(^|[\s.(-])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase())
    : whole;
  return `Justice ${shaped}`;
}

/** Words that end up after "Justice" but are no one's name: "Criminal Justice System Ordinance", "Justice of Peace", "… and 7 others". */
const NOT_NAME = /\b(?:System|Ordinance|Act|Peace|Court|Commission|Department|Others?|Etc|With|For|Perusal|Sessions|Judge|Registrar|Office|Bench|Division|Government|Pakistan|Province|Hon|Announced|Dated?|Note|Reporting|Approved|State|Juvenile|Affairs|Officio|Scheme|Alumini?um|The|Of|To|As|By|So|While|When|Would|Was)\b/i;

/** A name that reads like a person's: capitalised words, initials ("Ayesha A. Malik"), particles ("Ibn-i-Aziz", "Noor-ul-Haq"). */
const WORD = /^(?:(?:Dr|Mr|Mrs|Ms|Ch|Sh)\.|[A-Z]\.|[A-Z][a-z]+(?:-(?:[A-Z][a-z]+|[a-z]{1,3}))*|\([A-Z][a-z]+\)|'[A-Z][a-z]+'|ul|ud|ur|uz|us|e|bin)$/;
const tidy = (name) => {
  const parts = name.replace(/^Justice /, '').replace(/\.(?=\S)/g, '. ').split(/\s+/);
  return !NOT_NAME.test(name.replace(/^Justice /, '')) && parts.length <= 7 && parts.every((w) => WORD.test(w)) && parts.some((w) => /^[A-Z][a-z]{2,}/.test(w));
};

/** "Judge Mr. Justice Gulzar Ahmed, Mr. Justice Bin Yamin": every judge in one entry, each name cleaned. */
export function splitNames(raw) {
  return String(raw).split(/\bJustice\b/i).map((part) => cleanName(part)).filter(Boolean);
}
/** One word alone is a judge only when it is seen often ("Justice Aurangzeb"); otherwise it is a name cut short. */
const words = (name) => name.replace(/^Justice /, '').split(/[\s-]+/).length;
const overlap = (a, b) => !Number.isFinite(a[0]) || !Number.isFinite(b[0]) || (a[0] <= b[1] + 1 && b[0] <= a[1] + 1);

/** "S.M. Attique Shah" for "Syed Muhammad Attique Shah": the same initials, then the same surname words. */
function initialsOf(read, known) {
  const r = read.replace(/^Justice /, '').replace(/\./g, '. ').split(/\s+/).filter(Boolean);
  const k = known.replace(/^Justice /, '').split(/\s+/);
  // "SM Attique Shah": two or three capitals together are initials too.
  const initials = r.flatMap((w) => (/^[A-Z]\.?$/.test(w) ? [w[0]] : /^[A-Z]{2,3}\.?$/.test(w) ? [...w.replace('.', '')] : []));
  const rest = r.filter((w) => !/^[A-Z]{1,3}\.?$/.test(w));
  if (!initials.length || !rest.length || initials.length + rest.length !== k.length) return false;
  return k.slice(0, initials.length).every((w, i) => w[0] === initials[i])
    && rest.join(' ').toLowerCase() === k.slice(initials.length).join(' ').toLowerCase();
}

/**
 * The court's judges, from its own lists: [{ name, years: [first, last], count }], most frequent first,
 * and `canonical(name)`, the roster spelling of a name (or the name tidied, when it is nobody else's misreading).
 */
export function makeRoster(rows, { minimum = 5 } = {}) {
  const seen = new Map();
  for (const row of rows) {
    for (const name of (row.judges ?? []).flatMap(splitNames)) {
      const year = Number(row.date?.slice(0, 4)) || 0;
      const entry = seen.get(name) ?? { name, count: 0, years: [Infinity, -Infinity] };
      entry.count++;
      if (year) entry.years = [Math.min(entry.years[0], year), Math.max(entry.years[1], year)];
      seen.set(name, entry);
    }
  }
  const judges = [];
  const alias = new Map();
  const match = (name, entry) => {
    let best = null;
    let second = Infinity;
    for (const judge of judges) {
      // A misreading turns up in the years its judge sat; a name seen often is its own judge unless it is nearly the same.
      if (entry && !overlap(entry.years, judge.years)) continue;
      if (initialsOf(name, judge.name)) return judge;
      const cost = misreadCost(name, judge.name);
      if (!best || cost < best.cost) {
        second = best ? best.cost : Infinity;
        best = { judge, cost };
      } else if (cost < second) second = cost;
    }
    // Close to one judge, and plainly closer to that one than to any other.
    if (!best || !near(best.cost, best.judge.name) || second - best.cost < 0.5) return null;
    if (entry && entry.count >= 15 && tidy(entry.name) && best.cost > 0.2) return null;
    return best.judge;
  };
  for (const entry of [...seen.values()].sort((a, b) => b.count - a.count)) {
    const judge = match(entry.name, entry);
    if (judge) {
      alias.set(entry.name, judge.name);
      judge.count += entry.count;
      judge.years = [Math.min(judge.years[0], entry.years[0]), Math.max(judge.years[1], entry.years[1])];
    } else if (entry.count >= minimum && tidy(entry.name) && (words(entry.name) > 1 || entry.count >= 20)) {
      judges.push({ ...entry, years: [...entry.years] });
      alias.set(entry.name, entry.name);
    }
  }
  const canonical = (raw) => {
    const name = cleanName(raw);
    if (!name) return '';
    if (alias.has(name)) return alias.get(name);
    const judge = match(name);
    if (judge) return judge.name;
    // A name cut short ("Justice Kamran", "Justice Dr. Khurshid"): the one judge it begins, or nobody if it begins several.
    const starts = judges.filter((j) => j.name.startsWith(`${name} `));
    if (starts.length === 1) return starts[0].name;
    // Anything else that does not read as a name ("For Perusal", "S.bit Ulhh xhrn") is left out.
    return !starts.length && tidy(name) ? name : '';
  };
  /** Every judge in an entry, in roster spelling; what is no one's name is left out. */
  const names = (raw) => splitNames(raw).map(canonical).filter(Boolean);
  return { judges, canonical, names, match, alias };
}

/** Where a judgment names its Bench: "(D.B) Hon'ble Mr. Justice X & Hon'ble Mr. Justice Y", "SB: Honorable Justice X". */
const MARK = String.raw`(?:Hon[\s'’\`.]*(?:ou?rable|b[il1|]?[ec]|a?ble)|(?:Hon(?:ou?rable|['’]?ble)\s+)?(?:Mr|Mrs|Ms|Miss|N4r|Mn|MN|Mt)[.,]?|\(?\s*[SD5]\s*[.,]?\s*[B8]\s*[.,]?\s*\)?\s*[:-]?)`;
const BENCH = new RegExp(String.raw`${MARK}[\s.,]*(?:(?:Mr|Mrs|Ms|N4r|Mn|Mt)[.,]?\s*)?J\s*u?s\s*t\s*[il1]\s*c\s*[ef],?\s*((?:(?!\b(?:Mr|Mrs|Ms|Hon\S*|Justice)\b)[A-Za-z.'’ -]){3,60})`, 'gi');

/**
 * The Bench, read from a judgment's own lines, as roster names. Only the opening lines, the last lines and any line
 * that marks the Bench are read, so a judge quoted in the reasoning is not taken for one who heard the case.
 */
export function benchFromText(lines, roster, year) {
  const marked = lines.filter((line) => /\(\s*[SD5]\s*[.,]?\s*[B8]\s*[.,]?\s*\)|\b[SD]B\b\s*[:(]|Hon[\s'’`.]*(?:ou?rable|b[il1|]?[ec]|a?ble)/i.test(line));
  const text = [...lines.slice(0, 40), ...marked, ...lines.slice(-25)].join(' ').replace(/\s+/g, ' ');
  const found = new Map();
  for (const m of text.matchAll(BENCH)) {
    const words = m[1].split(/\s+(?:and|&)\s+|\s*&\s*/i)[0].trim().split(/\s+/).slice(0, 9);
    // The longest run of words that is someone on the roster; then the next name, when a layout ran two together
    // ("Justice Muhammad Naeem Anwar Qazi Jawad Ehsanullah"), with at most one stray word between.
    let i = 0;
    let skipped = 0;
    while (i < words.length && skipped <= 1) {
      let taken = 0;
      for (let n = Math.min(6, words.length - i); n >= 1; n--) {
        const judge = roster.match(`Justice ${words.slice(i, i + n).join(' ')}`);
        if (!judge) continue;
        const [first, last] = judge.years;
        if (!year || !Number.isFinite(first) || (year >= first - 1 && year <= last + 1)) found.set(judge.name, judge.name);
        taken = n;
        break;
      }
      if (taken) {
        i += taken;
        skipped = 0;
      } else if (found.size) {
        i++;
        skipped++;
      } else break;
    }
  }
  // The signature: "(MUHAMMAD SHAN GUL) JUDGE", "(Syed Mansoor Ali Shah) (Muhammad Farrukh Irfan Khan) Judge Judge".
  const end = lines.slice(-25).join(' ').replace(/\s+/g, ' ');
  if (/\b(?:judge|chief\s+justice)\b/i.test(end)) {
    for (const m of end.matchAll(/\(([A-Za-z][A-Za-z.' -]{4,44})\)/g)) {
      const judge = roster.match(`Justice ${m[1].replace(/^(?:Mr|Mrs|Ms)\.?\s+/i, '')}`);
      if (!judge) continue;
      const [first, last] = judge.years;
      if (!year || !Number.isFinite(first) || (year >= first - 1 && year <= last + 1)) found.set(judge.name, judge.name);
    }
  }
  return [...found.values()];
}
