'use client';

import { AlarmClock, AlertOctagon, CheckCircle2, Hourglass, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { DeadlineCard, DeadlineForm, VERIFY_NOTE } from '../../../components/deadlines/DeadlinesForCase';
import { btn, Card, CardTitle, EmptyState, Notice, StatTile } from '../../../components/ui';
import { Loading } from '../../../components/ui/Loading';
import { useToast } from '../../../components/ui/Toast';
import { computeDeadline, sortByUrgency } from '../../../lib/deadlines';
import { REMEDIES } from '../../../lib/limitation';
import { getDb } from '../../../lib/store';
import { useData } from '../../../lib/useData';
import { useToday } from '../../../lib/useToday';
import { can } from '../../../lib/permissions';
import { useRole } from '../../../components/shell/RoleProvider';
import { useLang } from '../../../lib/i18n';

/** Limitation countdowns: one tab of the Deadlines & Tasks page. */
export function DeadlinesView() {
  const toast = useToast();
  const canEdit = can(useRole().role, 'cases.edit');
  const [adding, setAdding] = useState(false);
  const { t: tr } = useLang();
  const [showFiled, setShowFiled] = useState(false);
  const today = useToday();
  const data = useData(async () => {
    const db = getDb();
    const rows = db.deadlines
      .filter((d) => REMEDIES.some((r) => r.id === d.remedyId))
      .map((d) => ({ d, info: computeDeadline(d, today), title: db.cases.find((c) => c.id === d.caseId)?.title ?? tr('dl.removed') }));
    return { rows: sortByUrgency(rows), cases: db.cases };
  }, [today]);

  if (!data) return <Loading label={tr('dl.loading')} />;
  const open = data.rows.filter((r) => r.info.status !== 'filed');
  const filed = data.rows.filter((r) => r.info.status === 'filed');
  const count = (s: string) => open.filter((r) => r.info.status === s).length;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-soft">{tr('dl.intro')}</p>
        {canEdit && (
          <button className={btn.primary} onClick={() => setAdding((v) => !v)}>
            {adding ? <X className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />} {adding ? tr('tasks.close') : tr('dl.start')}
          </button>
        )}
      </div>
      <Notice>
        <strong>{tr('dl.verify')}</strong> {tr('dl.verifyNote', undefined, VERIFY_NOTE)}
      </Notice>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label={tr('dl.overdue')} value={count('overdue')} icon={AlertOctagon} hint={tr('dl.overdueHint')} />
        <StatTile label={tr('dl.urgent')} value={count('urgent')} icon={AlarmClock} hint={tr('dl.urgentHint')} />
        <StatTile label={tr('dl.soon')} value={count('soon')} icon={Hourglass} hint={tr('dl.soonHint')} />
        <StatTile label={tr('dl.filed')} value={filed.length} icon={CheckCircle2} hint={tr('dl.filedHint')} />
      </div>

      {adding && (
        <Card className="mb-6">
          <CardTitle>{tr('dl.startTitle')}</CardTitle>
          <DeadlineForm
            cases={data.cases}
            onDone={(m) => {
              setAdding(false);
              toast.show(m);
            }}
          />
          <p className="mt-3 text-xs text-ink-soft">{tr('dl.s12')}</p>
        </Card>
      )}

      {open.length === 0 ? (
        <EmptyState
          title={tr('dl.none')}
          body={tr('dl.noneBody')}
          action={
            canEdit ? (
              <button className={btn.bronze} onClick={() => setAdding(true)}>
                <Plus className="h-4 w-4" aria-hidden /> {tr('dl.start')}
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {open.map(({ d, info, title }) => (
            <DeadlineCard key={d.id} d={d} info={info} caseTitle={title} onMsg={toast.show} canEdit={canEdit} cases={data.cases} />
          ))}
        </div>
      )}

      {filed.length > 0 && (
        <div className="mt-8">
          <button className="text-sm font-medium text-ink-soft hover:text-bronze" onClick={() => setShowFiled((v) => !v)} aria-expanded={showFiled}>
            {tr(showFiled ? 'dl.hideFiled' : 'dl.showFiled', { n: filed.length })}
          </button>
          {showFiled && (
            <div className="mt-3 grid gap-4 lg:grid-cols-2">
              {filed.map(({ d, info, title }) => (
                <DeadlineCard key={d.id} d={d} info={info} caseTitle={title} onMsg={toast.show} canEdit={canEdit} cases={data.cases} />
              ))}
            </div>
          )}
        </div>
      )}
      {toast.node}
    </>
  );
}
