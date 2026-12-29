'use client';

import { useEffect, useLayoutEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useLang } from '../../lib/i18n';
import { isActive, NAV, navLabelKey } from './nav';
import { useRole } from './RoleProvider';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Pages that are not in the menu, or share a menu entry with another page. */
const NAMES: Record<string, string> = {
  '/app/account/': 'acct.title',
  '/app/news/': 'news.title',
  '/app/paper-book/': 'nav./app/paper-book/',
  '/app/clients/': 'cases.clients',
  '/app/case/': 'safety.case',
};

/** The name of the page from its address, and the name the page gave itself (a case's title), which wins. */
let fromAddress = '';
let ownName = '';
function apply() {
  // Spaces squeezed as the browser does it: otherwise the title it gives back is never this one, and it is set for ever.
  const name = (ownName || fromAddress).replace(/\s+/g, ' ').trim();
  const title = name ? `${name} · Wakeel Pro` : 'Wakeel Pro';
  if (document.title !== title) document.title = title;
}

/**
 * Names the browser tab after the page ("Diary · Wakeel Pro"), so tabs and history can be told apart and Next.js's own
 * announcer tells a screen reader that the page changed. It reads the title right after the change, so the name comes from
 * the address and not from the page, which may still be loading.
 */
export function PageTitle() {
  const pathname = usePathname() ?? '/app/';
  const { plan } = useRole();
  const { t } = useLang();
  const path = pathname.endsWith('/') ? pathname : `${pathname}/`;
  const nav = NAV.find((n) => isActive(path, n.href));
  const name = NAMES[path] ? t(NAMES[path]) : nav ? t(navLabelKey(nav.href, plan), undefined, nav.label) : '';

  // Next.js puts the site's own title back with every new page. (Before the effect that names the page, to know that title.)
  useIsoLayoutEffect(() => {
    const before = document.title;
    const watch = new MutationObserver(apply);
    watch.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      watch.disconnect();
      document.title = before;
    };
  }, []);

  useIsoLayoutEffect(() => {
    fromAddress = name;
    apply();
  }, [name, path]);
  return null;
}

/** For a page that shows one thing, such as a case: its name in the browser tab, once it is known. */
export function usePageTitle(name: string | undefined) {
  useIsoLayoutEffect(() => {
    if (!name) return;
    ownName = name;
    apply();
    return () => {
      ownName = '';
      apply();
    };
  }, [name]);
}
