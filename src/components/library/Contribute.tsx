'use client';

import { FileText, Gift, Loader2, Trash2, Upload, Users } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CONTRIBUTION_BASES,
  CONTRIBUTION_KINDS,
  contribute,
  contributions,
  DEFAULT_BASIS,
  REWARD,
  validateContribution,
  type Contribution,
  type ContributionBasis,
  type ContributionKind,
} from '../../lib/cloud/contributions';
import { formatBytes } from '../../lib/cloud/storage';
import { formatDate } from '../../lib/dates';
import { useLang } from '../../lib/i18n';
import { searchItems } from '../../lib/search';
import { Badge, btn, EmptyState, inputCls } from '../ui';
import { Field, FormModal } from '../ui/Modal';

/** Open a library upload's PDF in a new tab (a short-lived link). */
export async function openContribution(c: Contribution) {
  // Open the tab first (inside the click), then point it at the signed link once we have it.
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  try {
    const url = await contributions().fileUrl(c.filePath);
    if (tab) tab.location.href = url;
    else window.open(url, '_blank', 'noopener');
  } catch (e) {
    tab?.close();
    throw e;
  }
}

/**
 * Lawyers add judgments, laws and public-domain books to the shared library. Each upload waits for an admin's
 * copyright check; once approved it is shown to every user and the uploader earns AI credits.
 * Shown only to signed-in users (`enabled`).
 */
export function Contribute({ enabled, onToast }: { enabled: boolean; onToast: (m: string) => void }) {
  const { t } = useLang();
  const [mine, setMine] = useState<Contribution[]>([]);
  const [published, setPublished] = useState<Contribution[]>([]);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    const be = contributions();
    const [m, p] = await Promise.all([be.mine().catch(() => []), be.published().catch(() => [])]);
    setMine(m);
    setPublished(p);
  }, []);
  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  const rows = useMemo(() => searchItems(published, q, (c) => [c.title, c.issuer, String(c.year ?? '')]), [published, q]);
  const earned = mine.reduce((s, c) => s + (c.status === 'approved' ? c.credits : 0), 0);

  async function withdraw(c: Contribution) {
    if (!window.confirm(t('contrib.confirmWithdraw', { title: c.title }, `Withdraw "${c.title}"? The file will be deleted.`))) return;
    try {
      await contributions().withdraw(c);
      onToast(t('contrib.withdrawn', undefined, 'Upload withdrawn'));
      await load();
    } catch (e) {
      onToast(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <section aria-labelledby="community-h" className="mb-10" data-testid="contribute">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-bronze" aria-hidden />
          <h2 id="community-h" className="text-xl font-semibold tracking-tight">
            {t('contrib.title', undefined, 'Added by lawyers')}
          </h2>
        </div>
        {enabled && (
          <button type="button" className={btn.bronze} onClick={() => setAdding(true)}>
            <Upload className="h-4 w-4" aria-hidden /> {t('contrib.add', undefined, 'Add to the library')}
          </button>
        )}
      </div>
      <div className="mb-4 flex gap-3 rounded-xl border border-line bg-cream/60 px-4 py-3 text-sm text-ink">
        <Gift className="mt-0.5 h-4 w-4 shrink-0 text-bronze" aria-hidden />
        <p>
          {t(
            'contrib.intro',
            { judgment: REWARD.judgment, statute: REWARD.statute, book: REWARD.book },
            `Share a judgment, a law or an out-of-copyright book that is not in Wakeel Pro yet. After we check it is free to share, every lawyer can read it and you earn AI credits: ${REWARD.judgment} for a judgment, ${REWARD.statute} for a law, ${REWARD.book} for a book.`,
          )}
        </p>
      </div>
      {!enabled && <p className="mb-4 text-sm text-ink-soft">{t('contrib.signIn', undefined, 'Sign in to a cloud account to add to the library.')}</p>}

      {enabled && mine.length > 0 && (
        <div className="mb-6 rounded-2xl border border-line bg-paper p-4" data-testid="my-uploads">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-semibold">{t('contrib.mine', undefined, 'My uploads')}</h3>
            <p className="text-sm text-ink-soft">{t('contrib.earned', { n: earned }, `Credits earned: ${earned}`)}</p>
          </div>
          <ul className="divide-y divide-line text-sm">
            {mine.map((c) => (
              <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 py-2" data-testid="my-upload">
                <div className="min-w-0">
                  <p className="font-medium">{c.title}</p>
                  <p className="text-xs text-ink-soft">
                    {t(`contrib.kind.${c.kind}`)} · {c.createdAt ? formatDate(c.createdAt.slice(0, 10)) : ''}
                  </p>
                  {c.reviewNote && <p className="mt-1 text-xs text-ink">{t('contrib.reviewNote', { note: c.reviewNote }, `Reviewer: ${c.reviewNote}`)}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <StatusPill c={c} />
                  {c.status === 'pending' && (
                    <button
                      type="button"
                      className="rounded p-1 text-ink-soft hover:bg-danger/10 hover:text-danger"
                      aria-label={t('contrib.withdrawAria', { title: c.title }, `Withdraw ${c.title}`)}
                      onClick={() => void withdraw(c)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {published.length > 0 && (
        <>
          <input
            className={`${inputCls} mb-3 sm:max-w-md`}
            type="search"
            placeholder={t('contrib.searchPlaceholder', undefined, 'Search what lawyers added…')}
            aria-label={t('contrib.searchAria', undefined, 'Search what lawyers added')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {rows.length === 0 ? (
            <EmptyState title={t('library.shared.emptyTitle', undefined, 'Nothing in the shared library matches')} />
          ) : (
            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {rows.map((c) => (
                <li key={c.id} className="card-fx flex flex-col rounded-2xl border border-line bg-paper p-4" data-testid="community-entry">
                  <div className="mb-2 flex flex-wrap gap-2">
                    <Badge tone="bronze">{t(`contrib.kind.${c.kind}`)}</Badge>
                    <Badge tone="neutral">{t(`contrib.basis.${c.basis}`)}</Badge>
                  </div>
                  <h3 className="font-serif text-base font-semibold leading-snug">{c.title}</h3>
                  <p className="mt-1 text-xs text-ink-soft">
                    {c.issuer}
                    {c.year ? ` · ${c.year}` : ''}
                    {c.fileBytes ? ` · ${formatBytes(c.fileBytes)}` : ''}
                  </p>
                  <div className="mt-auto flex flex-wrap gap-3 pt-3 text-sm">
                    <button type="button" className="inline-flex items-center gap-1 font-medium text-bronze underline underline-offset-2" onClick={() => void openContribution(c)}>
                      <FileText className="h-4 w-4" aria-hidden /> {t('library.shared.pdf', undefined, 'Open PDF')}
                    </button>
                    {c.sourceUrl && (
                      <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                        {t('library.shared.source', undefined, 'Official source')}
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {enabled && published.length === 0 && mine.length === 0 && (
        <p className="text-sm text-ink-soft">{t('contrib.none', undefined, 'Nothing has been added by lawyers yet. Be the first.')}</p>
      )}

      {adding && (
        <ContributeModal
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            onToast(t('contrib.sent', undefined, 'Sent for review. You will see it under My uploads.'));
            void load();
          }}
        />
      )}
    </section>
  );
}

function StatusPill({ c }: { c: Contribution }) {
  const { t } = useLang();
  if (c.status === 'approved') return <Badge tone="ok">{t('contrib.status.approved', { n: c.credits }, `Published · +${c.credits} credits`)}</Badge>;
  if (c.status === 'rejected') return <Badge tone="danger">{t('contrib.status.rejected', undefined, 'Not accepted')}</Badge>;
  return <Badge tone="neutral">{t('contrib.status.pending', undefined, 'Waiting for review')}</Badge>;
}

function ContributeModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { t } = useLang();
  const [kind, setKind] = useState<ContributionKind>('judgment');
  const [basis, setBasis] = useState<ContributionBasis>('publicRecord');
  const [title, setTitle] = useState('');
  const [issuer, setIssuer] = useState('');
  const [year, setYear] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function send() {
    if (busy) return;
    const meta = { kind, basis, title, issuer, year: year.trim() ? Number(year) : undefined, sourceUrl, note };
    const problems = validateContribution(meta, file);
    if (!agree) problems.push('contrib.err.agree');
    if (problems.length) {
      setErr(problems.map((k) => t(k)).join(' '));
      return;
    }
    setBusy(true);
    setErr('');
    try {
      await contribute(file as File, meta);
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <FormModal
      title={t('contrib.modal.title', undefined, 'Add to the shared library')}
      onClose={onClose}
      onSubmit={() => void send()}
      error={err}
      submitLabel={busy ? t('contrib.sending', undefined, 'Sending…') : t('contrib.send', undefined, 'Send for review')}
      wide
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t('contrib.f.kind', undefined, 'What is it?')}>
          <select
            className={inputCls}
            value={kind}
            onChange={(e) => {
              const k = e.target.value as ContributionKind;
              setKind(k);
              setBasis(DEFAULT_BASIS[k]);
            }}
          >
            {CONTRIBUTION_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`contrib.kind.${k}`)} (+{REWARD[k]})
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('contrib.f.basis', undefined, 'Why may it be shared?')}>
          <select className={inputCls} value={basis} onChange={(e) => setBasis(e.target.value as ContributionBasis)}>
            {CONTRIBUTION_BASES.map((b) => (
              <option key={b} value={b}>
                {t(`contrib.basis.${b}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={kind === 'judgment' ? t('contrib.f.titleJudgment', undefined, 'Parties and case number') : t('contrib.f.title', undefined, 'Title')} className="sm:col-span-2">
          <input
            className={inputCls}
            value={title}
            maxLength={300}
            placeholder={kind === 'judgment' ? 'Ali Raza v. The State, Cr. Bail 123/2025' : ''}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field label={kind === 'judgment' ? t('contrib.f.court', undefined, 'Court') : t('contrib.f.issuer', undefined, 'Author or issuing body')}>
          <input className={inputCls} value={issuer} maxLength={200} onChange={(e) => setIssuer(e.target.value)} />
        </Field>
        <Field label={t('contrib.f.year', undefined, 'Year (optional)')}>
          <input className={inputCls} inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} />
        </Field>
        <Field label={t('contrib.f.source', undefined, 'Official link (optional)')} className="sm:col-span-2">
          <input className={inputCls} type="url" value={sourceUrl} placeholder="https://" onChange={(e) => setSourceUrl(e.target.value)} />
        </Field>
        <Field label={t('contrib.f.note', undefined, 'Note for the reviewer (optional)')} className="sm:col-span-2">
          <textarea className={inputCls} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <input ref={fileInput} type="file" accept="application/pdf,.pdf" hidden aria-label={t('contrib.f.file', undefined, 'PDF file')} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <button type="button" className={btn.ghost} onClick={() => fileInput.current?.click()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Upload className="h-4 w-4" aria-hidden />}{' '}
            {file ? `${file.name} · ${formatBytes(file.size)}` : t('contrib.f.choose', undefined, 'Choose a PDF (up to 25 MB)')}
          </button>
        </div>
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input type="checkbox" className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>
            {t(
              'contrib.f.agree',
              undefined,
              'I confirm this is free to share: a court judgment, a government publication, a public-domain book or an openly licensed work. It is not a textbook, commentary or law report (PLD, SCMR, YLR, CLC…).',
            )}
          </span>
        </label>
      </div>
    </FormModal>
  );
}
