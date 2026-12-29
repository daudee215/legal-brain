'use client';

import { ArrowLeft, MapPin, Pencil, Phone } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { ClientFormModal } from '../../../components/clients/ClientForm';
import { ConflictCheck } from '../../../components/clients/ConflictCheck';
import { FeeStatementButton } from '../../../components/pdf/PdfButtons';
import { InvoiceButton } from '../../../components/fees/InvoiceDialog';
import { useRole } from '../../../components/shell/RoleProvider';
import { Card, EmptyState, inputCls, PageHeader, StatusBadge } from '../../../components/ui';
import { Loading } from '../../../components/ui/Loading';
import { iconBtnCls } from '../../../components/ui/Modal';
import { useToast } from '../../../components/ui/Toast';
import { useLang } from '../../../lib/i18n';
import { can } from '../../../lib/permissions';
import { listCases, listClients } from '../../../lib/repo';
import { searchItems } from '../../../lib/search';
import { useData } from '../../../lib/useData';
import type { Client } from '../../../types';

function Clients() {
  /** Opened from the search box for one client: /app/clients/?id=… */
  const only = useSearchParams()?.get('id');
  const { role } = useRole();
  const { t } = useLang();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Client | null>(null);
  const data = useData(async () => ({ clients: await listClients(), cases: await listCases() }));
  const canEdit = can(role, 'cases.edit');
  const seeFees = can(role, 'billing');

  const rows = !data ? [] : only ? data.clients.filter((c) => c.id === only) : searchItems(data.clients, q, (c) => [c.name, c.city, c.phone]);

  return (
    <>
      <PageHeader title={t('cases.title')} subtitle={t('clients.subtitle')} />
      <div className="mb-5 flex gap-1 rounded-xl border border-line bg-paper p-1 text-sm sm:w-fit">
        <Link href="/app/cases/" className="flex-1 rounded-lg px-4 py-1.5 text-center hover:bg-line/50">
          {t('cases.cases')}
        </Link>
        <span className="flex-1 rounded-lg bg-night px-4 py-1.5 text-center text-ivory">{t('cases.clients')}</span>
      </div>
      <ConflictCheck />
      {only ? (
        <Link href="/app/clients/" className="mb-5 inline-flex items-center gap-1 text-sm text-bronze hover:underline">
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden /> {t('clients.all')}
        </Link>
      ) : (
        <input className={`${inputCls} mb-5 sm:max-w-sm`} placeholder={t('clients.search')} aria-label={t('clients.searchAria')} value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      {!data ? (
        <Loading />
      ) : rows.length === 0 ? (
        <EmptyState title={t('clients.none')} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((cl) => {
            const cs = data.cases.filter((c) => c.clientId === cl.id);
            return (
              <Card key={cl.id}>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-serif text-lg font-semibold">{cl.name}</p>
                  {canEdit && (
                    <button
                      type="button"
                      className={iconBtnCls}
                      aria-label={t('edit.client.editAria', { name: cl.name }, `Edit client ${cl.name}`)}
                      title={t('edit.edit', undefined, 'Edit')}
                      onClick={() => setEditing(cl)}
                    >
                      <Pencil className="h-4 w-4" aria-hidden />
                    </button>
                  )}
                </div>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-soft">
                  <Phone className="h-3.5 w-3.5" /> <bdi dir="ltr">{cl.phone}</bdi>
                </p>
                <p className="flex items-center gap-1.5 text-sm text-ink-soft">
                  <MapPin className="h-3.5 w-3.5" /> {cl.city} · <bdi dir="ltr">{cl.cnicMasked}</bdi>
                </p>
                <ul className="mt-4 space-y-2 border-t border-line pt-3">
                  {cs.map((c) => (
                    <li key={c.id} className="flex items-start justify-between gap-2 text-sm">
                      <Link href={`/app/case/?id=${c.id}`} className="min-w-0 hover:text-bronze">
                        {c.title}
                      </Link>
                      <StatusBadge status={c.status} />
                    </li>
                  ))}
                </ul>
                {seeFees && cs.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                    <FeeStatementButton clientId={cl.id} label={t('clients.feeStatement')} />
                    <InvoiceButton clientId={cl.id} clientName={cl.name} />
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
      {editing && data && (
        <ClientFormModal
          client={editing}
          caseCount={data.cases.filter((c) => c.clientId === editing.id).length}
          onClose={() => setEditing(null)}
          onDone={(m) => {
            setEditing(null);
            toast.show(m);
          }}
        />
      )}
      {toast.node}
    </>
  );
}

export default function ClientsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Clients />
    </Suspense>
  );
}
