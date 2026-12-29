'use client';

import { Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { adminAiUsage, adminGrantAiCredits, type AdminAiUsage } from '../../lib/cloud/admin';
import { friendlyError } from '../../lib/cloud/client';
import { useLang } from '../../lib/i18n';
import { btn, Card, CardTitle, inputCls } from '../ui';

/** Operator panel: AI usage this month (counts only, never questions) and bonus credits by email. */
export function AdminAiCard() {
  const { t } = useLang();
  const [usage, setUsage] = useState<AdminAiUsage | null>(null);
  const [missing, setMissing] = useState(false);
  const [email, setEmail] = useState('');
  const [amount, setAmount] = useState('20');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  /** also set at once, so two presses in the same moment cannot both go out */
  const giving = useRef(false);

  const load = useCallback(() => {
    adminAiUsage()
      .then((u) => {
        setUsage(u);
        setMissing(false);
      })
      .catch(() => setMissing(true));
  }, []);
  useEffect(load, [load]);

  const give = async (e: React.FormEvent) => {
    e.preventDefault();
    if (giving.current) return;
    giving.current = true;
    setBusy(true);
    setMsg('');
    setErr('');
    try {
      const r = await adminGrantAiCredits(email.trim(), Number(amount));
      setMsg(t('admin.ai.granted', { email: r.email, n: r.bonus }));
      setEmail('');
      load();
    } catch (x) {
      setErr(friendlyError(x));
    } finally {
      giving.current = false;
      setBusy(false);
    }
  };

  const n = (v: number) => Number(v).toLocaleString('en-PK');
  return (
    <Card>
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-bronze" aria-hidden /> {t('admin.ai.title')}
        </span>
      </CardTitle>
      {missing ? (
        <p className="mt-3 text-sm text-ink-soft">{t('admin.ai.notSetUp')}</p>
      ) : usage ? (
        <>
          <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
            {(
              [
                ['admin.ai.questions', n(usage.questions)],
                ['admin.ai.cached', n(usage.cached)],
                ['admin.ai.credits', n(usage.credits)],
                ['admin.ai.people', n(usage.people)],
                ['admin.ai.tokens', `${n(usage.tokens_in)} / ${n(usage.tokens_out)}`],
              ] as const
            ).map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-ink-soft">{t(k)}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-ink-soft">{t('admin.ai.note')}</p>
        </>
      ) : null}
      <form onSubmit={(e) => void give(e)} className="mt-4 flex flex-wrap items-end gap-2">
        <label className="min-w-[14rem] flex-1 text-sm">
          <span className="mb-1 block">{t('admin.ai.email')}</span>
          <input type="email" required className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="w-28 text-sm">
          <span className="mb-1 block">{t('admin.ai.amount')}</span>
          <input type="number" min={1} max={10000} required className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <button type="submit" className={btn.primary} disabled={busy}>
          {t(busy ? 'admin.ai.granting' : 'admin.ai.grant')}
        </button>
      </form>
      {msg && (
        <p role="status" className="mt-2 text-sm text-ok">
          {msg}
        </p>
      )}
      {err && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {err}
        </p>
      )}
    </Card>
  );
}
