import {
  BarChart3,
  BookMarked,
  BookOpen,
  CalendarCheck2,
  Hourglass,
  Settings,
  Smartphone,
  Sparkles,
  Briefcase,
  CalendarDays,
  FilePen,
  FolderLock,
  Gavel,
  LayoutDashboard,
  Library,
  NotebookPen,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { cloudEnabled } from '../../lib/cloud/client';
import { can, type Action } from '../../lib/permissions';
import { TEAM_PAGES, type Plan } from '../../lib/plans';
import type { Role } from '../../types';

export type NavGroup = 'Overview' | 'Practice' | 'Research' | 'Office';
export const NAV_GROUPS: NavGroup[] = ['Overview', 'Practice', 'Research', 'Office'];

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  action?: Action;
  group: NavGroup;
  /** Short hint shown in the command palette. */
  hint: string;
  /** Needs the cloud (a Supabase project configured for this build): hidden in device-only builds. */
  cloudOnly?: boolean;
}

export const NAV: NavItem[] = [
  { href: '/app/', label: 'Dashboard', icon: LayoutDashboard, group: 'Overview', hint: 'Your day at a glance' },
  { href: '/app/today/', label: 'Today', icon: CalendarCheck2, group: 'Overview', hint: 'Briefing, clashes, record outcomes' },
  { href: '/app/insights/', label: 'Practice Insights', icon: BarChart3, group: 'Overview', hint: 'Adjournments, waiting times, cases needing a date' },
  { href: '/app/cases/', label: 'Cases & Clients', icon: Briefcase, group: 'Practice', hint: 'Every matter and client' },
  { href: '/app/cause-list/', label: 'Daily Cause List', icon: CalendarDays, group: 'Practice', hint: 'Today in court' },
  { href: '/app/diary/', label: 'Digital Diary', icon: NotebookPen, group: 'Practice', hint: 'Hearing notes & reminders' },
  { href: '/app/tasks/', label: 'Deadlines & Tasks', icon: Hourglass, group: 'Practice', hint: 'Tasks, limitation countdowns, calculator' },
  { href: '/app/documents/', label: 'Documents', icon: FolderLock, group: 'Practice', hint: 'Secure file storage' },
  { href: '/app/laws/', label: 'Laws & Statutes', icon: BookOpen, group: 'Research', hint: 'Acts, codes, ordinances' },
  { href: '/app/case-law/', label: 'Case Law', icon: Gavel, group: 'Research', hint: 'Judgments & precedents' },
  { href: '/app/precedents/', label: 'Precedents', icon: BookMarked, action: 'precedents', group: 'Research', hint: 'Your citation bank' },
  { href: '/app/library/', label: 'Law Books', icon: Library, action: 'library', group: 'Research', hint: 'Your private library' },
  { href: '/app/assistant/', label: 'AI Assistant', icon: Sparkles, action: 'assistant', group: 'Research', hint: 'Research questions with citations', cloudOnly: true },
  { href: '/app/drafting/', label: 'Legal Drafting', icon: FilePen, action: 'drafting', group: 'Office', hint: 'Petitions & applications' },
  { href: '/app/chamber/', label: 'Chamber', icon: Users, action: 'team.view', group: 'Office', hint: 'Team & roles' },
  { href: '/app/munshi/', label: 'Munshi Mode', icon: Smartphone, group: 'Office', hint: 'Simple Urdu screen for the clerk' },
  { href: '/app/settings/', label: 'Settings', icon: Settings, action: 'studio', group: 'Office', hint: 'Studio, data & backup' },
];

/** The assistant cannot answer yet, so the menu says "soon". Make this false when its AI key is set. */
const ASSISTANT_SOON = true;

/** The translation key for a menu item: a firm's team page is called Firm. */
export function navLabelKey(href: string, plan: Plan): string {
  if (ASSISTANT_SOON && href === '/app/assistant/') return 'nav.assistantSoon';
  return plan === 'firm' && href === '/app/chamber/' ? 'nav.firm' : `nav.${href}`;
}

/** Pages this person sees: their role allows it, solo practices skip the team pages, device-only builds skip cloud pages. */
export function navFor(role: Role, plan: Plan, cloud: boolean = cloudEnabled): NavItem[] {
  return NAV.filter((n) => (!n.action || can(role, n.action)) && !(plan === 'solo' && TEAM_PAGES.includes(n.href)) && (cloud || !n.cloudOnly)).map((n) =>
    plan === 'firm' && n.href === '/app/chamber/' ? { ...n, label: 'Firm', hint: 'Partners, staff & roles' } : n,
  );
}

export function isActive(pathname: string, href: string): boolean {
  const p = pathname.endsWith('/') ? pathname : pathname + '/';
  if (href === '/app/') return p === '/app/';
  return p.startsWith(href) || (href === '/app/cases/' && (p.startsWith('/app/clients/') || p.startsWith('/app/case/')));
}
