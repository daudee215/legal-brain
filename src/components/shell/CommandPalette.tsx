'use client';

import { Command } from 'cmdk';
import { AnimatePresence, motion } from 'framer-motion';
import { Briefcase, FilePen, Moon, ScrollText, Search, Sun, UserRound, UserRoundCog, type LucideIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLang } from '../../lib/i18n';
import { can } from '../../lib/permissions';
import { snapshot } from '../../lib/repo';
import { searchItems } from '../../lib/search';
import { useData } from '../../lib/useData';
import type { Role } from '../../types';
import { DialogFocus } from '../outcome/useDialogFocus';
import { navFor, navLabelKey } from './nav';
import { useRole } from './RoleProvider';
import { useTheme } from './ThemeProvider';

const itemCls =
  'flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-ink data-[selected=true]:bg-bronze/10 data-[selected=true]:text-ink';
const groupCls =
  '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[10.5px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:text-ink-soft';

interface Row {
  key: string;
  icon: LucideIcon;
  text: string;
  /** Shown small at the end of the row. */
  end?: string;
  mono?: boolean;
  /** More words that find it. */
  words?: string;
  href?: string;
  run?: () => void;
}
interface Group {
  heading: string;
  rows: Row[];
  more: number;
}

/** At most this many of each kind are drawn: a practice can have thousands of cases. */
const MOST = 50;

export function CommandPalette({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const router = useRouter();
  const { role, setRole, plan, cloud } = useRole();
  const { resolved, toggle } = useTheme();
  const { t, lang } = useLang();
  const box = useRef<HTMLDivElement>(null);
  const db = useData(() => snapshot(), []);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen(!open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  // Found here and not by the search box's own filter, which first needs a row for everything there is.
  const groups = useMemo((): Group[] => {
    if (!open) return [];
    const find = <T,>(heading: string, all: T[], words: (x: T) => string[], row: (x: T) => Row): Group => {
      const found = searchItems(all, query, words);
      return { heading, rows: found.slice(0, MOST).map(row), more: Math.max(0, found.length - MOST) };
    };
    const actions: Row[] = [
      {
        key: 'theme',
        icon: resolved === 'dark' ? Sun : Moon,
        text: t(resolved === 'dark' ? 'top.toLight' : 'top.toDark'),
        words: 'action toggle theme dark light mode',
        run: toggle,
      },
      // Only a practice kept on this device can be looked at as another role; signed in, the chamber decides the role.
      ...(cloud ? [] : (['senior', 'junior', 'clerk'] as Role[]))
        .filter((r) => r !== role)
        .map((r) => ({ key: r, icon: UserRoundCog, text: t('cmd.previewAs', { role: t(`role.${r}`) }), words: `action preview as ${r} role`, run: () => setRole(r) })),
    ];
    const pages = navFor(role, plan).map((n) => {
      const key = navLabelKey(n.href, plan);
      return { ...n, text: t(key, undefined, n.label), end: t(key.replace('nav', 'hint'), undefined, n.hint) };
    });
    return [
      find(t('cmd.goTo'), pages, (n) => ['page', n.label, n.hint, n.text, n.end], (n) => ({ key: n.href, icon: n.icon, text: n.text, end: n.end, href: n.href })),
      ...(db
        ? [
            find(t('cases.cases'), db.cases, (c) => ['case', c.caseNo, c.title, c.category], (c) => ({ key: c.id, icon: Briefcase, text: c.title, end: c.caseNo, mono: true, href: `/app/case/?id=${c.id}` })),
            find(t('cases.clients'), db.clients, (c) => ['client', c.name, c.city], (c) => ({ key: c.id, icon: UserRound, text: c.name, end: c.city, href: `/app/clients/?id=${c.id}` })),
            find(t('cmd.laws'), db.statutes, (s) => ['law', s.title, String(s.year), s.category], (s) => ({ key: s.id, icon: ScrollText, text: s.title, end: String(s.year), href: `/app/laws/${s.id}/` })),
            ...(can(role, 'drafting')
              ? [find(t('cmd.templates'), db.templates, (x) => ['template', x.title, x.category], (x) => ({ key: x.id, icon: FilePen, text: x.title, href: `/app/drafting/${x.id}/` }))]
              : []),
          ]
        : []),
      find(t('cmd.actions'), actions, (a) => [a.words ?? '', a.text], (a) => a),
    ].filter((g) => g.rows.length);
  }, [open, query, db, role, plan, cloud, resolved, toggle, setRole, t]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
        >
          <button className="absolute inset-0 bg-night/50 backdrop-blur-sm" aria-label={t('cmd.close')} onClick={() => setOpen(false)} />
          <motion.div
            ref={box}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={t('cmd.title')}
            initial={{ opacity: 0, y: -12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-paper shadow-2xl shadow-night/30 outline-none"
          >
            <DialogFocus box={box} onClose={() => setOpen(false)} />
            <Command label={t('top.searchLabel')} loop shouldFilter={false}>
              <div className="flex items-center gap-3 border-b border-line px-4">
                <Search className="h-4 w-4 shrink-0 text-ink-soft" aria-hidden />
                <Command.Input
                  autoFocus
                  value={query}
                  onValueChange={setQuery}
                  placeholder={t('cmd.placeholder')}
                  className="h-14 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none focus-visible:outline-none placeholder:text-ink-soft/70"
                />
                <kbd className="rounded border border-line px-1.5 py-0.5 text-[10px] text-ink-soft">ESC</kbd>
              </div>
              <Command.List className="scrollbar-thin max-h-[60vh] overflow-y-auto p-2">
                <Command.Empty className="px-3 py-10 text-center text-sm text-ink-soft">{t('cmd.none')}</Command.Empty>

                {groups.map((g) => (
                  <Command.Group key={g.heading} heading={g.heading} className={lang === 'ur' ? groupCls : `${groupCls} [&_[cmdk-group-heading]]:tracking-[0.14em]`}>
                    {g.rows.map((r) => {
                      const Icon = r.icon;
                      return (
                        <Command.Item
                          key={r.key}
                          value={`${g.heading} ${r.key}`}
                          onSelect={() => {
                            if (r.href) return go(r.href);
                            r.run?.();
                            setOpen(false);
                          }}
                          className={itemCls}
                        >
                          <Icon className="h-4 w-4 shrink-0 text-bronze" aria-hidden />
                          <span className="min-w-0 flex-1 truncate">{r.text}</span>
                          {r.end && <span className={`shrink-0 text-ink-soft ${r.mono ? 'font-mono text-[11px]' : 'text-xs'}`}>{r.end}</span>}
                        </Command.Item>
                      );
                    })}
                    {g.more > 0 && <p className="px-3 py-2 text-xs text-ink-soft">{t('safety.moreFound', { n: g.more })}</p>}
                  </Command.Group>
                ))}
              </Command.List>
              <div className="flex items-center justify-between border-t border-line px-4 py-2 text-[11px] text-ink-soft">
                <span>
                  <kbd className="rounded border border-line px-1">↑</kbd> <kbd className="rounded border border-line px-1">↓</kbd> {t('cmd.move')} ·{' '}
                  <kbd className="rounded border border-line px-1">↵</kbd> {t('cmd.open')}
                </span>
                <span className="font-serif text-bronze">Wakeel Pro</span>
              </div>
            </Command>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
