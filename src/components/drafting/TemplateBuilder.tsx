'use client';

/**
 * Drafting → "Upload your template": a lawyer's own draft (Word .docx, .txt, or pasted text) becomes a
 * fill-in template. Step 1 reads the draft; step 2 shows the blanks found as fields (rename, merge, remove,
 * or select any words in the preview and "Make this a field"), then saves it as one of the practice's
 * templates — private or shared with the chamber — and, for Wakeel Pro admins, can publish it to every user.
 * The conversion itself lives in lib/templateImport.ts.
 */
import { ArrowLeft, CloudUpload, FileUp, Trash2, Wand2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { RoleGate } from '../shell/RoleGate';
import { useRole } from '../shell/RoleProvider';
import { btn, Card, EmptyState, inputCls, Notice, PageHeader } from '../ui';
import { ConfirmDialog, type Confirm } from '../ui/ConfirmDialog';
import { Field, iconBtnCls } from '../ui/Modal';
import { ShareSwitch, useSharing } from '../ui/Privacy';
import { publishTemplate, usePublished } from '../../lib/cloud/sharedTemplates';
import { useLang } from '../../lib/i18n';
import { addTemplate, updateTemplate } from '../../lib/mutations';
import {
  cleanText,
  detectFields,
  fileToText,
  makeField,
  mergeFields,
  removeField,
  renameField,
  reviewOf,
  segments,
  setFieldType,
  toTemplateParts,
  type ReviewState,
} from '../../lib/templateImport';
import { templateHref } from '../../lib/templates';
import { formatDate } from '../../lib/dates';
import { KeptNote } from './KeptNote';
import { dropKept, keep, keptKey, readKept } from './keptDraft';
import { CASE_CATEGORIES, type CaseCategory, type DraftTemplate, type TemplateField } from '../../types';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const KINDS: TemplateField['type'][] = ['text', 'date', 'textarea'];

/** Work not saved yet, kept on this device (see keptDraft.ts). */
interface Work {
  savedId?: string;
  review: ReviewState | null;
  meta: { title: string; category: CaseCategory; court: string };
  shared: boolean;
  paste: string;
}

/** A title to start with: the file name (pasted text starts without one). */
function guessTitle(fileName?: string): string {
  return fileName ? fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 120) : '';
}

export function TemplateBuilder({ editId, userTemplates, builtinIds }: { editId?: string; userTemplates: DraftTemplate[]; builtinIds: string[] }) {
  const { t } = useLang();
  const router = useRouter();
  const { cloud } = useRole();
  const { available } = useSharing();
  const pub = usePublished(cloud);
  const editing = editId ? userTemplates.find((x) => x.id === editId) : undefined;

  const [keptAs] = useState(() => keptKey(`template.${editId ?? 'new'}`));
  const [asSaved] = useState<Work>(() => ({
    savedId: editing?.id,
    review: editing ? reviewOf(editing) : null,
    meta: { title: editing?.title ?? '', category: editing?.category ?? 'Civil', court: editing?.court ?? '' },
    shared: !editing?.private,
    paste: '',
  }));
  const [restored, setRestored] = useState(() => {
    const k = readKept<Work>(keptAs);
    // A template saved again since then (on another device, say) is the newer one.
    return k && k.v.meta && !(editing?.updatedAt && editing.updatedAt > k.at) ? k : null;
  });
  const from = restored?.v ?? asSaved;
  // Saved once, changed again and then deleted from the list: the kept work is saved as a new template.
  const [savedId, setSavedId] = useState<string | undefined>(userTemplates.some((x) => x.id === from.savedId) ? from.savedId : undefined);
  const [review, setReview] = useState<ReviewState | null>(from.review);
  const [meta, setMeta] = useState(from.meta);
  const [shared, setShared] = useState(from.shared);
  const [paste, setPaste] = useState(from.paste);
  const [kept, setKept] = useState(true);
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current) {
      opened.current = true;
      return; // nothing changed yet
    }
    const work: Work = { savedId, review, meta, shared, paste };
    const unchanged = JSON.stringify({ ...work, savedId: '' }) === JSON.stringify({ ...asSaved, savedId: '' });
    if (!unchanged && (review || paste.trim())) setKept(keep(keptAs, work));
    else {
      dropKept(keptAs);
      setKept(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keptAs, review, meta, shared, paste]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [makeText, setMakeText] = useState('');
  const [makeAt, setMakeAt] = useState<number | undefined>(undefined);
  const [makeAll, setMakeAll] = useState(true);
  const [mergePick, setMergePick] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const preview = useRef<HTMLDivElement>(null);
  const ids = useId();

  function start(text: string, fileName?: string) {
    const clean = cleanText(text);
    if (!clean.trim()) {
      setErr(t('draft.pasteEmpty'));
      return;
    }
    setReview(detectFields(clean));
    setMeta((m) => ({ ...m, title: m.title || guessTitle(fileName) }));
    setErr('');
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setErr('');
    try {
      start(await fileToText(file), file.name);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  // Words selected in the preview fill "Text to turn into a field" (and remember where they were).
  const onSelect = useCallback(() => {
    const sel = typeof window !== 'undefined' ? window.getSelection() : null;
    const box = preview.current;
    if (!sel || !box || sel.isCollapsed || !sel.rangeCount) return;
    const r = sel.getRangeAt(0);
    if (!box.contains(r.commonAncestorContainer)) return;
    const text = sel.toString();
    if (!text.trim() || text.includes('\n')) return;
    const span = (n: Node | null) => (n?.nodeType === Node.TEXT_NODE ? n.parentElement : (n as Element | null))?.closest<HTMLElement>('[data-start]');
    const a = span(r.startContainer);
    const b = span(r.endContainer);
    setMakeText(text.trim());
    setMakeAt(a && a === b ? Number(a.dataset.start) + r.startOffset + (text.length - text.trimStart().length) : undefined);
  }, []);
  useEffect(() => {
    document.addEventListener('selectionchange', onSelect);
    return () => document.removeEventListener('selectionchange', onSelect);
  }, [onSelect]);

  function startAgain() {
    setSavedId(asSaved.savedId);
    setReview(asSaved.review);
    setMeta(asSaved.meta);
    setShared(asSaved.shared);
    setPaste('');
    setErr('');
    setRestored(null);
  }

  function apply(fn: () => ReviewState) {
    try {
      setReview(fn());
      setErr('');
    } catch (e) {
      setErr(errText(e));
    }
  }

  /** Save the template (new, or the one being edited). Returns it, or null with the error shown. */
  function save(): DraftTemplate | null {
    if (!review) return null;
    try {
      const parts = toTemplateParts(review);
      const priv = available ? { private: !shared } : {};
      if (savedId) {
        updateTemplate(savedId, { ...meta, ...parts, ...priv });
        dropKept(keptAs);
        return { id: savedId, ...meta, ...parts };
      }
      const tpl = addTemplate({ ...meta, ...parts, ...priv });
      setSavedId(tpl.id);
      dropKept(keptAs);
      return tpl;
    } catch (e) {
      setErr(errText(e));
      return null;
    }
  }

  const open = (tpl: DraftTemplate) => router.push(templateHref({ t: tpl, source: 'mine' }));

  if (editId && !editing) {
    return (
      <RoleGate action="drafting">
        <EmptyState
          title={builtinIds.includes(editId) ? t('draft.builtinReadOnly') : t('draft.notFound')}
          action={
            <Link href="/app/drafting/" className={btn.ghost}>
              {t('draft.back')}
            </Link>
          }
        />
      </RoleGate>
    );
  }

  const fieldList = review?.fields ?? [];
  const label = (k: string) => fieldList.find((f) => f.key === k)?.label ?? k;

  return (
    <RoleGate action="drafting">
      <Link href="/app/drafting/" className="mb-4 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden /> {t('draft.back')}
      </Link>
      <PageHeader title={editing ? t('draft.new.editTitle') : t('draft.new.title')} subtitle={t('draft.new.subtitle')} />
      {!editing && <Notice>{t('draft.rights')}</Notice>}
      {(restored || !kept) && (
        <div className="mb-4">
          <KeptNote saved={kept} text={restored ? t('draft.restoredTemplate', { date: formatDate(restored.at) }) : ''} onClear={startAgain} />
        </div>
      )}

      {!review && (
        <Card>
          <h2 className="text-lg font-semibold">{t('draft.step1')}</h2>
          <div className="mt-4 grid gap-6 lg:grid-cols-2">
            <div>
              <label htmlFor={`${ids}-file`} className="mb-1 block text-sm font-medium">
                {t('draft.file')}
              </label>
              <input
                id={`${ids}-file`}
                type="file"
                accept=".docx,.txt,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                className={inputCls}
                disabled={busy}
                onChange={(e) => {
                  void onFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              {busy && (
                <p className="mt-2 text-sm text-ink-soft" role="status">
                  {t('draft.reading')}
                </p>
              )}
              <p className="mt-3 text-xs text-ink-soft">{t('draft.wordsOnly')}</p>
              <p className="mt-2 text-xs text-ink-soft">{t('draft.blanksHint')}</p>
            </div>
            <div>
              <label htmlFor={`${ids}-paste`} className="mb-1 block text-sm font-medium">
                {t('draft.paste')}
              </label>
              <textarea id={`${ids}-paste`} rows={8} className={inputCls} value={paste} onChange={(e) => setPaste(e.target.value)} />
              <button type="button" className={`${btn.ghost} mt-2`} onClick={() => start(paste)}>
                <FileUp className="h-4 w-4" aria-hidden /> {t('draft.usePaste')}
              </button>
            </div>
          </div>
          {err && (
            <p role="alert" className="mt-4 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
              {err}
            </p>
          )}
        </Card>
      )}

      {review && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
          <div className="space-y-4 self-start">
            <Card>
              <h2 className="text-lg font-semibold">{t('draft.step2')}</h2>
              <div className="mt-3 grid gap-3">
                <Field label={t('draft.f.title')}>
                  <input className={inputCls} value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t('draft.f.category')}>
                    <select className={inputCls} value={meta.category} onChange={(e) => setMeta({ ...meta, category: e.target.value as CaseCategory })}>
                      {CASE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {t(`cat.${c}`, undefined, c)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t('draft.f.court')}>
                    <input className={inputCls} value={meta.court} onChange={(e) => setMeta({ ...meta, court: e.target.value })} />
                  </Field>
                </div>
                <ShareSwitch shared={shared} onChange={setShared} />
              </div>
            </Card>

            <Card>
              <p className="text-sm font-medium" aria-live="polite">
                {t('draft.detected', { n: fieldList.length })}
              </p>
              {!fieldList.length && <p className="mt-2 text-sm text-ink-soft">{t('draft.noFields')}</p>}
              <ol className="mt-3 space-y-3">
                {fieldList.map((f, i) => {
                  const others = fieldList.filter((o) => o.key !== f.key);
                  const pick = mergePick[f.key] ?? '';
                  return (
                    <li key={f.key} className="rounded-xl border border-line bg-cream/40 p-3">
                      <div className="flex items-center gap-2">
                        <input
                          className={inputCls}
                          aria-label={t('draft.fieldName', { n: i + 1 })}
                          value={f.label}
                          onChange={(e) => setReview(renameField(review, f.key, e.target.value))}
                        />
                        <button
                          type="button"
                          className={`${iconBtnCls} shrink-0`}
                          aria-label={t('draft.remove', { label: f.label })}
                          title={t('draft.remove', { label: f.label })}
                          onClick={() => apply(() => removeField(review, f.key))}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <select
                          className={`${inputCls} w-auto`}
                          aria-label={t('draft.fieldKind', { label: f.label })}
                          value={f.type}
                          onChange={(e) => setReview(setFieldType(review, f.key, e.target.value as TemplateField['type']))}
                        >
                          {KINDS.map((k) => (
                            <option key={k} value={k}>
                              {t(`draft.kind.${k}`)}
                            </option>
                          ))}
                        </select>
                        {others.length > 0 && (
                          <>
                            <select
                              className={`${inputCls} w-auto min-w-0 flex-1`}
                              aria-label={t('draft.mergeInto', { label: f.label })}
                              value={pick}
                              onChange={(e) => setMergePick({ ...mergePick, [f.key]: e.target.value })}
                            >
                              <option value="">{t('draft.mergePick')}</option>
                              {others.map((o) => (
                                <option key={o.key} value={o.key}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className={btn.ghost}
                              disabled={!pick}
                              aria-label={t('draft.merge', { label: f.label })}
                              onClick={() => {
                                apply(() => mergeFields(review, f.key, pick));
                                setMergePick({ ...mergePick, [f.key]: '' });
                              }}
                            >
                              {t('draft.mergeShort')}
                            </button>
                          </>
                        )}
                      </div>
                      {f.orig && !/^\{\{/.test(f.orig) && <p className="mt-1 truncate text-xs text-ink-soft">{t('draft.was', { text: f.orig })}</p>}
                    </li>
                  );
                })}
              </ol>
            </Card>

            <Card>
              <div className="grid gap-2">
                <Field label={t('draft.makeText')}>
                  <input
                    className={inputCls}
                    value={makeText}
                    onChange={(e) => {
                      setMakeText(e.target.value);
                      setMakeAt(undefined);
                    }}
                  />
                </Field>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="h-4 w-4 accent-bronze" checked={makeAll} onChange={(e) => setMakeAll(e.target.checked)} />
                  {t('draft.makeAll')}
                </label>
                <button
                  type="button"
                  className={`${btn.ghost} justify-self-start`}
                  onClick={() =>
                    apply(() => {
                      const next = makeField(review, makeText, { all: makeAll, at: makeAt });
                      setMakeText('');
                      setMakeAt(undefined);
                      window.getSelection()?.removeAllRanges();
                      return next;
                    })
                  }
                >
                  <Wand2 className="h-4 w-4" aria-hidden /> {t('draft.make')}
                </button>
              </div>
            </Card>

            {err && (
              <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
                {err}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={btn.primary}
                onClick={() => {
                  const tpl = save();
                  if (tpl) open(tpl);
                }}
              >
                {editing ? t('draft.saveChanges') : t('draft.save')}
              </button>
              {pub.admin && (
                <button
                  type="button"
                  className={btn.bronze}
                  onClick={() =>
                    setConfirm({
                      title: t('draft.publishQ'),
                      body: <p>{t('draft.publishBody', { title: meta.title || '—' })}</p>,
                      confirm: t('draft.publishYes'),
                      run: () => {
                        const tpl = save();
                        if (!tpl) return;
                        publishTemplate(tpl).then(
                          () => open(tpl),
                          (e) => setErr(t('draft.publishFailed', { why: errText(e) })),
                        );
                      },
                    })
                  }
                >
                  <CloudUpload className="h-4 w-4" aria-hidden /> {t('draft.savePublish')}
                </button>
              )}
              {!editing && !savedId && (
                <button
                  type="button"
                  className={btn.ghost}
                  onClick={() => {
                    setReview(null);
                    setErr('');
                  }}
                >
                  {t('draft.startOver')}
                </button>
              )}
              <Link href="/app/drafting/" className={btn.ghost} onClick={() => dropKept(keptAs)}>
                {t('draft.cancel')}
              </Link>
            </div>
          </div>

          <section aria-labelledby={`${ids}-preview`} className="min-w-0">
            <h2 id={`${ids}-preview`} className="text-lg font-semibold">
              {t('draft.preview')}
            </h2>
            <p className="mb-2 text-sm text-ink-soft">{t('draft.previewHint')}</p>
            <div className="overflow-x-auto rounded-2xl border border-line bg-paper p-6 shadow-sm sm:p-10">
              <div ref={preview} data-testid="template-preview" className="legal-sheet mx-auto max-w-[680px] whitespace-pre-wrap text-[15px] text-ink">
                {segments(review.body).map((s) =>
                  'key' in s ? (
                    <span key={`f${s.start}`} className="rounded bg-bronze/15 px-1 font-medium text-ink ring-1 ring-inset ring-bronze/40">
                      {label(s.key)}
                    </span>
                  ) : (
                    <span key={`t${s.start}`} data-start={s.start}>
                      {s.text}
                    </span>
                  ),
                )}
              </div>
            </div>
          </section>
        </div>
      )}
      <ConfirmDialog c={confirm} onClose={() => setConfirm(null)} />
    </RoleGate>
  );
}
