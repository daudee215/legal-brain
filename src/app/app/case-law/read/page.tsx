'use client';

import { ArrowLeft, Check, Copy, ExternalLink, Printer, Search } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Fragment, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Badge, btn, Card, EmptyState, inputCls } from '../../../../components/ui';
import { Loading } from '../../../../components/ui/Loading';
import { citationLine, courtOfId, libraryCourt, loadJudgmentRow, loadJudgmentText, officialHref, type JudgmentText, type OfficialJudgment } from '../../../../lib/caselaw';
import { JudgmentLockedError } from '../../../../lib/caselawLock';
import { formatDate } from '../../../../lib/dates';
import { listStatutes } from '../../../../lib/repo';
import { BookmarkButton } from '../../../../components/caselaw/BookmarkButton';
import { CitationLinks, useCitationLinks } from '../../../../components/caselaw/CitationLinks';
import { useData } from '../../../../lib/useData';
import { findCitations } from '../../../../lib/citations';
import { citedHref } from '../../../../lib/precedents';
import { useLang } from '../../../../lib/i18n';
import { citeHref, citeLabel } from '../../../../lib/keySections';

/** Wrap each match of `find` in <mark>. */
function Highlight({ text, find }: { text: string; find: string }) {
  if (!find) return <>{text}</>;
  const lower = text.toLowerCase();
  const out: React.ReactNode[] = [];
  let at = 0;
  for (let i = lower.indexOf(find); i >= 0; i = lower.indexOf(find, i + find.length)) {
    out.push(<Fragment key={`t${i}`}>{text.slice(at, i)}</Fragment>);
    out.push(
      <mark key={`m${i}`} className="rounded bg-bronze/25 px-0.5 text-ink print:bg-transparent print:px-0">
        {text.slice(i, i + find.length)}
      </mark>,
    );
    at = i + find.length;
  }
  out.push(<Fragment key="end">{text.slice(at)}</Fragment>);
  return <>{out}</>;
}

/** Words only this page uses. */
const ALL = { en: 'All judgments', ur: 'تمام فیصلے' };
const REDACTED = {
  en: 'Personal contact, identity card and passport numbers have been redacted.',
  ur: 'ذاتی رابطہ، شناختی کارڈ اور پاسپورٹ نمبر حذف کر دیے گئے ہیں۔',
};

/** The judgment where it was first published. */
function SourceLink({ j }: { j: OfficialJudgment }) {
  return (
    <a className={btn.ghost} href={j.source} target="_blank" rel="noreferrer">
      <ExternalLink className="h-4 w-4" aria-hidden />{' '}
      {j.sourceName ? `Read on ${j.sourceName}` : j.courtId === 'sc' ? 'Supreme Court website' : `Original on the ${libraryCourt(j.courtId)?.short ?? 'court'} website`}
    </a>
  );
}

type CiteLink = { href: string; title: string };

/**
 * A paragraph with its law-report citations linked: to our own copy of the case, or to its entry in the "Most cited"
 * list. A citation with neither (and the judgment's own) stays plain text.
 */
function LinkedParagraph({ text, find, links }: { text: string; find: string; links: Map<string, CiteLink> }) {
  const found = links.size ? findCitations(text).filter((c) => links.has(c.cite)) : [];
  if (found.length === 0) return <Highlight text={text} find={find} />;
  const out: React.ReactNode[] = [];
  let at = 0;
  for (const c of found) {
    if (c.start > at) out.push(<Highlight key={`t${at}`} text={text.slice(at, c.start)} find={find} />);
    out.push(
      <Link key={`c${c.start}`} {...links.get(c.cite)!} className="underline decoration-bronze/40 underline-offset-2 hover:text-bronze print:no-underline">
        <Highlight text={text.slice(c.start, c.end)} find={find} />
      </Link>,
    );
    at = c.end;
  }
  if (at < text.length) out.push(<Highlight key={`t${at}`} text={text.slice(at)} find={find} />);
  return <>{out}</>;
}

/** Dark ink on the printed page, also in the dark theme: the colours of .paper-sheet in globals.css. */
const PRINT_INK = 'print:text-ink print:[color-scheme:light] print:[--bronze:#7f5430] print:[--ink-soft:#6b5a4a] print:[--ink:#3a2a1d] print:[--line:#e3d8c8] print:[--paper:#ffffff]';

/** One judgment from the official library, identified by the court-prefixed id: /app/case-law/read/?id=…&find=… */
export default function ReadJudgmentPage() {
  return (
    <Suspense fallback={<Loading />}>
      <FromAddress />
    </Suspense>
  );
}

/** A link from one judgment to another changes only the address, so the reader starts afresh for each one. */
function FromAddress() {
  const params = useSearchParams();
  const id = params.get('id') ?? '';
  const find = (params.get('find') ?? '').slice(0, 60);
  return <Reader key={`${id} ${find}`} id={id} find={find} />;
}

/** The judgment's text opens the page. Its row (case name, bench, date) comes from its court's list, a much larger file, and fills in behind it. */
function Reader({ id, find }: { id: string; find: string }) {
  const [state, setState] = useState<{ text?: JudgmentText | null; failed?: boolean; locked?: JudgmentLockedError } | null>(null);
  const [row, setRow] = useState<{ j?: OfficialJudgment; failed?: boolean } | null>(null);
  const [textTry, setTextTry] = useState(0);
  const [rowTry, setRowTry] = useState(0);
  const { t, lang } = useLang();

  useEffect(() => {
    let live = true;
    setState(null);
    loadJudgmentText(id)
      .then((text) => live && setState({ text }))
      .catch((e) => live && setState(e instanceof JudgmentLockedError ? { locked: e } : { failed: true }));
    return () => {
      live = false;
    };
  }, [id, textTry]);

  useEffect(() => {
    let live = true;
    setRow(null);
    loadJudgmentRow(id)
      .then((j) => live && setRow({ j }))
      .catch(() => live && setRow({ failed: true }));
    return () => {
      live = false;
    };
  }, [id, rowTry]);

  if (!state) return <Loading />;
  if (state.locked)
    return (
      <EmptyState
        title={state.locked.reason === 'signed_out' ? 'Sign in to read this judgment' : 'Can’t open this judgment right now'}
        body={state.locked.message}
        action={
          state.locked.reason === 'signed_out' ? (
            <Link href="/login/" className={btn.primary}>
              Sign in
            </Link>
          ) : (
            <div className="flex flex-wrap justify-center gap-2">
              {row?.j?.source && <SourceLink j={row.j} />}
              <Link href="/app/case-law/" className={btn.ghost}>
                {ALL[lang]}
              </Link>
            </div>
          )
        }
      />
    );
  if (state.failed)
    return (
      <EmptyState
        title={t('jl.readFailTitle')}
        body={t('jl.failBody')}
        action={
          <button className={btn.primary} onClick={() => setTextTry((n) => n + 1)}>
            {t('jl.tryAgain')}
          </button>
        }
      />
    );
  if (!state.text || (row && !row.failed && !row.j)) return <EmptyState title="Judgment not found" action={<Link href="/app/case-law/" className={btn.ghost}>{ALL[lang]}</Link>} />;
  return <JudgmentView id={id} text={state.text} j={row?.j} rowFailed={!!row?.failed} onRetryRow={() => setRowTry((n) => n + 1)} startFind={find} />;
}

/** The judgment on the page. `j` is undefined while its row is on its way, or when it could not be loaded. */
function JudgmentView({ id, text, j, rowFailed, onRetryRow, startFind }: { id: string; text: JudgmentText; j?: OfficialJudgment; rowFailed: boolean; onRetryRow: () => void; startFind: string }) {
  const { t, lang } = useLang();
  const [find, setFind] = useState(startFind);
  const [copied, setCopied] = useState(false);
  const statutes = useData(() => listStatutes());
  const heading = useRef<HTMLDetailsElement>(null);
  const links = useCitationLinks(id, j?.citation, text.body);
  const inText = useMemo(
    () =>
      new Map(
        (links?.cites ?? []).flatMap((c): [string, CiteLink][] =>
          c.ourId
            ? [[c.cite, { href: officialHref(c.ourId), title: t('jl.citeFullText', { cite: c.cite }) }]]
            : c.count > 0
              ? [[c.cite, { href: citedHref(c.cite), title: t('prec.judgmentLink', { cite: c.cite }) }]]
              : [],
        ),
      ),
    [links, t],
  );

  // The court's heading stands in for the case name until that arrives. Then it closes, but not above someone who has
  // already scrolled down to read (or was taken to a match): the text would jump.
  const [standIn, setStandIn] = useState(!j);
  useEffect(() => {
    if (j && window.scrollY < 100) setStandIn(false);
  }, [j]);

  // A word handed over by Case Law's full-text search: scroll to its first match.
  useEffect(() => {
    if (startFind) document.querySelector('main mark, mark')?.scrollIntoView({ block: 'center' });
  }, [startFind]);

  // A closed "Court heading, parties & counsel" would be missing from the paper: open it for printing.
  useEffect(() => {
    let opened = false;
    const open = () => {
      if (!heading.current || heading.current.open) return;
      heading.current.open = true;
      opened = true;
    };
    const close = () => {
      if (opened && heading.current) heading.current.open = false;
      opened = false;
    };
    window.addEventListener('beforeprint', open);
    window.addEventListener('afterprint', close);
    return () => {
      window.removeEventListener('beforeprint', open);
      window.removeEventListener('afterprint', close);
    };
  }, []);

  const needle = find.trim().toLowerCase();
  const matches = useMemo(() => (needle ? [...text.header, ...text.body].reduce((n, p) => n + (p.toLowerCase().split(needle).length - 1), 0) : 0), [needle, text]);

  const cited = (statutes ?? []).filter((s) => j?.statutesCited.includes(s.id));
  const court = libraryCourt(j?.courtId ?? courtOfId(id));
  const noBody = text.body.length === 0;
  const copy = async () => {
    if (!j) return;
    try {
      await navigator.clipboard.writeText(citationLine(j));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  };

  return (
    <div className={`print-area space-y-6 ${PRINT_INK}`}>
      <Link href="/app/case-law/" className="inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink print:hidden">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden /> {ALL[lang]}
      </Link>
      <div>
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
          {court && <Badge tone="ink">{court.name}</Badge>}
          {j?.seat && <span>{j.seat} bench</span>}
          {j?.caseNo && j.caseNo.toLowerCase() !== j.title.toLowerCase() && <span>{j.caseNo}</span>}
          {j?.citation && <span className="font-medium text-ink">{j.citation}</span>}
          {j?.reported && <Badge tone="bronze">Approved for reporting</Badge>}
          {j?.ocr && <Badge tone="ink">{t('jl.ocr', undefined, 'Read from a scan')}</Badge>}
          {j?.sourceName && <Badge tone="ink">{j.sourceName}</Badge>}
        </div>
        <h1 className="text-2xl font-bold sm:text-3xl">{j ? j.title : t('jl.judgment')}</h1>
        {j ? (
          <p className="mt-1 text-ink-soft">
            {j.date ? (j.dateKnown ? `Decided ${formatDate(j.date)}` : `Year ${j.date.slice(0, 4)}`) : ''}
            {j.outcome ? `${j.date ? ' · ' : ''}${t(`jl.o.${j.outcome}`, undefined, j.outcome)}` : ''}
            {j.outcome && <span className="block text-xs">{t('jl.resultHint')}</span>}
          </p>
        ) : (
          <p className="mt-1 text-ink-soft print:hidden" role="status">
            {rowFailed ? t('jl.rowFailed') : t('jl.rowLoading')}{' '}
            {rowFailed && (
              <button className="text-bronze underline" onClick={onRetryRow}>
                {t('jl.tryAgain')}
              </button>
            )}
          </p>
        )}
        {j?.courtSummary && (
          <p className="mt-3 max-w-3xl rounded-lg border-l-4 border-bronze/60 bg-bronze/5 px-4 py-3 font-reading text-[0.98rem] leading-relaxed">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft">The court&rsquo;s summary</span>
            {j.summary}
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-2 print:hidden">
          {j && (
            <>
              <BookmarkButton id={j.id} title={j.title} withLabel />
              <button className={btn.ghost} onClick={copy}>
                {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} {copied ? 'Copied' : 'Copy citation'}
              </button>
            </>
          )}
          <button className={btn.ghost} onClick={() => window.print()}>
            <Printer className="h-4 w-4" aria-hidden /> Print
          </button>
          {j && <SourceLink j={j} />}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_280px] print:block">
        <div className="min-w-0 space-y-4">
          <div className="sticky top-16 z-10 print:hidden">
            <label className="relative block">
              <span className="sr-only">Find in this judgment</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" aria-hidden />
              <input className={`${inputCls} pl-9 shadow-[var(--elev-1)]`} placeholder="Find in this judgment — e.g. 497" value={find} onChange={(e) => setFind(e.target.value)} />
            </label>
            {needle && (
              <p className="mt-1 text-xs text-ink-soft" aria-live="polite">
                {matches === 0 ? 'Not found' : `${matches} ${matches === 1 ? 'match' : 'matches'} highlighted`}
              </p>
            )}
          </div>
          <Card>
            {j?.ocr && (
              <p className="mb-4 rounded-lg border-l-4 border-bronze/60 bg-bronze/5 px-3 py-2 text-sm" data-testid="ocr-note">
                {t('jl.ocrNote', undefined, 'The court published this judgment as a scanned image. Its text was read by machine (OCR), so some words and numbers will be wrong. Check the original PDF before you quote or cite it.')}
              </p>
            )}
            {j?.redacted && <p className="mb-4 text-xs text-ink-soft">{REDACTED[lang]}</p>}
            <details ref={heading} className="group mb-5 border-b border-line pb-4" open={noBody || standIn || (!!needle && text.header.some((l) => l.toLowerCase().includes(needle))) ? true : undefined}>
              <summary className="cursor-pointer text-sm font-medium text-ink-soft hover:text-ink">Court heading, parties &amp; counsel</summary>
              <div className="mt-3 text-center text-xs leading-relaxed text-ink-soft">
                {text.header.map((l, i) => (
                  <div key={i}>
                    <Highlight text={l} find={needle} />
                  </div>
                ))}
              </div>
            </details>
            <div className="space-y-4 font-reading text-[1.02rem] leading-relaxed">
              {text.body.map((p, i) => (
                <p key={i}>
                  <LinkedParagraph text={p} find={needle} links={inText} />
                </p>
              ))}
            </div>
          </Card>
        </div>
        <aside className="space-y-6 print:hidden">
          {links && <CitationLinks links={links} />}
          {!!j?.judges.length && (
            <Card>
              <h2 className="mb-2 text-lg font-semibold">Bench</h2>
              <ul className="space-y-0.5 text-sm">
                {j.judges.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </Card>
          )}
          {!!j?.sections?.length && (
            <Card>
              <h2 className="mb-2 text-lg font-semibold" title={t('jl.sectionsHint')}>
                {t('jl.sectionsCited')}
              </h2>
              <ul className="space-y-1 text-sm" aria-label={t('jl.sectionsCited')}>
                {j.sections.map((s) => (
                  <li key={s} className="flex flex-wrap items-baseline justify-between gap-x-2">
                    <Link href={citeHref(s)} className="font-medium hover:text-bronze">
                      {citeLabel(s)}
                    </Link>
                    <Link href={`/app/case-law/?section=${encodeURIComponent(s)}`} className="text-xs text-ink-soft underline hover:text-ink">
                      {t('jl.others')}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {!!j?.tags.length && (
            <Card>
              <h2 className="mb-2 text-lg font-semibold">Subjects & laws</h2>
              <div className="flex flex-wrap gap-1.5">
                {j.tags.map((t) => (
                  <Link key={t} href={`/app/case-law/?subject=${encodeURIComponent(t)}`}>
                    <Badge tone="bronze">{t}</Badge>
                  </Link>
                ))}
              </div>
              {cited.length > 0 && (
                <ul className="mt-3 space-y-1 text-sm">
                  {cited.map((s) => (
                    <li key={s.id}>
                      <Link href={`/app/laws/${s.id}/`} className="hover:text-bronze">
                        {s.title}, {s.year} →
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          {j && (
            <p className="text-xs text-ink-soft">
              Text taken from the {court?.name}&rsquo;s published {j.file.endsWith('.doc') ? 'document' : 'PDF'} ({j.file.replace(/\.doc$/, '')}){j.ocr ? ', a scanned image read by OCR' : ''}. Conversion can drop or join words — verify against the original before citing.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
