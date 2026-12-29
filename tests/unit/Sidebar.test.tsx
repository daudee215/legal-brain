import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RoleProvider } from '../../src/components/shell/RoleProvider';
import { Sidebar } from '../../src/components/shell/Sidebar';
import { NAV, navFor, navLabelKey } from '../../src/components/shell/nav';
import { DICT } from '../../src/lib/i18n-dict';

vi.mock('next/navigation', () => ({ usePathname: () => '/app/' }));

describe('Sidebar', () => {
  it('shows every nav item to a senior (cloud-only pages only when the cloud is configured)', () => {
    render(
      <RoleProvider initialRole="senior">
        <Sidebar />
      </RoleProvider>,
    );
    expect(NAV).toHaveLength(17);
    // The unit-test build has no Supabase project, so the AI Assistant is hidden.
    for (const n of NAV.filter((x) => !x.cloudOnly)) expect(screen.getByText(n.label)).toBeInTheDocument();
    expect(screen.queryByText('AI Assistant')).toBeNull();
  });
  it('lists the AI Assistant only when the cloud is on, and not for a clerk', () => {
    expect(navFor('senior', 'chamber', true).map((n) => n.href)).toContain('/app/assistant/');
    expect(navFor('senior', 'solo', true).map((n) => n.href)).toContain('/app/assistant/');
    expect(navFor('senior', 'chamber', false).map((n) => n.href)).not.toContain('/app/assistant/');
    expect(navFor('clerk', 'chamber', true).map((n) => n.href)).not.toContain('/app/assistant/');
  });
  it('says the AI Assistant is not there yet, in both languages', () => {
    expect(DICT[navLabelKey('/app/assistant/', 'solo') as keyof typeof DICT]).toEqual({ en: 'AI Assistant (soon)', ur: 'اے آئی معاون (جلد)' });
    expect(navLabelKey('/app/case-law/', 'solo')).toBe('nav./app/case-law/');
  });
  it('hides Legal Drafting from a clerk', () => {
    render(
      <RoleProvider initialRole="clerk">
        <Sidebar />
      </RoleProvider>,
    );
    expect(screen.queryByText('Legal Drafting')).toBeNull();
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
  });
  it('hides Chamber, Chamber Studio, Data & Backup and Precedents from a clerk', () => {
    render(
      <RoleProvider initialRole="clerk">
        <Sidebar />
      </RoleProvider>,
    );
    for (const label of ['Chamber', 'Chamber Studio', 'Data & Backup', 'Precedents']) expect(screen.queryByText(label)).toBeNull();
    expect(screen.getByText('Documents')).toBeInTheDocument();
  });
});
