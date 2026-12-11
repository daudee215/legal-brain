"use client";

import { BellRing, BellOff, Loader2, Send, Smartphone } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { friendlyError } from "../../lib/cloud/client";
import { useLang } from "../../lib/i18n";
import {
  currentSubscription,
  DEFAULT_PREFS,
  disablePush,
  enablePush,
  EVENING_HOURS,
  MORNING_HOURS,
  pushSupport,
  savedPrefs,
  sendTestPush,
  updatePush,
  type PushSupport,
} from "../../lib/push";
import { useCloud } from "../shell/CloudProvider";
import { Badge, btn, Card, CardTitle, inputCls } from "../ui";

/** The server side (supabase/push.sql, the push-reminders function) is not there yet. */
function notReady(e: unknown): boolean {
  const m = (e as { message?: string })?.message ?? String(e);
  return /push_register|push_subscriptions|schema cache|Could not find the function|not set up|FunctionsHttpError|404/i.test(
    m,
  );
}

/** "8 pm" / "رات 8 بجے". */
export function hourLabel(
  h: number,
  t: (k: string, v?: Record<string, string | number>) => string,
): string {
  const h12 = h % 12 || 12;
  return t(h < 12 ? "push.am" : h < 19 ? "push.pm" : "push.night", { h: h12 });
}

/** Switch hearing reminders on or off for this phone, choose the hours, and send a test. */
export function PhoneReminders() {
  const { t, lang } = useLang();
  const { view } = useCloud();
  const signedIn = view === "on";
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [on, setOn] = useState(false);
  const [evening, setEvening] = useState(DEFAULT_PREFS.evening);
  const [morning, setMorning] = useState(DEFAULT_PREFS.morning);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(
    null,
  );

  useEffect(() => {
    setSupport(pushSupport());
    if (!signedIn) return;
    let alive = true;
    savedPrefs()
      .then((p) => {
        if (!alive || !p) return;
        setOn(true);
        setEvening(p.evening);
        setMorning(p.morning);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [signedIn]);

  const fail = (e: unknown) => {
    const m = (e as Error)?.message;
    if (m === "denied") setMsg({ tone: "bad", text: t("push.denied") });
    else if (notReady(e)) setMsg({ tone: "bad", text: t("push.notReady") });
    else
      setMsg({
        tone: "bad",
        text: t("push.failed", { error: friendlyError(e) }),
      });
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try {
      await work();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
      setSupport(pushSupport());
    }
  };

  const turnOn = () =>
    run(async () => {
      try {
        await enablePush({ lang, evening, morning });
      } catch (e) {
        // Keep the phone and the server in step: no subscription without a saved row.
        if ((e as Error)?.message !== "denied")
          await disablePush().catch(() => undefined);
        throw e;
      }
      setOn(true);
      setMsg({ tone: "ok", text: t("push.enabled") });
    });

  const turnOff = () =>
    run(async () => {
      await disablePush();
      setOn(false);
      setMsg({ tone: "ok", text: t("push.disabled") });
    });

  const change = (next: { evening?: number; morning?: number }) => {
    const e = next.evening ?? evening;
    const m = next.morning ?? morning;
    setEvening(e);
    setMorning(m);
    if (on)
      void run(async () => {
        await updatePush({ lang, evening: e, morning: m });
        setMsg({ tone: "ok", text: t("push.saved") });
      });
  };

  const test = () =>
    run(async () => {
      const n = await sendTestPush();
      setMsg(
        n > 0
          ? { tone: "ok", text: t("push.testSent") }
          : { tone: "bad", text: t("push.testNone") },
      );
    });

  const hourSelect = (
    label: string,
    value: number,
    hours: number[],
    onPick: (h: number) => void,
  ) => (
    <label className="text-xs text-ink-soft">
      {label}
      <select
        className={`${inputCls} mt-1`}
        value={value}
        disabled={busy}
        onChange={(e) => onPick(Number(e.target.value))}
      >
        {hours.map((h) => (
          <option key={h} value={h}>
            {hourLabel(h, t)}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section id="reminders" className="scroll-mt-24">
      <Card>
        <CardTitle
          action={on ? <Badge tone="ok">{t("push.isOn")}</Badge> : undefined}
        >
          <span className="inline-flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-bronze" aria-hidden />{" "}
            {t("push.title")}
          </span>
        </CardTitle>
        <p className="text-sm text-ink-soft">{t("push.intro")}</p>

        {!signedIn ? (
          <p className="mt-3 text-sm">
            <Link
              href="/login/"
              className="font-medium text-bronze hover:underline"
            >
              {t("push.signIn")}
            </Link>
          </p>
        ) : support === "ios-home-screen" ? (
          <p className="mt-3 rounded-lg bg-cream px-3 py-2 text-sm">
            {t("push.ios")}
          </p>
        ) : support === "unsupported" ? (
          <p className="mt-3 rounded-lg bg-cream px-3 py-2 text-sm">
            {t("push.unsupported")}
          </p>
        ) : support === "blocked" && !on ? (
          <p className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
            {t("push.blocked")}
          </p>
        ) : support ? (
          <>
            <div className="mt-4 grid max-w-md grid-cols-2 gap-3">
              {hourSelect(t("push.evening"), evening, EVENING_HOURS, (h) =>
                change({ evening: h }),
              )}
              {hourSelect(t("push.morning"), morning, MORNING_HOURS, (h) =>
                change({ morning: h }),
              )}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {on ? (
                <>
                  <button
                    type="button"
                    className={btn.primary}
                    disabled={busy}
                    onClick={test}
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    ) : (
                      <Send className="h-4 w-4" aria-hidden />
                    )}{" "}
                    {t("push.test")}
                  </button>
                  <button
                    type="button"
                    className={btn.ghost}
                    disabled={busy}
                    onClick={turnOff}
                  >
                    <BellOff className="h-4 w-4" aria-hidden /> {t("push.off")}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={btn.bronze}
                  disabled={busy}
                  onClick={turnOn}
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  ) : (
                    <BellRing className="h-4 w-4" aria-hidden />
                  )}{" "}
                  {busy ? t("push.turningOn") : t("push.on")}
                </button>
              )}
            </div>
            <p className="mt-2 text-xs text-ink-soft">
              {t("push.otherPhones")}
            </p>
          </>
        ) : null}

        {msg && (
          <p
            role="status"
            className={`mt-3 rounded-lg px-3 py-2 text-sm ${msg.tone === "ok" ? "bg-ok/10 text-ok" : "bg-danger/10 text-danger"}`}
          >
            {msg.text}
          </p>
        )}
      </Card>
    </section>
  );
}

const NUDGE_HIDDEN = "lb.push.nudge.hidden";

/** A one-line invitation on Today, for signed-in people whose phone could get reminders but does not yet. */
export function RemindersNudge() {
  const { t } = useLang();
  const { view } = useCloud();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (view !== "on") return;
    let alive = true;
    try {
      if (window.localStorage.getItem(NUDGE_HIDDEN)) return;
    } catch {
      return;
    }
    const s = pushSupport();
    if (s !== "ok" && s !== "ios-home-screen") return;
    currentSubscription()
      .then((sub) => alive && setShow(!sub))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [view]);

  if (!show) return null;
  const hide = () => {
    setShow(false);
    try {
      window.localStorage.setItem(NUDGE_HIDDEN, "1");
    } catch {
      /* ignore */
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-bronze/30 bg-bronze/10 px-4 py-3 text-sm">
      <BellRing className="h-5 w-5 shrink-0 text-bronze" aria-hidden />
      <p className="min-w-0 flex-1">{t("push.nudge")}</p>
      <Link href="/app/account/#reminders" className={btn.bronze}>
        {t("push.nudgeGo")}
      </Link>
      <button
        type="button"
        className="text-ink-soft hover:text-ink"
        onClick={hide}
      >
        {t("push.nudgeHide")}
      </button>
    </div>
  );
}
