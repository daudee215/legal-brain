'use client';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { dismissUndone } from '../../lib/cloud/sync';
import { LanguageProvider, useLang, type Lang } from '../../lib/i18n';
import { DICT, type Entry } from '../../lib/i18n-dict';
import type { Role } from '../../types';
import { DialogFocus } from '../outcome/useDialogFocus';
import { Loading } from '../ui/Loading';
import { AppLock } from './AppLock';
import { CloudProvider, useCloud } from './CloudProvider';
import { ChamberSetup, Unreachable } from './CloudGate';
import { CommandPalette } from './CommandPalette';
import { DeviceBanner } from './DeviceBanner';
import { MfaGate } from './MfaChallenge';
import { MobileTabBar } from './MobileTabBar';
import { PageTitle } from './PageTitle';
import { RemindersStopped } from './RemindersStopped';
import { RoleProvider, useRole } from './RoleProvider';
import { Sidebar } from './Sidebar';
import { ThemeProvider } from './ThemeProvider';
import { Topbar } from './Topbar';

const COLLAPSE_KEY = 'lb.sidebar';

function MobileRoleSwitch() {
  const { role, setRole } = useRole();
  const { t } = useLang();
  return (
    <label className="flex items-center justify-between gap-2 border-t border-white/10 bg-night px-5 py-3 text-xs text-ivory/70">
      {t('top.previewAs')}
      <select
        value={role}
        onChange={(e) => setRole(e.target.value as Role)}
        className="rounded-md bg-white/10 px-2 py-1 text-sm text-ivory"
        aria-label="Preview as (mobile)"
      >
        {(['senior', 'junior', 'clerk'] as Role[]).map((r) => (
          <option key={r} value={r} className="text-ink">
            {t(`role.${r}`)}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Shown when the server rules said a change was not allowed for this person's role, so it was undone. In both languages:
 * the clerk is the likeliest to see it, and Munshi Mode is in Urdu even where the app is in English.
 */
function UndoneNotice() {
  const { sync } = useCloud();
  const { t, lang } = useLang();
  if (!sync.undone.length) return null;
  const say = (l: Lang) => {
    const text = (key: string) => (DICT as Record<string, Entry | undefined>)[key]?.[l];
    const [before, after] = text('safety.undone')!.split('{parts}');
    return (
      <p key={l} lang={l} dir={l === 'ur' ? 'rtl' : 'ltr'} className={l === 'ur' ? 'urdu' : undefined}>
        {before}
        <strong>{sync.undone.map((k) => text(`studio.nounp.${k}`) ?? k).join(l === 'ur' ? '، ' : ', ')}</strong>
        {after}
      </p>
    );
  };
  return (
    <div role="alert" className="flex items-start gap-3 border-b border-bronze/30 bg-bronze/10 px-4 py-2.5 text-sm">
      <div className="min-w-0 flex-1 space-y-1">{lang === 'ur' ? [say('ur'), say('en')] : [say('en'), say('ur')]}</div>
      <button className="shrink-0 font-medium text-bronze hover:underline" onClick={dismissUndone}>
        {t('safety.dismiss')}
      </button>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const [palette, setPalette] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();
  const reduce = useReducedMotion();
  const { ready, cloud } = useRole();
  const { view } = useCloud();
  const { t, dir } = useLang();
  const off = dir === 'rtl' ? '100%' : '-100%';
  // Someone without a chamber must still reach their account, to delete it (docs/play-store.md gives this address).
  const account = pathname?.startsWith('/app/account');

  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === '1');
    } catch {
      /* ignore */
    }
  }, []);
  const toggleCollapse = () => {
    setCollapsed((c) => {
      try {
        window.localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      } catch {
        /* ignore */
      }
      return !c;
    });
  };

  // Render the app only in the browser, once the role is known: the site is a static
  // export, so anything date-relative or role-gated must not be baked into the HTML.
  if (!ready) {
    return (
      <div className="min-h-dvh bg-cream lg:grid lg:grid-cols-[260px_1fr]">
        <aside className="hidden bg-night lg:block" />
        <main className="mx-auto w-full max-w-7xl px-4 py-6 lg:px-8 lg:py-8">
          <Loading />
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh bg-cream text-ink">
      <PageTitle />
      <a
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-night focus:px-4 focus:py-3 focus:text-sm focus:font-medium focus:text-ivory"
      >
        {t('safety.skip')}
      </a>
      <motion.aside
        className="sticky top-0 hidden h-dvh shrink-0 lg:block"
        animate={{ width: collapsed ? 76 : 260 }}
        initial={false}
        transition={{ type: 'spring', stiffness: 380, damping: 38 }}
      >
        <Sidebar collapsed={collapsed} onToggleCollapse={toggleCollapse} />
      </motion.aside>

      <AnimatePresence>
        {open && (
          <motion.div
            ref={menu}
            tabIndex={-1}
            className="fixed inset-0 z-40 outline-none lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label={t('shell.menu')}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <DialogFocus box={menu} onClose={() => setOpen(false)} />
            <button className="absolute inset-0 bg-night/50 backdrop-blur-sm" aria-label={t('shell.closeMenu')} onClick={() => setOpen(false)} />
            <motion.div
              className="absolute inset-y-0 start-0 flex w-72 max-w-[85vw] flex-col shadow-2xl"
              initial={{ x: off }}
              animate={{ x: 0 }}
              exit={{ x: off }}
              transition={{ type: 'spring', stiffness: 380, damping: 40 }}
            >
              <button
                onClick={() => setOpen(false)}
                className="absolute end-3 top-4 z-10 rounded-md p-1.5 text-ivory/80 hover:bg-white/10"
                aria-label={t('shell.closeMenu')}
              >
                <X className="h-5 w-5" />
              </button>
              <div className="min-h-0 flex-1">
                <Sidebar onNavigate={() => setOpen(false)} layoutKey="drawer" />
              </div>
              {!cloud && <MobileRoleSwitch />}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        <Topbar onMenu={() => setOpen(true)} onSearch={() => setPalette(true)} />
        <DeviceBanner />
        <UndoneNotice />
        <RemindersStopped />
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-5 outline-none lg:px-8 lg:py-8">
          <motion.div
            key={pathname}
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          >
            {view === 'choose' && !account ? (
              <>
                <ChamberSetup />
                <p className="mt-6 text-center text-sm">
                  <Link href="/app/account/" className="inline-flex min-h-11 items-center font-medium text-bronze hover:underline">
                    {t('acct.menu')}
                  </Link>
                </p>
              </>
            ) : view === 'unreachable' ? (
              <Unreachable />
            ) : (
              children
            )}
          </motion.div>
        </main>
      </div>
      <MobileTabBar onMenu={() => setOpen(true)} />
      <CommandPalette open={palette} setOpen={setPalette} />
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <CloudProvider>
        <RoleProvider>
          <LanguageProvider>
            <MfaGate>
              <AppLock>
                <Shell>{children}</Shell>
              </AppLock>
            </MfaGate>
          </LanguageProvider>
        </RoleProvider>
      </CloudProvider>
    </ThemeProvider>
  );
}
