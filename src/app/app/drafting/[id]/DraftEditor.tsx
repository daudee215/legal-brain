'use client';

import { ArrowLeft, Copy, FileDown, Printer } from 'lucide-react';
import { TEMPLATE_UR } from '../../../../data/urduNames';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { KeptNote } from '../../../../components/drafting/KeptNote';
import { dropKept, keep, keptKey, readKept } from '../../../../components/drafting/keptDraft';
import { RoleGate } from '../../../../components/shell/RoleGate';
import { useRole } from '../../../../components/shell/RoleProvider';
import { btn, EmptyState, inputCls } from '../../../../components/ui';
import { useToast } from '../../../../components/ui/Toast';
import { usePublished } from '../../../../lib/cloud/sharedTemplates';
import { useLang } from '../../../../lib/i18n';
import { caseValues, fillTemplate, findTemplate } from '../../../../lib/templates';
import { caseLabel } from '../../../../lib/caseLabel';
import { formatDate } from '../../../../lib/dates';
import { downloadBlob } from '../../../../lib/files';
import { draftPdf, lostInPdf } from '../../../../lib/pdfDocs';
import { snapshot, type Snapshot } from '../../../../lib/repo';
import { useData } from '../../../../lib/useData';
import { Loading } from '../../../../components/ui/Loading';
import { TEMPLATE_LAW } from '../../../../data/templateLaw';
import { lawShort, sectionLabel } from '../../../../lib/keySections';

function DraftEditorBody({ id, db, keptAs }: { id: string; db: Snapshot; keptAs: string }) {
  const { member, cloud } = useRole();
  const { t: tr, lang } = useLang();
  // Built-in, the practice's own, or published by Wakeel Pro (those arrive a moment later).
  const pub = usePublished(cloud);
  const t = findTemplate(db, pub.list, id)?.t;
  const toast = useToast();
  const [restored, setRestored] = useState(() => readKept<Record<string, string>>(keptAs));
  const [values, setValues] = useState<Record<string, string>>(restored?.v ?? {});
  const [caseId, setCaseId] = useState('');
  const [saved, setSaved] = useState(true);
  const [lost, setLost] = useState<string[]>([]);
  const typed = Object.values(values).some((v) => v.trim());
  useEffect(() => {
    if (values === restored?.v) return; // nothing typed since it came back
    if (typed) setSaved(keep(keptAs, values));
    else {
      dropKept(keptAs);
      setSaved(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keptAs, values, typed]);
  const text = useMemo(() => (t ? fillTemplate(t.body, t.fields, values) : ''), [t, values]);

  if (!t) return pub.loaded ? <EmptyState title={tr('draft.notFound')} /> : <Loading />;
  const stillLost = lost.filter((ch) => text.includes(ch));
  const urTitle = lang === 'ur' ? TEMPLATE_UR[t.id] : undefined;

  function fromCase(id: string) {
    setCaseId(id);
    const c = db.cases.find((x) => x.id === id);
    if (!c || !t) return;
    const court = db.courts.find((x) => x.id === c.courtId);
    const client = db.clients.find((x) => x.id === c.clientId);
    setValues((v) => ({ ...v, ...caseValues(t, c, court, client?.name ?? '', member.name) }));
  }

  function clear() {
    setValues({});
    setRestored(null);
    setCaseId('');
  }

  return (
    <RoleGate action="drafting">
      <Link href="/app/drafting/" className="mb-4 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden /> {tr('draft.back')}
      </Link>
      <h1 className="text-2xl font-bold sm:text-3xl">{urTitle || t.title}</h1>
      {urTitle && (
        <p className="mt-1 text-sm text-ink-soft" lang="en" dir="ltr">
          {t.title}
        </p>
      )}
      {TEMPLATE_LAW[t.id] && (
        <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-ink-soft" aria-label={tr('draft.restsOn')}>
          <span>{tr('draft.restsOn')}</span>
          {TEMPLATE_LAW[t.id].map(([law, no, title]) => (
            <Link key={law + no} href={`/app/laws/${law}/#s-${encodeURIComponent(no)}`} className="font-medium text-ink underline decoration-line underline-offset-2 hover:text-bronze" title={title}>
              {lawShort(law)} {sectionLabel(law, no)}
            </Link>
          ))}
        </p>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-[380px_1fr]">
        <form className="space-y-3 self-start rounded-2xl border border-line bg-paper p-5" onSubmit={(e) => e.preventDefault()}>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Fill from a case</span>
            <select className={inputCls} value={caseId} onChange={(e) => fromCase(e.target.value)}>
              <option value="">— choose a case —</option>
              {db.cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {caseLabel(c, db.courts)}
                </option>
              ))}
            </select>
          </label>
          {restored && <KeptNote saved={saved} text={tr('draft.restored', { date: formatDate(restored.at) })} onClear={clear} />}
          <hr className="border-line" />
          {t.fields.map((f) => (
            <label key={f.key} className="block text-sm">
              <span className="mb-1 block font-medium">{f.label}</span>
              {f.type === 'textarea' ? (
                <textarea
                  rows={4}
                  className={inputCls}
                  value={values[f.key] ?? ''}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                />
              ) : (
                <input
                  type={f.type === 'date' ? 'date' : 'text'}
                  className={inputCls}
                  value={values[f.key] ?? ''}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                />
              )}
            </label>
          ))}
          {typed && !restored && <KeptNote saved={saved} text={tr(cloud ? 'draft.keptCloud' : 'draft.kept')} onClear={clear} />}
          <div className="flex flex-wrap gap-2 pt-2">
            <button type="button" className={btn.primary} onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Print / Save PDF
            </button>
            <button
              type="button"
              className={btn.ghost}
              onClick={async () => {
                try {
                  const bytes = await draftPdf(t.title, text);
                  setLost(await lostInPdf(text));
                  downloadBlob(bytes, `${t.title.replace(/[\\/:*?"<>|]+/g, '-')}.pdf`);
                  toast.show('PDF downloaded');
                } catch {
                  toast.fail('Could not make the PDF');
                }
              }}
            >
              <FileDown className="h-4 w-4" /> Download PDF
            </button>
            <button
              type="button"
              className={btn.ghost}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(text);
                  toast.show('Draft copied');
                } catch {
                  toast.fail('Copy not allowed by this browser');
                }
              }}
            >
              <Copy className="h-4 w-4" /> Copy text
            </button>
          </div>
          {/* Stays until they are replaced: a message that goes by itself is easily missed on a paper to be filed. */}
          {stillLost.length > 0 && (
            <p role="status" className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
              {tr('draft.pdfLost', { chars: stillLost.slice(0, 10).join(' ') })}
            </p>
          )}
        </form>
        <div className="print-area paper-sheet min-w-0 overflow-x-auto rounded-2xl border border-line bg-white p-6 shadow-sm sm:p-12" data-testid="draft-paper">
          <div dir="auto" className="legal-sheet mx-auto max-w-[680px] text-[15px] text-ink">{text}</div>
        </div>
      </div>
      {toast.node}
    </RoleGate>
  );
}

export function DraftEditor({ id }: { id: string }) {
  const db = useData(() => snapshot());
  if (!db) return <Loading />;
  const keptAs = keptKey(id);
  return <DraftEditorBody key={keptAs} id={id} db={db} keptAs={keptAs} />;
}
