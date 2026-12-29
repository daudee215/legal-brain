'use client';

import { Calculator, ClipboardList, Hourglass } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useDueDeadlines } from '../../../components/dashboard/DeadlinesDue';
import { CourtFeeCalculator } from '../../../components/deadlines/CourtFeeCalculator';
import { LimitationCalculator } from '../../../components/deadlines/LimitationCalculator';
import { tabFromUrl } from '../../../components/shell/Redirect';
import { Notice, PageHeader } from '../../../components/ui';
import { useLang } from '../../../lib/i18n';
import { DeadlinesView } from './DeadlinesView';
import { TasksView } from './TasksView';

const TABS = [
  { id: 'tasks', label: 'Tasks', icon: ClipboardList },
  { id: 'deadlines', label: 'Limitation deadlines', icon: Hourglass },
  { id: 'calculator', label: 'Calculators', icon: Calculator },
] as const;
type Tab = (typeof TABS)[number]['id'];
const IDS = TABS.map((x) => x.id);

/** Deadlines and tasks in one place: what has to be done, and the last day to file. */
export default function DeadlinesAndTasksPage() {
  const [tab, setTab] = useState<Tab>('tasks');
  const { t: tr } = useLang();
  const due = useDueDeadlines()?.length ?? 0;
  useEffect(() => {
    const t = tabFromUrl(IDS);
    if (t) setTab(t);
  }, []);
  const pick = (t: Tab) => {
    setTab(t);
    try {
      window.history.replaceState(null, '', t === 'tasks' ? '/app/tasks/' : `/app/tasks/?tab=${t}`);
    } catch {
      /* ignore */
    }
  };

  return (
    <>
      <PageHeader title={tr('tasks.title')} subtitle={tr('tasks.subtitle')} />
      <div role="tablist" aria-label={tr('tasks.tabs')} className="mb-6 flex flex-wrap gap-2">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => pick(id)}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition ${
              tab === id ? 'border-bronze bg-bronze text-ivory dark:text-paper shadow-sm' : 'border-line bg-paper text-ink hover:border-bronze/40'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden /> {tr(`tasks.tab.${id}`, undefined, label)}{' '}
            {id === 'deadlines' && due > 0 && (
              <span className="rounded-full bg-danger px-1.5 text-xs font-semibold text-ivory dark:text-paper">
                <span aria-hidden>{due}</span>
                <span className="sr-only">{tr('dl.dueCount', { n: due })}</span>
              </span>
            )}
          </button>
        ))}
      </div>
      {tab === 'tasks' && <TasksView />}
      {tab === 'deadlines' && <DeadlinesView />}
      {tab === 'calculator' && (
        <>
          <Notice>{tr('tasks.calcNotice')}</Notice>
          <LimitationCalculator />
          <CourtFeeCalculator />
        </>
      )}
    </>
  );
}
