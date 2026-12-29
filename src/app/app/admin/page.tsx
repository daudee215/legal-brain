'use client';

import { AlertTriangle, BellRing, Bug, Building2, Loader2, RefreshCw, UserPlus, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminAiCard } from '../../../components/assistant/AdminAiCard';
import { AdminLibraryCard } from '../../../components/library/AdminLibraryCard';
import { AdminFeedbackCard } from '../../../components/admin/AdminFeedbackCard';
import { AdminPaymentsCard } from '../../../components/admin/AdminPaymentsCard';
import { useCloud } from '../../../components/shell/CloudProvider';
import { btn, Card, CardTitle, PageHeader, StatTile } from '../../../components/ui';
import { adminErrors, adminOverview, adminSetPlan, amIAdmin, type AdminError, type AdminOverview } from '../../../lib/cloud/admin';
import { friendlyError } from '../../../lib/cloud/client';
import { formatPk, formatTime } from '../../../lib/dates';
import { PLAN_IDS, PLANS, type Plan } from '../../../lib/plans';

/** Supabase free-plan limits, to warn before they bite. */
const FREE_DB = 500 * 1024 * 1024;
const FREE_FILES = 1024 * 1024 * 1024;

function mb(n: number) {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function ago(iso: string | null) {
  if (!iso) return 'never';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
}

function Usage({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = Math.min(100, Math.round((used / limit) * 100));
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="text-ink-soft">
          {mb(used)} of {mb(limit)} free plan · {pct}%
        </span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-line">
        <div className={`h-full rounded-full ${pct >= 80 ? 'bg-danger' : 'bg-bronze'}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Operator-only overview: signups, chambers, usage and errors. The server refuses anyone not in app_admins. */
export default function AdminPage() {
  const { view } = useCloud();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [data, setData] = useState<AdminOverview | null>(null);
  const [errors, setErrors] = useState<AdminError[]>([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    setErr('');
    try {
      const [o, e] = await Promise.all([adminOverview(), adminErrors(50)]);
      setData(o);
      setErrors(e);
    } catch (x) {
      setErr(friendlyError(x));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (view !== 'on') return;
    void amIAdmin().then((a) => {
      setAllowed(a);
      if (a) void load();
    });
  }, [view, load]);

  const setPlan = async (id: string, plan: Plan) => {
    try {
      await adminSetPlan(id, plan);
      await load();
    } catch (x) {
      setErr(friendlyError(x));
    }
  };

  if (view !== 'on' || allowed === false) {
    return (
      <>
        <PageHeader title="Operator admin" />
        <Card>
          <p className="text-sm text-ink-soft">This page is only for the operator of Wakeel Pro.</p>
        </Card>
      </>
    );
  }
  if (allowed === null || (!data && !err)) {
    return (
      <>
        <PageHeader title="Operator admin" />
        <p className="flex items-center gap-2 text-sm text-ink-soft" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading…
        </p>
      </>
    );
  }

  const dbBytes = data?.chambers.reduce((s, c) => s + c.dataBytes, 0) ?? 0;
  const fileBytes = data?.storedBytes ?? data?.chambers.reduce((s, c) => s + c.fileBytes, 0) ?? 0;
  const push = data?.reminders;
  /** The phone reminders run every half hour: two hours without a good run means they have stopped. */
  const pushStopped = !!data && !!push && (!push.lastGood || Date.parse(data.generatedAt) - Date.parse(push.lastGood) > 2 * 3600 * 1000);
  const maxWeek = Math.max(1, ...(data?.signupsByWeek.map((w) => w.n) ?? [1]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operator admin"
        subtitle="Signups, chambers and usage. Counts only: case contents stay private."
        actions={
          <button type="button" className={btn.ghost} onClick={() => void load()} disabled={busy}>
            <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} aria-hidden /> Refresh
          </button>
        }
      />
      {err && (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
          {err}
        </p>
      )}
      {data && (
        <>
          <div className={`grid gap-4 sm:grid-cols-2 ${push ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
            <StatTile label="People" value={data.users} hint={`${data.usersActive7d} signed in this week`} icon={Users} />
            <StatTile label="New this week" value={data.usersNew7d} icon={UserPlus} />
            <StatTile
              label="Practices"
              value={data.chambers.length}
              hint={PLAN_IDS.map((p) => `${PLANS[p].name} ${data.chamberPlans[p] ?? 0}`).join(' · ')}
              icon={Building2}
            />
            <StatTile label="Errors, last 24 h" value={data.errors24h} icon={Bug} />
            {push && (
              <StatTile
                label="Phone reminders"
                value={pushStopped ? 'Stopped' : 'Working'}
                hint={push.lastGood ? `Last worked ${formatPk(push.lastGood)}, ${formatTime(push.lastGood)}` : 'No good run yet'}
                icon={BellRing}
              />
            )}
          </div>
          {pushStopped && (
            <p role="alert" className="flex items-start gap-2 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Phone reminders have not worked {push?.lastGood ? 'for more than 2 hours' : 'yet'}.{push?.note ? ` Last word from the server: ${push.note}` : ''}
            </p>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardTitle>Signups per week</CardTitle>
              {data.signupsByWeek.length === 0 ? (
                <p className="mt-3 text-sm text-ink-soft">No signups in the last 12 weeks.</p>
              ) : (
                <ul className="mt-3 space-y-1.5 text-sm">
                  {data.signupsByWeek.map((w) => (
                    <li key={w.week} className="flex items-center gap-3">
                      <span className="w-24 shrink-0 text-ink-soft">{formatPk(w.week)}</span>
                      <span className="h-3 rounded-full bg-bronze" style={{ width: `${(w.n / maxWeek) * 70}%` }} aria-hidden />
                      <span>{w.n}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card>
              <CardTitle>Storage</CardTitle>
              <div className="mt-3 space-y-4">
                <Usage label="Practice data (database)" used={dbBytes} limit={FREE_DB} />
                <Usage label="Documents (file storage)" used={fileBytes} limit={FREE_FILES} />
                {(dbBytes > FREE_DB * 0.8 || fileBytes > FREE_FILES * 0.8) && (
                  <p className="flex items-start gap-2 text-sm text-danger">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Close to the free plan limit: move to Supabase Pro.
                  </p>
                )}
              </div>
            </Card>
          </div>

          <AdminFeedbackCard />
          <AdminPaymentsCard />

          <AdminAiCard />

          <AdminLibraryCard />

          <Card>
            <CardTitle>Practices ({data.chambers.length})</CardTitle>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[56rem] text-sm">
                <thead className="text-left text-xs uppercase tracking-wider text-ink-soft">
                  <tr>
                    <th className="py-2 pe-3">Practice</th>
                    <th className="py-2 pe-3">Plan</th>
                    <th className="py-2 pe-3">People</th>
                    <th className="py-2 pe-3">Senior</th>
                    <th className="py-2 pe-3">Cases / clients</th>
                    <th className="py-2 pe-3">Data / files</th>
                    <th className="py-2 pe-3">Last saved</th>
                    <th className="py-2">Last sign-in</th>
                  </tr>
                </thead>
                <tbody>
                  {data.chambers.map((c) => (
                    <tr key={c.id} className="border-t border-line align-top">
                      <td className="py-2 pe-3">
                        <p className="font-medium">{c.name}</p>
                        <p className="text-xs text-ink-soft">since {formatPk(c.createdAt)}</p>
                      </td>
                      <td className="py-2 pe-3">
                        <select
                          aria-label={`Plan for ${c.name}`}
                          className="rounded-md border border-line bg-paper px-2 py-1"
                          value={c.plan}
                          onChange={(e) => void setPlan(c.id, e.target.value as Plan)}
                        >
                          {PLAN_IDS.map((p) => (
                            <option key={p} value={p}>
                              {PLANS[p].name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 pe-3">
                        {c.members} / {c.seats}
                      </td>
                      <td className="py-2 pe-3">
                        {c.seniors.map((s) => (
                          <p key={s.email}>
                            {s.name}{' '}
                            <a href={`mailto:${s.email}`} className="text-xs text-bronze hover:underline">
                              {s.email}
                            </a>
                          </p>
                        ))}
                      </td>
                      <td className="py-2 pe-3">
                        {c.cases} / {c.clients}
                      </td>
                      <td className="py-2 pe-3">
                        {mb(c.dataBytes)} / {c.files} files, {mb(c.fileBytes)}
                      </td>
                      <td className="py-2 pe-3">{ago(c.lastSaved)}</td>
                      <td className="py-2">{ago(c.lastSignIn)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <CardTitle>Latest errors</CardTitle>
            {errors.length === 0 ? (
              <p className="mt-3 text-sm text-ink-soft">No errors reported.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line text-sm">
                {errors.map((e) => (
                  <li key={e.id} className="py-2">
                    <p className="font-medium">{e.message || '(no message)'}</p>
                    <p className="text-xs text-ink-soft">
                      {new Date(e.at).toLocaleString('en-PK')} · {e.page} · {e.signed_in ? 'signed in' : 'signed out'} · {e.release} · {e.agent}
                    </p>
                    {e.stack && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs text-bronze">Stack</summary>
                        <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-cream/70 p-2 text-xs">{e.stack}</pre>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
