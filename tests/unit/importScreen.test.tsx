import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const files = vi.hoisted(() => ({ forget: vi.fn(async () => {}), readable: true }));
vi.mock('../../src/lib/cloud/forgetOnSignOut', async (original) => ({
  ...(await original<object>()),
  filesToKeep: () => (files.readable ? { keep: new Set(), sent: new Set(), sure: true } : null),
  forgetUnlistedFiles: files.forget,
}));
vi.mock('../../src/app/app/settings/CloudCards', () => ({ CloudSignInCard: () => null, CloudSyncCard: () => null }));

import { DataBackup } from '../../src/app/app/settings/DataBackup';
import { addDays, formatPk, todayKey } from '../../src/lib/dates';
import { LanguageProvider } from '../../src/lib/i18n';
import { addCase } from '../../src/lib/mutations';
import { getDb } from '../../src/lib/store';
import { loadSamplePractice } from '../fixtures/samplePractice';

const dmy = (n: number) => addDays(todayKey(), n).split('-').reverse().join('/');

async function choose(csv: string) {
  render(
    <LanguageProvider>
      <DataBackup />
    </LanguageProvider>,
  );
  const f = new File([csv], 'register.csv', { type: 'text/csv' });
  f.text = async () => csv;
  fireEvent.change(await screen.findByLabelText('Choose file'), { target: { files: [f] } });
  await screen.findByText('3. Check before importing');
}
const button = (name: RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });

beforeEach(() => {
  window.localStorage.clear();
  loadSamplePractice({ empty: true });
  files.forget.mockClear();
  files.readable = true;
});

describe('Start fresh', () => {
  async function ask() {
    addCase({ title: 'A v. B', caseNo: '1/2026', category: 'Civil', courtId: 'lhc' });
    render(<LanguageProvider><DataBackup /></LanguageProvider>);
    fireEvent.click(await screen.findByRole('button', { name: /Start fresh/ }));
    return within(await screen.findByRole('alertdialog'));
  }
  const go = (box: Awaited<ReturnType<typeof ask>>) => fireEvent.click(box.getAllByRole('button').at(-1)!);

  it('keeps the uploaded files unless the box is ticked, and says so', async () => {
    const box = await ask();
    expect(box.getByText(/Uploaded files stay on this device too, unless you tick the box/)).toBeInTheDocument();
    expect(box.getByRole('checkbox')).not.toBeChecked();
    go(box);
    await waitFor(() => expect(getDb().cases).toHaveLength(0));
    expect(files.forget).not.toHaveBeenCalled();
  });

  it('deletes them when it is ticked, and a tick does not outlive the dialog', async () => {
    let box = await ask();
    fireEvent.click(box.getByRole('checkbox'));
    fireEvent.click(box.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: /Start fresh/ }));
    box = within(await screen.findByRole('alertdialog'));
    expect(box.getByRole('checkbox')).not.toBeChecked();
    go(box);
    await waitFor(() => expect(getDb().cases).toHaveLength(0));
    expect(files.forget).not.toHaveBeenCalled();

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: /Start fresh/ }));
    box = within(await screen.findByRole('alertdialog'));
    fireEvent.click(box.getByRole('checkbox'));
    go(box);
    expect(files.forget).toHaveBeenCalledTimes(1);
  });

  it('says that they were kept when saved work here cannot be read', async () => {
    files.readable = false;
    const box = await ask();
    fireEvent.click(box.getByRole('checkbox'));
    go(box);
    expect(await screen.findByText(/the uploaded files were not deleted/)).toBeInTheDocument();
    expect(files.forget).not.toHaveBeenCalled();
    expect(getDb().cases).toHaveLength(0);
  });
});

describe('importing a register', () => {
  it('names the rows it leaves out and the filing dates it could not read, before the import and after', async () => {
    await choose('Case Title,Case No,Court,Filing Date\nA v. B,1/2024,LHC,15/03/2024\n,2/2024,LHC,16/03/2024\nC v. D,3/2024,LHC,15/03/2207\n');
    expect(screen.getByLabelText('Filed on')).toHaveValue('3');
    const both = (within_: ReturnType<typeof within>) => {
      expect(within_.getByText('2/2024 · LHC · 16/03/2024')).toBeInTheDocument();
      expect(within_.getByText('C v. D · “15/03/2207”')).toBeInTheDocument();
    };
    both(within(document.body));
    expect(screen.getByText('1 row(s) have no title, so they are not imported:')).toBeInTheDocument();
    fireEvent.click(button(/Import 2 cases/));
    both(within((await screen.findByText('Import complete')).closest<HTMLElement>('[role="status"]')!));
    expect(getDb().cases.map((c) => [c.title, c.filedOnUnknown ?? c.filedOn])).toEqual([['A v. B', '2024-03-15'], ['C v. D', true]]);
  });

  it('shows every next date it could not read before the import, and again after it', async () => {
    const good = Array.from({ length: 8 }, (_, i) => `P${i} v. R${i},LHC,${dmy(20)}`).join('\n');
    await choose(`Case Title,Court,Next Date\n${good}\nLate v. Row,LHC,15-12-2027 to 18-12-2027\nDone v. Row,LHC,Decided\n`);
    expect(screen.getByText(/could not be read in 1 row/)).toBeInTheDocument();
    expect(screen.getByText('Late v. Row · “15-12-2027 to 18-12-2027”')).toBeInTheDocument();
    expect(screen.getByText(/words in place of a next date.*“Decided” \(1\)/)).toBeInTheDocument();
    fireEvent.click(button(/Import 10 cases/));
    const done = (await screen.findByText('Import complete')).closest<HTMLElement>('[role="status"]')!;
    expect(within(done).getByText(/could not be read in 1 row\(s\), so it was not set/)).toBeInTheDocument();
    expect(within(done).getByText('Late v. Row · “15-12-2027 to 18-12-2027”')).toBeInTheDocument();
    expect(getDb().cases).toHaveLength(10);
  });

  it('waits for an answer when the dates do not all fit one order', async () => {
    const y = Number(todayKey().slice(0, 4)) + 1;
    await choose(`Case Title,Next Date\nA v. B,1/15/${y}\nC v. D,15/1/${y}\n`);
    expect(button(/Import 2 cases/)).toBeDisabled();
    fireEvent.change(screen.getByLabelText('How dates are written'), { target: { value: 'mdy' } });
    expect(button(/Import 2 cases/)).toBeEnabled();
    expect(screen.getByText(`C v. D · “15/1/${y}”`)).toBeInTheDocument();
  });

  it('says how the dates are read once the lawyer has overruled the file', async () => {
    const y = Number(todayKey().slice(0, 4)) + 1;
    await choose(`Case Title,Next Date\nA v. B,1/15/${y}\nC v. D,2/5/${y}\n`);
    expect(screen.getByText(/are written month\/day\/year/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('How dates are written'), { target: { value: 'dmy' } });
    expect(screen.queryByText(/are written month\/day\/year/)).toBeNull();
    expect(screen.getByText(/read as day\/month\/year, as you chose/)).toBeInTheDocument();
    expect(screen.getByText(`A v. B · “1/15/${y}”`)).toBeInTheDocument();
  });

  it('says so when no next-date column was chosen, or most of its dates have passed', async () => {
    await choose(`Case Title,Previous Date\nA v. B,${dmy(-20)}\n`);
    expect(screen.getByText(/No column is chosen for “Next hearing”/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Next hearing'), { target: { value: '1' } });
    expect(screen.getByText(/1 of 1 next dates have already passed. Check that “Previous Date”/)).toBeInTheDocument();
  });

  it('lets the lawyer choose the court for a name that was not recognised', async () => {
    await choose('Case Title,Court\nA v. B,Labour Court\nC v. D,Lahore High Court\n');
    expect(screen.getAllByText('Check')).toHaveLength(1);
    fireEvent.change(screen.getByLabelText('Court for Labour Court'), { target: { value: 'pb-lahore' } });
    fireEvent.click(button(/Import 2 cases/));
    await waitFor(() => expect(getDb().cases.map((c) => c.courtId)).toEqual(['pb-lahore', 'lhc']));
  });

  it('a corrected copy of the same file adds nothing twice, and can change the dates', async () => {
    await choose(`Case Title,Case No,Court,Next Date\nA v. B,Suit 5/2026,LHC,${dmy(10)} to ${dmy(12)}\n`);
    fireEvent.click(button(/Import 1 case/));
    await screen.findByText('Import complete');
    const csv = `Case Title,Case No,Court,Next Date\nA v. B,Suit 5/2026,LHC,${dmy(12)}\n`;
    const f = new File([csv], 'register.csv', { type: 'text/csv' });
    f.text = async () => csv;
    fireEvent.change(screen.getByLabelText('Choose file'), { target: { files: [f] } });
    expect(await screen.findByText(`A v. B · Suit 5/2026 · next hearing now no date, in the file ${formatPk(addDays(todayKey(), 12))}`)).toBeInTheDocument();
    expect(button(/Import 0 cases/)).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/Change the next hearing of 1 case/));
    fireEvent.click(button(/Change 1 date/));
    await waitFor(() => expect(getDb().cases[0].nextHearing).toContain(addDays(todayKey(), 12)));
    expect(getDb().cases).toHaveLength(1);
  });
});
