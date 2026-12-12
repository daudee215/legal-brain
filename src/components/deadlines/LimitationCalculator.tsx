'use client';

import { Calculator } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Card, CardTitle, inputCls } from '../ui';
import { formatDate, todayKey, weekday } from '../../lib/dates';
import { limitationDeadline, periodLabel, REMEDIES } from '../../lib/limitation';

/** Work out the last date to file from an order date (lives on the Deadlines & Tasks page). */
export function LimitationCalculator() {
  const [order, setOrder] = useState('');
  const [remedy, setRemedy] = useState(REMEDIES[1].id);
  const [copy, setCopy] = useState('0');
  useEffect(() => setOrder(todayKey()), []);

  const r = REMEDIES.find((x) => x.id === remedy)!;
  const copyDays = Math.max(0, Math.min(365, Number(copy) || 0));
  const result = /^\d{4}-\d{2}-\d{2}$/.test(order) ? limitationDeadline(order, remedy, copyDays) : null;

  return (
    <Card className="max-w-3xl">
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <Calculator className="h-5 w-5 text-bronze" /> Limitation calculator
        </span>
      </CardTitle>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block text-sm sm:col-span-2">
          <span className="mb-1 block font-medium">Remedy</span>
          <select className={inputCls} value={remedy} onChange={(e) => setRemedy(e.target.value)}>
            {REMEDIES.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label} — {periodLabel(x)}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs text-ink-soft">
            {r.basis} · Runs from: {r.from}
          </span>
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Date the period starts</span>
          <input type="date" className={inputCls} value={order} onChange={(e) => setOrder(e.target.value)} />
        </label>
        {r.copies && (
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Days spent obtaining copies (s.12)</span>
            <input type="number" min={0} max={365} className={inputCls} value={copy} onChange={(e) => setCopy(e.target.value)} />
          </label>
        )}
      </div>
      {result && (
        <div className="mt-6 rounded-2xl bg-night p-6 text-ivory">
          <p className="text-sm text-ivory/70">Last date to file</p>
          <p className="mt-1 font-serif text-4xl font-bold text-ivory">{formatDate(result.deadlineKey)}</p>
          <p className="mt-1 text-sm text-ivory/70">
            {weekday(result.deadlineKey)} · {result.daysTotal} days from {formatDate(order)}
          </p>
          <p className="mt-3 text-xs text-ivory/60">If the last day falls on a court holiday, it may be filed on the next working day (s.4 Limitation Act).</p>
        </div>
      )}
    </Card>
  );
}
