'use client';

import { ExternalLink, FileText, Landmark, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLang } from '../../lib/i18n';
import { SUPPORT_EMAIL } from '../../lib/legal';
import { filterShared, SHARED_LIBRARY, usedCategories, type SharedCategory, type SharedEntry } from '../../lib/sharedLibrary';
import { Badge, EmptyState, inputCls } from '../ui';

const REPORT_SUBJECT = 'Copyright problem in the Law Books library';

/**
 * The shared library: a curated catalogue of free official law and out-of-copyright books, the same for
 * every user. Nothing is fetched on page load; each entry is a link to its official copy.
 */
export function SharedLibrary({ entries = SHARED_LIBRARY }: { entries?: SharedEntry[] }) {
  const { t } = useLang();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<SharedCategory | ''>('');
  const cats = useMemo(() => usedCategories(entries), [entries]);
  const rows = useMemo(() => filterShared(entries, q, cat), [entries, q, cat]);
  const report = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(REPORT_SUBJECT)}`;

  return (
    <section aria-labelledby="shared-library-h" className="mb-10">
      <div className="mb-2 flex items-center gap-2">
        <Landmark className="h-5 w-5 text-bronze" aria-hidden />
        <h2 id="shared-library-h" className="text-xl font-semibold tracking-tight">
          {t('library.shared.title', undefined, 'Shared library')}
        </h2>
      </div>
      <p className="mb-4 max-w-3xl text-sm text-ink-soft">
        {t('library.shared.intro', undefined, 'Bare Acts, Gazette notifications, Law Commission reports and out-of-copyright books, gathered by Wakeel Pro for every lawyer. Each one opens from its official source.')}
      </p>
      <div className="mb-4 flex gap-3 rounded-xl border border-line bg-cream/60 px-4 py-3 text-sm text-ink" data-testid="shared-copyright">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-bronze" aria-hidden />
        <p>
          {t('library.copyright.note', undefined, 'Only material that is free to share is listed: government publications, public-domain books and openly licensed works, each with its source and licence. We link to the official copies, and we never put copyrighted books, commentaries or law reports here. ')}
          <a href={report} className="font-medium text-bronze underline underline-offset-2">
            {t('library.copyright.report', undefined, 'Report a copyright problem')}
          </a>
        </p>
      </div>
      <input
        className={`${inputCls} mb-3 sm:max-w-md`}
        type="search"
        placeholder={t('library.shared.searchPlaceholder', undefined, 'Search the shared library…')}
        aria-label={t('library.shared.searchAria', undefined, 'Search the shared library')}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label={t('library.shared.filterAria', undefined, 'Filter by category')}>
        {(['', ...cats] as const).map((c) => (
          <button
            key={c || 'all'}
            type="button"
            onClick={() => setCat(c)}
            aria-pressed={cat === c}
            className={`rounded-full border px-3 py-1 text-sm ${cat === c ? 'border-night bg-night text-ivory' : 'border-line bg-paper hover:bg-line/50'}`}
          >
            {c ? t(`library.cat.${c}`) : t('library.shared.all', undefined, 'All')}
          </button>
        ))}
      </div>
      <p className="mb-3 text-xs text-ink-soft" role="status">
        {t('library.shared.count', { n: rows.length, total: entries.length }, `${rows.length} of ${entries.length}`)}
      </p>
      {rows.length === 0 ? (
        <EmptyState
          title={t('library.shared.emptyTitle', undefined, 'Nothing in the shared library matches')}
          body={t('library.shared.emptyBody', undefined, 'Try fewer words or another category.')}
        />
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((e) => (
            <SharedCard key={e.id} e={e} />
          ))}
        </ul>
      )}
    </section>
  );
}

function SharedCard({ e }: { e: SharedEntry }) {
  const { t } = useLang();
  const licence =
    e.licence.kind === 'open'
      ? e.licence.name
      : e.licence.kind === 'publicDomain'
        ? t('library.lic.publicDomain', undefined, 'Public domain')
        : t('library.lic.government', undefined, 'Government publication');
  const newTab = t('library.shared.newTab', undefined, 'opens in a new tab');
  return (
    <li className="card-fx flex flex-col rounded-2xl border border-line bg-paper p-4" data-testid="shared-entry">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Badge tone="bronze">{t(`library.cat.${e.category}`)}</Badge>
        <Badge tone={e.licence.kind === 'government' ? 'neutral' : 'ok'}>{licence}</Badge>
      </div>
      <h3 className="font-serif text-base font-semibold leading-snug">{e.title}</h3>
      <p className="mt-1 text-xs text-ink-soft">
        {e.issuer}
        {e.year ? ` · ${e.year}` : ''}
      </p>
      <p className="mt-2 text-xs text-ink-soft">{e.basis}</p>
      {e.historical && (
        <p className="mt-2 rounded-md bg-bronze/10 px-2 py-1 text-xs text-ink">
          {t('library.shared.historical', undefined, 'Old edition: the law has changed since. For history and research only.')}
        </p>
      )}
      <div className="mt-auto flex flex-wrap gap-3 pt-3 text-sm">
        {e.pdf && (
          <a
            href={e.pdf.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-bronze underline underline-offset-2"
            aria-label={`${t('library.shared.pdfAria', { title: e.title }, `Open PDF: ${e.title}`)} (${newTab})`}
          >
            <FileText className="h-4 w-4" aria-hidden /> {t('library.shared.pdf', undefined, 'Open PDF')}
          </a>
        )}
        <a
          href={e.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 underline underline-offset-2"
          aria-label={`${t('library.shared.sourceAria', { title: e.title }, `Official source: ${e.title}`)} (${newTab})`}
        >
          <ExternalLink className="h-4 w-4" aria-hidden /> {t('library.shared.source', undefined, 'Official source')}
        </a>
      </div>
    </li>
  );
}
