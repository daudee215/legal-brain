import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', async (original) => ({ ...(await original<object>()), useRouter: () => ({ push: () => {} }) }));
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: 'senior', plan: 'chamber', cloud: false, member: { id: 'm1', name: 'Adv. Test', role: 'senior' } }),
}));

import { DraftEditor } from '../../src/app/app/drafting/[id]/DraftEditor';
import { TemplateBuilder } from '../../src/components/drafting/TemplateBuilder';
import { keysToForget } from '../../src/lib/cloud/forgetOnSignOut';
import { LanguageProvider } from '../../src/lib/i18n';
import { enterCloud, getDb, leaveCloud } from '../../src/lib/store';
import type { Case, DraftTemplate } from '../../src/types';
import { buildSamplePractice, savedSamplePractice } from '../fixtures/samplePractice';

/** The sample practice with one case, changed as given, as this device's saved practice. */
function practice(change: Partial<Case> = {}, clientName = 'Muhammad Usman') {
  const db = buildSamplePractice();
  const k1 = db.cases.find((c) => c.id === 'k1')!;
  db.cases = [{ ...k1, ...change }];
  db.clients = db.clients.map((c) => (c.id === k1.clientId ? { ...c, name: clientName } : c));
  window.localStorage.setItem('lb.db.v1', savedSamplePractice(db));
  return db;
}
const paper = () => screen.getByTestId('draft-paper').textContent ?? '';
/** Open a template and fill it from the one case. */
async function fill(template: string) {
  render(<DraftEditor id={template} />);
  fireEvent.change(await screen.findByLabelText('Fill from a case'), { target: { value: 'k1' } });
  return paper();
}

beforeEach(() => {
  window.localStorage.clear();
  practice();
});
afterEach(cleanup);

describe('Fill from a case', () => {
  it('splits a title written with vs', async () => {
    practice({ title: 'Muhammad Usman vs The State' });
    expect(await fill('t-bail')).toContain('Muhammad Usman  ......... Petitioner');
  });
  it('puts the accused, not the State, in an acquittal application', async () => {
    practice({ title: 'The State v. Muhammad Usman' });
    expect(await fill('t-acquittal')).toContain('The State  VERSUS  Muhammad Usman');
  });
  it('names the High Court properly in a civil appeal', async () => {
    expect(await fill('t-civil-appeal-96')).toMatch(/^IN THE LAHORE HIGH COURT\n/);
  });
  it('prints a date the way pleadings do', async () => {
    render(<DraftEditor id="t-khula" />);
    fireEvent.change(await screen.findByLabelText('Date of Nikah'), { target: { value: '2020-03-01' } });
    expect(paper()).toContain('were married on 01.03.2020 against');
  });
  it('tells two cases with the same title apart', async () => {
    const db = buildSamplePractice();
    db.cases = [
      { ...db.cases[0], id: 'a', title: 'Muhammad Aslam v. The State', caseNo: 'Crl. Misc. 1/2026' },
      { ...db.cases[0], id: 'b', title: 'Muhammad Aslam v. The State', caseNo: '', fileNo: '2026/014' },
    ];
    window.localStorage.setItem('lb.db.v1', savedSamplePractice(db));
    render(<DraftEditor id="t-bail" />);
    const options = [...(await screen.findByLabelText<HTMLSelectElement>('Fill from a case')).options].map((o) => o.textContent);
    expect(options.slice(1)).toEqual(['Muhammad Aslam v. The State (Crl. Misc. 1/2026)', 'Muhammad Aslam v. The State (2026/014)']);
  });
});

it('the way back is in Urdu when the app is', async () => {
  window.localStorage.setItem('lb.lang', 'ur');
  render(<LanguageProvider><DraftEditor id="t-bail" /></LanguageProvider>);
  expect((await screen.findByRole('link', { name: 'تمام ٹیمپلیٹس' })).getAttribute('href')).toContain('/app/drafting');
});

describe('What is typed is kept', () => {
  const grounds = () => screen.findByLabelText<HTMLTextAreaElement>('Grounds');

  it('comes back after the page was closed, says so, and can be cleared', async () => {
    render(<DraftEditor id="t-bail" />);
    fireEvent.change(await grounds(), { target: { value: 'No recovery from the petitioner.' } });
    expect(screen.getByText('Kept on this device as you type.')).toBeTruthy();
    cleanup(); // the app lock, a reload or another page does the same

    render(<DraftEditor id="t-bail" />);
    expect((await grounds()).value).toBe('No recovery from the petitioner.');
    expect(screen.getByText(/Your unfinished draft of .+ is back\. Check that it is for the right client/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear and start again' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear and start again' }).at(-1)!);
    expect((await grounds()).value).toBe('');
    expect(screen.queryByText(/is back\./)).toBeNull();
    cleanup();

    render(<DraftEditor id="t-bail" />);
    expect((await grounds()).value).toBe('');
  });
  it('stays with its own template', async () => {
    render(<DraftEditor id="t-bail" />);
    fireEvent.change(await grounds(), { target: { value: 'No recovery.' } });
    cleanup();
    render(<DraftEditor id="t-writ" />);
    expect((await grounds()).value).toBe('');
  });
  it('in a chamber it is kept for the signed-in person only, and signing out removes it', async () => {
    const db = buildSamplePractice();
    enterCloud({ ...db, me: db.chamber.members[0] }, () => {});
    try {
      render(<DraftEditor id="t-bail" />);
      fireEvent.change(await grounds(), { target: { value: 'No recovery.' } });
      cleanup();
      const kept = Object.keys(window.localStorage).filter((k) => window.localStorage.getItem(k)!.includes('No recovery.'));
      expect(kept).toHaveLength(1);
      expect(`${kept[0]}.`).toContain(`.${db.chamber.members[0].id}.`);
      expect(keysToForget(kept, () => true)).toEqual(kept);
      enterCloud({ ...db, me: db.chamber.members[1] }, () => {});
      render(<DraftEditor id="t-bail" />);
      expect((await grounds()).value).toBe('');
    } finally {
      cleanup();
      leaveCloud();
    }
  });
  it("signing out of a chamber leaves the drafts of this device's own practice", async () => {
    render(<DraftEditor id="t-bail" />);
    fireEvent.change(await grounds(), { target: { value: 'No recovery.' } });
    const kept = Object.keys(window.localStorage).filter((k) => window.localStorage.getItem(k)!.includes('No recovery.'));
    expect(kept).toHaveLength(1);
    expect(keysToForget(kept, () => false)).toEqual([]);
  });
  it('warns when this device has no room to keep it', async () => {
    render(<DraftEditor id="t-bail" />);
    const box = await grounds();
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    fireEvent.change(box, { target: { value: 'No recovery.' } });
    full.mockRestore();
    expect(screen.getByText(/no room to keep what you type/)).toBeTruthy();
  });
});

describe('Upload your template', () => {
  const mine: DraftTemplate = { id: 'tpl1', title: 'My notice', category: 'Civil', court: 'Any', fields: [{ key: 'name', label: 'Name', type: 'text' }], body: 'To {{name}}', updatedAt: '2026-01-01T00:00:00.000Z' };
  const build = (editId?: string, own: DraftTemplate[] = [mine]) => render(<TemplateBuilder editId={editId} userTemplates={own} builtinIds={[]} />);

  it('keeps the checked fields until the template is saved', async () => {
    build();
    fireEvent.change(screen.getByLabelText('Or paste the draft text'), { target: { value: 'Affidavit of [Name of deponent].' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use this text' }));
    fireEvent.change(screen.getByLabelText('Name of field 1'), { target: { value: 'Deponent' } });
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Affidavit of facts' } });
    cleanup();

    build();
    expect(screen.getByLabelText<HTMLInputElement>('Name of field 1').value).toBe('Deponent');
    expect(screen.getByLabelText<HTMLInputElement>('Title').value).toBe('Affidavit of facts');
    expect(screen.getByText(/Your unsaved work of .+ is back\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save template' }));
    cleanup();

    build();
    expect(screen.queryByLabelText('Name of field 1')).toBeNull();
    expect(screen.queryByText(/is back\./)).toBeNull();
  });
  it('keeps changes to a saved template, but not past a newer save of it, and Cancel drops them', async () => {
    const change = () => fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Changed' } });
    const title = () => screen.getByLabelText<HTMLInputElement>('Title').value;
    build('tpl1');
    change();
    cleanup();
    build('tpl1');
    expect(title()).toBe('Changed');
    cleanup();
    build('tpl1', [{ ...mine, title: 'Saved elsewhere', updatedAt: '2099-01-01T00:00:00.000Z' }]);
    expect(title()).toBe('Saved elsewhere');
    change();
    fireEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    cleanup();
    build('tpl1');
    expect(title()).toBe('My notice');
  });
  it('saves kept work as a new template when the one it changed has been deleted', async () => {
    const work = { review: { body: 'To {{name}}', fields: mine.fields }, meta: { title: 'Kept notice', category: 'Civil', court: 'Any' }, shared: true, paste: '', savedId: 'gone' };
    window.localStorage.setItem('lb.draft.v1.local.template.new', JSON.stringify({ at: '2026-12-01T00:00:00.000Z', v: work }));
    build();
    fireEvent.click(screen.getByRole('button', { name: 'Save template' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(getDb().userTemplates?.map((t) => t.title)).toContain('Kept notice');
  });
  it('can go back to the start', async () => {
    build('tpl1');
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Changed' } });
    cleanup();
    build('tpl1');
    fireEvent.click(screen.getByRole('button', { name: 'Clear and start again' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear and start again' }).at(-1)!);
    expect(screen.getByLabelText<HTMLInputElement>('Title').value).toBe('My notice');
  });
});
