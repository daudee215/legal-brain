'use client';

import { BookOpen } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { SmartSearchToggle, useSmartPref } from '../../../components/search/SmartSearch';
import { OfficialIndex } from '../../../components/laws/OfficialIndex';
import { SectionHits } from '../../../components/laws/SectionHits';
import { useLang } from '../../../lib/i18n';
import { Badge, Card, EmptyState, inputCls, PageHeader } from '../../../components/ui';
import { searchItems } from '../../../lib/search';
import { JURISDICTIONS, type Jurisdiction } from '../../../types';
import { snapshot, type Snapshot } from '../../../lib/repo';
import { useData } from '../../../lib/useData';
import { Loading } from '../../../components/ui/Loading';

function LawsPageBody({ db }: { db: Snapshot }) {
  const { t } = useLang();
  const [q, setQ] = useState('');
  const [j, setJ] = useState<Jurisdiction | ''>('');
  const [smartOn, setSmartOn] = useSmartPref();
  const [searching, setSearching] = useState(false);
  const [sectionCount, setSectionCount] = useState(0);
  const keyIds = useMemo(() => db.statutes.filter((s) => !j || s.jurisdiction === j).map((s) => s.id), [j, db.statutes]);
  const rows = useMemo(
    () =>
      searchItems(
        db.statutes.filter((s) => !j || s.jurisdiction === j),
        q,
        (s) => [s.title, String(s.year), s.category, ...s.sections.flatMap((x) => [x.no, x.heading, x.text])],
      ),
    [q, j, db.statutes],
  );

  return (
    <>
      <PageHeader title="Laws & Statutes" subtitle="Federal and provincial Acts, Ordinances, Rules and the Constitution." />
      <input
        className={`${inputCls} mb-2`}
        placeholder="Search by Act, section or keyword — e.g. “497 bail”, “limitation 12”"
        aria-label="Search laws"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <SmartSearchToggle on={smartOn} onChange={setSmartOn} searching={searching} />
      <div className="mb-6 flex flex-wrap gap-2">
        {(['', ...JURISDICTIONS] as const).map((x) => (
          <button
            key={x || 'all'}
            onClick={() => setJ(x)}
            aria-pressed={j === x}
            className={`rounded-full border px-3 py-1 text-sm ${j === x ? 'border-night bg-night text-ivory' : 'border-line bg-paper hover:bg-line/50'}`}
          >
            {x || 'All'}
          </button>
        ))}
      </div>
      <SectionHits query={q} lawIds={keyIds} onCount={setSectionCount} />
      {(rows.length > 0 || sectionCount === 0) && <h2 className="mb-3 text-xl font-semibold tracking-tight">{t('laws.keyTitle')}</h2>}
      {rows.length === 0 ? (
        sectionCount === 0 && <EmptyState title={t('laws.keyEmptyTitle')} body={t('laws.keyEmptyBody')} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((s) => (
            <Link key={s.id} href={`/app/laws/${s.id}/`} className="group">
              <Card className="h-full transition-colors group-hover:border-bronze">
                <div className="flex items-start gap-3">
                  <BookOpen className="mt-1 h-5 w-5 shrink-0 text-bronze" />
                  <div>
                    <p className="font-serif text-lg font-semibold leading-snug">
                      {s.title}, {s.year}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Badge tone="bronze">{s.jurisdiction}</Badge>
                      <Badge>{s.category}</Badge>
                    </div>
                    <p className="mt-3 text-sm text-ink-soft">
                      {t('laws.fullText')}
                    </p>
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
      <OfficialIndex query={q} jurisdiction={j} smart={smartOn} onSearching={setSearching} />
    </>
  );
}

export default function LawsPage() {
  const db = useData(() => snapshot());
  if (!db) return <Loading />;
  return <LawsPageBody db={db} />;
}
