/** The notice that names the cases a person has to look at after two people changed them. */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CaseNote } from '../../src/lib/cloud/sync';

const cloud = vi.hoisted(() => ({ cases: [] as unknown[], dismissed: [] as string[] }));
vi.mock('../../src/components/shell/CloudProvider', () => ({ useCloud: () => ({ view: 'on', sync: { status: 'saving', chamberId: 'c1', undone: [], cases: cloud.cases }, removedFrom: '', seenRemoved: () => {} }) }));
vi.mock('../../src/lib/cloud/sync', async (orig) => ({ ...(await orig<object>()), dismissCaseNotes: (why: string) => void cloud.dismissed.push(why) }));
import { DeviceBanner } from '../../src/components/shell/DeviceBanner';
import { LanguageProvider } from '../../src/lib/i18n';

const show = (cases: CaseNote[], lang: 'en' | 'ur' = 'en') => {
  cloud.cases = cases;
  return render(
    <LanguageProvider initialLang={lang}>
      <DeviceBanner />
    </LanguageProvider>,
  );
};
afterEach(() => void (cloud.dismissed = []));

describe('cases to look at', () => {
  it('names the case, both dates and which one is kept, with a link to check it', () => {
    show([{ id: 'A', title: 'Khan v. State', why: 'dates', kept: '2027-01-05', other: '2027-01-15' }, { id: 'B', title: 'Ali v. Bilal', why: 'dates', kept: '2027-02-01', other: '' }]);
    const note = screen.getByRole('alert');
    expect(note).toHaveTextContent('Khan v. State (5 Jan 2027 is kept, the other was 15 Jan 2027)');
    expect(note).toHaveTextContent('Ali v. Bilal (1 Feb 2027 is kept, the other entry had no next date)');
    expect(screen.getByRole('link', { name: 'Khan v. State' }).getAttribute('href')).toMatch(/^\/app\/case\/?\?id=A$/);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(cloud.dismissed).toEqual(['dates']);
  });
  it('a case that is gone is named without a link, apart from one the role may not edit', () => {
    show([{ id: 'A', title: 'Khan v. State', why: 'gone' }, { id: 'B', title: 'Ali v. Bilal', why: 'role' }]);
    const [gone, role] = screen.getAllByRole('alert');
    expect(gone).toHaveTextContent(/Khan v\. State.*deleted or made private/);
    expect(role).toHaveTextContent(/your role.*Ali v\. Bilal/);
    expect(screen.queryByRole('link', { name: 'Khan v. State' })).toBeNull();
  });
  it('speaks Urdu, and says nothing when there is nothing to say', () => {
    const { unmount } = show([{ id: 'A', title: 'Khan v. State', why: 'dates', kept: '2027-01-05', other: '2027-01-15' }], 'ur');
    expect(screen.getByRole('alert').textContent).toMatch(/مختلف اگلی تاریخیں/);
    unmount();
    show([]);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
