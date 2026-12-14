'use client';

import { CloudOff, CloudUpload, FilePen, Pencil, Search, Trash2, Upload } from 'lucide-react';
import { TEMPLATE_UR } from '../../../data/urduNames';
import Link from 'next/link';
import { useState } from 'react';
import { RoleGate } from '../../../components/shell/RoleGate';
import { useRole } from '../../../components/shell/RoleProvider';
import { Badge, btn, Card, inputCls, PageHeader } from '../../../components/ui';
import { ConfirmDialog, type Confirm } from '../../../components/ui/ConfirmDialog';
import { attempt, Field, FormModal, iconBtnCls } from '../../../components/ui/Modal';
import { LockBadge, ShareSwitch, useSharing } from '../../../components/ui/Privacy';
import { useToast } from '../../../components/ui/Toast';
import { publishTemplate, unpublishTemplate, usePublished } from '../../../lib/cloud/sharedTemplates';
import { useLang } from '../../../lib/i18n';
import { deleteTemplate, updateTemplate } from '../../../lib/mutations';
import { snapshot, type Snapshot } from '../../../lib/repo';
import { listAllTemplates, templateHref, templateMatches, type ListedTemplate } from '../../../lib/templates';
import { useData } from '../../../lib/useData';
import { Loading } from '../../../components/ui/Loading';
import { CASE_CATEGORIES, type CaseCategory, type DraftTemplate } from '../../../types';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

function SourceBadges({ x }: { x: ListedTemplate }) {
  const { t } = useLang();
  return (
    <>
      {x.source === 'builtin' && <Badge>{t('draft.src.builtin')}</Badge>}
      {x.source === 'published' && (
        <span title={t('draft.src.publishedTitle')}>
          <Badge tone="ink">{t('draft.src.published')}</Badge>
        </span>
      )}
      {x.source === 'mine' && <Badge tone="ok">{t('draft.src.mine')}</Badge>}
      {x.source === 'chamber' && <Badge tone="ok">{t('draft.src.chamber')}</Badge>}
      {x.source !== 'published' && x.published && <Badge tone="ink">{t('draft.src.alsoPublished')}</Badge>}
    </>
  );
}

function TemplateCard({
  x,
  admin,
  onEdit,
  onDelete,
  onPublish,
  onUnpublish,
}: {
  x: ListedTemplate;
  admin: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onPublish: () => void;
  onUnpublish: () => void;
}) {
  const { t, lang } = useLang();
  const own = x.source === 'mine' || x.source === 'chamber';
  const ur = lang === 'ur' ? TEMPLATE_UR[x.t.id] : undefined;
  const title = ur || x.t.title;
  return (
    <Card className="relative flex h-full flex-col transition-colors focus-within:border-bronze hover:border-bronze">
      <FilePen className="h-6 w-6 text-bronze" aria-hidden />
      <p className="mt-3 font-serif text-lg font-semibold leading-snug">
        <Link href={templateHref(x)} className="after:absolute after:inset-0 after:content-[''] focus-visible:underline">
          {title}
        </Link>
      </p>
      {ur && (
        <p className="mt-1 text-sm text-ink-soft" lang="en" dir="ltr">
          {x.t.title}
        </p>
      )}
      {x.t.court && <p className="mt-1 text-sm text-ink-soft">{x.t.court}</p>}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <SourceBadges x={x} />
        <Badge tone="bronze">{t(`cat.${x.t.category}`, undefined, x.t.category)}</Badge>
        <Badge>{t('draft.fields', { n: x.t.fields.length })}</Badge>
        <LockBadge item={x.t} />
      </div>
      {(own || (admin && x.published)) && (
        <div className="relative z-10 mt-auto flex flex-wrap justify-end gap-1 pt-3">
          {own && (
            <>
              <button type="button" className={iconBtnCls} onClick={onEdit} aria-label={t('draft.edit', { title })} title={t('draft.edit', { title })}>
                <Pencil className="h-4 w-4" aria-hidden />
              </button>
              <button type="button" className={iconBtnCls} onClick={onDelete} aria-label={t('draft.delete', { title })} title={t('draft.delete', { title })}>
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </>
          )}
          {admin && own && (
            <button type="button" className={iconBtnCls} onClick={onPublish} aria-label={t('draft.publish', { title })} title={t('draft.publish', { title })}>
              <CloudUpload className="h-4 w-4" aria-hidden />
            </button>
          )}
          {admin && x.published && (
            <button type="button" className={iconBtnCls} onClick={onUnpublish} aria-label={t('draft.unpublish', { title })} title={t('draft.unpublish', { title })}>
              <CloudOff className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
      )}
    </Card>
  );
}

function EditTemplate({ tpl, onClose, onDone }: { tpl: DraftTemplate; onClose: () => void; onDone: (msg: string) => void }) {
  const { t } = useLang();
  const { available } = useSharing();
  const [form, setForm] = useState({ title: tpl.title, category: tpl.category, court: tpl.court });
  const [shared, setShared] = useState(!tpl.private);
  const [err, setErr] = useState('');
  return (
    <FormModal
      title={t('draft.editTitle')}
      onClose={onClose}
      error={err}
      onSubmit={() => attempt(() => updateTemplate(tpl.id, { ...form, ...(available ? { private: !shared } : {}) }), setErr, () => onDone(t('draft.saved')))}
      extra={
        <Link href={`/app/drafting/new/?edit=${encodeURIComponent(tpl.id)}`} className="text-sm font-medium text-bronze underline-offset-2 hover:underline">
          {t('draft.editText')}
        </Link>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t('draft.f.title')} className="sm:col-span-2">
          <input className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </Field>
        <Field label={t('draft.f.category')}>
          <select className={inputCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as CaseCategory })}>
            {CASE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t(`cat.${c}`, undefined, c)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('draft.f.court')}>
          <input className={inputCls} value={form.court} onChange={(e) => setForm({ ...form, court: e.target.value })} />
        </Field>
        <ShareSwitch shared={shared} onChange={setShared} className="sm:col-span-2" />
      </div>
    </FormModal>
  );
}

function DraftingPageBody({ db }: { db: Snapshot }) {
  const { t } = useLang();
  const { cloud } = useRole();
  const pub = usePublished(cloud);
  const toast = useToast();
  const [editing, setEditing] = useState<DraftTemplate | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<CaseCategory | ''>('');
  const all = listAllTemplates(db, pub.list);
  const shippedAll = all.filter((x) => x.source === 'builtin' || x.source === 'published');
  const shipped = shippedAll.filter((x) => templateMatches(x.t, q, cat));
  const cats = CASE_CATEGORIES.filter((c) => shippedAll.some((x) => x.t.category === c));
  const own = all.filter((x) => x.source === 'mine' || x.source === 'chamber');

  const card = (x: ListedTemplate) => (
    <TemplateCard
      key={`${x.source}:${x.t.id}`}
      x={x}
      admin={pub.admin}
      onEdit={() => setEditing(x.t)}
      onDelete={() =>
        setConfirm({
          title: t('draft.deleteQ'),
          body: <p>{t('draft.deleteBody', { title: x.t.title })}</p>,
          confirm: t('draft.deleteYes'),
          danger: true,
          run: () => {
            try {
              deleteTemplate(x.t.id);
              toast.show(t('draft.deleted'));
            } catch (e) {
              toast.show(errText(e));
            }
          },
        })
      }
      onPublish={() =>
        setConfirm({
          title: t('draft.publishQ'),
          body: <p>{t('draft.publishBody', { title: x.t.title })}</p>,
          confirm: t('draft.publishYes'),
          run: () => {
            publishTemplate(x.t).then(
              () => toast.show(t('draft.published')),
              (e) => toast.show(errText(e)),
            );
          },
        })
      }
      onUnpublish={() =>
        setConfirm({
          title: t('draft.unpublishQ'),
          body: <p>{t('draft.unpublishBody', { title: x.t.title })}</p>,
          confirm: t('draft.unpublishYes'),
          danger: true,
          run: () => {
            unpublishTemplate(x.t.id).then(
              () => toast.show(t('draft.unpublished')),
              (e) => toast.show(errText(e)),
            );
          },
        })
      }
    />
  );

  return (
    <RoleGate action="drafting">
      <PageHeader
        title={t('draft.title')}
        subtitle={t('draft.subtitle')}
        actions={
          <Link href="/app/drafting/new/" className={btn.primary}>
            <Upload className="h-4 w-4" aria-hidden /> {t('draft.upload')}
          </Link>
        }
      />
      <section aria-labelledby="own-templates" className="mb-8">
        <h2 id="own-templates" className="mb-3 text-lg font-semibold">
          {t('draft.section.own')}
        </h2>
        {own.length ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">{own.map(card)}</div>
        ) : (
          <p className="rounded-xl border border-dashed border-line bg-cream/50 px-4 py-4 text-sm text-ink-soft">{t('draft.ownEmpty')}</p>
        )}
      </section>
      <section aria-labelledby="shipped-templates">
        <h2 id="shipped-templates" className="mb-3 text-lg font-semibold">
          {t('draft.section.builtin')}
        </h2>
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" aria-hidden />
            <input type="search" className={`${inputCls} ps-9`} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('draft.searchHint')} aria-label={t('draft.search')} />
          </div>
          <select className={`${inputCls} sm:w-48`} value={cat} onChange={(e) => setCat(e.target.value as CaseCategory | '')} aria-label={t('draft.area')}>
            <option value="">{t('draft.allAreas')}</option>
            {cats.map((c) => (
              <option key={c} value={c}>
                {t(`cat.${c}`, undefined, c)}
              </option>
            ))}
          </select>
        </div>
        <p className="mb-3 text-sm text-ink-soft" aria-live="polite">
          {t('draft.shown', { n: shipped.length, total: shippedAll.length })}
        </p>
        {shipped.length ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">{shipped.map(card)}</div>
        ) : (
          <p className="rounded-xl border border-dashed border-line bg-cream/50 px-4 py-4 text-sm text-ink-soft">{t('draft.noMatch')}</p>
        )}
      </section>
      {editing && (
        <EditTemplate
          tpl={editing}
          onClose={() => setEditing(null)}
          onDone={(m) => {
            setEditing(null);
            toast.show(m);
          }}
        />
      )}
      <ConfirmDialog c={confirm} onClose={() => setConfirm(null)} />
      {toast.node}
    </RoleGate>
  );
}

export default function DraftingPage() {
  const db = useData(() => snapshot());
  if (!db) return <Loading />;
  return <DraftingPageBody db={db} />;
}
