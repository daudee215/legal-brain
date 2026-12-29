import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/components/shell/RoleProvider', () => ({ useRole: () => ({ role: 'senior', plan: 'solo', cloud: false }) }));

import { CourtFeeCalculator } from '../../src/components/deadlines/CourtFeeCalculator';
import { DeadlineForm, DeadlinesForCase } from '../../src/components/deadlines/DeadlinesForCase';
import { LimitationCalculator } from '../../src/components/deadlines/LimitationCalculator';
import { addDays, setScreenDateLang, todayKey, weekday } from '../../src/lib/dates';
import { addDeadline, updateDeadline } from '../../src/lib/deadlines';
import { LanguageProvider } from '../../src/lib/i18n';
import { getDb } from '../../src/lib/store';
import { loadSamplePractice } from '../fixtures/samplePractice';

const start = (remedyId: string, over: Partial<Parameters<typeof addDeadline>[0]> = {}) => addDeadline({ caseId: 'k1', remedyId, orderDate: '2026-12-01', ...over });
const noop = () => {};

beforeEach(() => {
  window.localStorage.clear();
  loadSamplePractice({ empty: true });
  setScreenDateLang('en');
});

describe('the "Copy dates" panel', () => {
  it('opens with the dates saved now, not those from when the card first appeared', async () => {
    const d = start('appeal-dc-decree', { copyAppliedOn: '2026-12-02', copyReadyOn: '2026-12-22' });
    render(<DeadlinesForCase caseId="k1" />);
    await screen.findByText('20 Jan 2027');
    updateDeadline(d.id, { copyReadyOn: '2026-12-07' }); // corrected with Edit, or by a colleague
    await screen.findByText('5 Jan 2027');

    fireEvent.click(screen.getByRole('button', { name: /Copy dates/ }));
    expect(screen.getByLabelText('Certified copy ready on')).toHaveValue('2026-12-07');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(getDb().deadlines[0].copyReadyOn).toBe('2026-12-07');
    await screen.findByText('5 Jan 2027');

    // Dates typed and then cancelled do not come back as if they were saved.
    fireEvent.click(screen.getByRole('button', { name: /Copy dates/ }));
    fireEvent.change(screen.getByLabelText('Certified copy ready on'), { target: { value: '2026-12-30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: /Copy dates/ }));
    expect(screen.getByLabelText('Certified copy ready on')).toHaveValue('2026-12-07');
  });

  it('left open while the dates are corrected, does not put the old ones back', async () => {
    const d = start('appeal-dc-decree', { copyAppliedOn: '2026-12-02', copyReadyOn: '2026-12-22' });
    render(<DeadlinesForCase caseId="k1" />);
    await screen.findByText('20 Jan 2027');
    fireEvent.click(screen.getByRole('button', { name: /Copy dates/ }));
    updateDeadline(d.id, { copyReadyOn: '2026-12-07' });
    await screen.findByText('5 Jan 2027');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(getDb().deadlines[0]).toMatchObject({ copyAppliedOn: '2026-12-02', copyReadyOn: '2026-12-07' });
  });

  it('is not offered where copy time does not count, and the card says so', async () => {
    start('set-aside-exparte', { copyAppliedOn: '2026-12-02', copyReadyOn: '2026-12-22' });
    render(<DeadlinesForCase caseId="k1" />);
    await screen.findByText('31 Dec 2026');
    expect(screen.queryByRole('button', { name: /Copy dates/ })).toBeNull();
    expect(screen.queryByText(/20 days/)).toBeNull();
    expect(screen.getByText('Not counted for this remedy')).toBeInTheDocument();
  });
});

describe('the date a countdown asks for', () => {
  it('is the date the period starts, with the event named for the chosen remedy', () => {
    const { container } = render(<DeadlineForm cases={[]} caseId="k1" onDone={noop} />);
    expect(screen.queryByText(/Order \/ judgment date/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Remedy'), { target: { value: 'lr-plaintiff' } });
    expect(screen.getByLabelText('Date the period starts')).toBeInTheDocument();
    expect(container.textContent).toContain('Runs from: The date of the death');
    expect(screen.queryByLabelText(/Certified copy/)).toBeNull(); // no copy time for this remedy
    fireEvent.change(screen.getByLabelText('Remedy'), { target: { value: 'review' } });
    expect(screen.getAllByLabelText(/Certified copy/)).toHaveLength(2);
  });

  it('copy dates typed for an appeal are not saved with a remedy that has no copy time', () => {
    render(<DeadlineForm cases={[]} caseId="k1" onDone={noop} />);
    fireEvent.change(screen.getByLabelText('Certified copy applied on'), { target: { value: '2026-12-09' } });
    fireEvent.change(screen.getByLabelText('Certified copy ready on'), { target: { value: '2026-12-02' } }); // would be refused
    fireEvent.change(screen.getByLabelText('Remedy'), { target: { value: 'lr-plaintiff' } });
    fireEvent.change(screen.getByLabelText('Date the period starts'), { target: { value: '2026-12-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Start countdown/ }));
    expect(getDb().deadlines).toHaveLength(1);
    expect(getDb().deadlines[0]).toMatchObject({ remedyId: 'lr-plaintiff', orderDate: '2026-12-01' });
    expect(getDb().deadlines[0].copyAppliedOn).toBeUndefined();
  });

  it('is named on the card and in the edit form, and an older card asks to be checked', async () => {
    start('lr-plaintiff');
    render(<DeadlinesForCase caseId="k1" />);
    const card = await screen.findByRole('article');
    expect(card.textContent).toContain('Period starts1 Dec 2026');
    expect(card.textContent).toContain('Runs from: The date of the death');
    expect(card.textContent).toContain('Check that 1 Dec 2026 is that date');
    expect(card.textContent).not.toContain('Order passed');
    fireEvent.click(within(card).getByRole('button', { name: /^Edit countdown/ }));
    const form = screen.getByRole('dialog');
    expect(within(form).getByLabelText('Date the period starts')).toHaveValue('2026-12-01');
    expect(form.textContent).toContain('Runs from: The date of the death');
    expect(within(form).queryByLabelText(/Certified copy/)).toBeNull();
  });
});

describe('editing a countdown whose copy dates are hidden', () => {
  it('keeps the saved dates, so they count again when the remedy is changed back', async () => {
    start('set-aside-exparte', { copyAppliedOn: '2026-12-02', copyReadyOn: '2026-12-22' });
    render(<DeadlinesForCase caseId="k1" />);
    const edit = async (field: string, value: string) => {
      fireEvent.click(await screen.findByRole('button', { name: /^Edit countdown/ }));
      const form = screen.getByRole('dialog');
      fireEvent.change(within(form).getByLabelText(field), { target: { value } });
      fireEvent.submit(form.querySelector('form') ?? form);
    };
    await edit('Note (optional)', 'summons not served');
    expect(getDb().deadlines[0]).toMatchObject({ note: 'summons not served', copyAppliedOn: '2026-12-02', copyReadyOn: '2026-12-22' });
    await edit('Remedy', 'appeal-dc-decree');
    await screen.findByText('20 Jan 2027'); // 30 days and 20 of copy time
  });
});

describe('saved countdowns that may rest on the wrong period', () => {
  it('still open and carry a notice, until they are filed', async () => {
    const d = start('review');
    render(<DeadlinesForCase caseId="k1" />);
    await screen.findByText('1 Mar 2027');
    expect(screen.getByRole('note').textContent).toMatch(/20 days for a High Court order in a writ petition/);
    updateDeadline(d.id, { filedOn: '2026-12-15' });
    await screen.findByText('Filed 15 Dec 2026');
    expect(screen.queryByRole('note')).toBeNull();
  });
  it('the calculator and the form warn before one is started', () => {
    render(<LimitationCalculator />);
    fireEvent.change(screen.getByLabelText(/^Remedy/), { target: { value: 'cpla-sc' } });
    expect(screen.getByRole('note').textContent).toMatch(/Federal Constitutional Court/);
  });
});

describe('in Urdu', () => {
  const ur = (node: React.ReactNode) => render(<LanguageProvider initialLang="ur">{node}</LanguageProvider>);
  /** What is left in English once the parts that stay so (the law cited, digits) are taken out. */
  const english = (el: HTMLElement) => {
    const copy = el.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('[lang=en]').forEach((n) => n.remove());
    return copy.textContent!.match(/[A-Za-z]{2,}/g) ?? [];
  };

  it('the card, its buttons and the panel are in Urdu', async () => {
    start('appeal-dc-decree', { orderDate: todayKey(), copyAppliedOn: todayKey(), copyReadyOn: addDays(todayKey(), 3) });
    start('lr-plaintiff', { orderDate: addDays(todayKey(), -100) });
    start('crim-appeal-hc', { orderDate: addDays(todayKey(), -60) });
    start('suit-residuary', { filedOn: todayKey() });
    const { container } = ur(<DeadlinesForCase caseId="k1" />);
    expect(await screen.findAllByRole('article')).toHaveLength(4);
    for (const b of screen.queryAllByRole('button', { name: /نقل کی تاریخیں/ })) fireEvent.click(b);
    expect(english(container)).toEqual([]);
    for (const b of screen.getAllByRole('button')) expect(b.getAttribute('aria-label') ?? b.textContent, b.outerHTML).not.toMatch(/[A-Za-z]{2,}/);
    expect(container.textContent).toContain('دائر کرنے کا آخری دن');
    expect(container.textContent).toContain('آج آخری دن ہے');
  });

  it('the form and its errors are in Urdu', () => {
    const { container } = ur(<DeadlineForm cases={[]} onDone={noop} />);
    fireEvent.submit(container.querySelector('form')!);
    expect(screen.getByText('مقدمہ چنیں')).toBeInTheDocument();
    expect(english(container)).toEqual([]);
    expect(container.innerHTML).not.toMatch(/placeholder="[^"]*[A-Za-z]{2,}/);
  });

  it('the empty state and the delete question are in Urdu', async () => {
    const { container, unmount } = ur(<DeadlinesForCase caseId="k1" />);
    await screen.findByText('کوئی الٹی گنتی نہیں');
    expect(english(container)).toEqual([]);
    unmount();
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    start('appeal-dc-decree');
    ur(<DeadlinesForCase caseId="k1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'الٹی گنتی حذف کریں' }));
    expect(ask.mock.calls[0][0]).not.toMatch(/[A-Za-z]/);
    ask.mockRestore();
  });

  it('the calculator names the start event and the weekday in Urdu', () => {
    const { container } = ur(<LimitationCalculator />);
    fireEvent.change(container.querySelector('select')!, { target: { value: 'lr-plaintiff' } });
    expect(container.textContent).toContain('وفات کی تاریخ');
    expect(container.textContent).not.toContain(weekday(addDays(todayKey(), 90)));
  });
});

describe('the Islamabad court fee', () => {
  it('says section 35A may change the fee on a suit, and says nothing on an appeal', () => {
    const { container } = render(<CourtFeeCalculator />);
    fireEvent.change(screen.getByLabelText(/Where are you filing/), { target: { value: 'ict' } });
    fireEvent.change(screen.getByLabelText(/Value of the subject-matter/), { target: { value: '100000' } });
    expect(container.textContent).toContain('Rs 1,425');
    expect(container.textContent).toMatch(/Section 35A .*15% more/);
    fireEvent.change(screen.getByLabelText(/Value of the subject-matter/), { target: { value: '10000' } });
    expect(container.textContent).toMatch(/Section 35A .*15% less/);
    fireEvent.change(screen.getByLabelText(/What are you filing/), { target: { value: 'appeal' } });
    expect(container.textContent).not.toContain('35A');
  });
});
