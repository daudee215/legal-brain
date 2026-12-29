/** The status link window and the work log of a case. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/cloud/statusLinks', async (original) => ({
  ...(await original<object>()),
  createStatusLink: async () => 'new-token',
  listStatusLinks: async () => [],
}));

import { StatusLinkDialog } from '../../src/components/cases/StatusLinkDialog';
import { WorkLog } from '../../src/components/cases/WorkLog';
import { addCase } from '../../src/lib/mutations';
import { getDb } from '../../src/lib/store';
import { loadSamplePractice } from '../fixtures/samplePractice';

beforeEach(() => {
  window.localStorage.clear();
  loadSamplePractice({ empty: true });
});
afterEach(cleanup);

describe('the status link for a client', () => {
  it.each([
    ['ur' as const, '/status/?lang=ur&t=new-token'],
    ['en' as const, '/status/?t=new-token'],
    [undefined, '/status/?t=new-token'],
  ])('for a client whose messages are in %s ends in %s', async (clientLang, end) => {
    render(<StatusLinkDialog chamberId="c1" chamberName="Khan Law" caseId="k1" caseTitle="X v. Y" clientPhone="0300-1234567" clientLang={clientLang} notify={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Create link' }));
    expect(await screen.findByText(window.location.origin + end)).toBeInTheDocument();
    const sent = screen.getByRole('link', { name: 'Share on WhatsApp' }).getAttribute('href')!;
    expect(decodeURIComponent(sent)).toContain(window.location.origin + end);
  });
});

describe('the work log', () => {
  it('says when time was logged', () => {
    const c = addCase({ title: 'X v. Y', caseNo: 'S. 1/2026', category: 'Civil', courtId: 'lhc' });
    render(<WorkLog c={c} members={getDb().chamber.members} canEdit />);
    fireEvent.change(screen.getByLabelText('Time spent'), { target: { value: '45' } });
    fireEvent.change(screen.getByLabelText('What was done'), { target: { value: 'Drafted the reply' } });
    fireEvent.click(screen.getByRole('button', { name: 'Log time' }));
    expect(screen.getByRole('status')).toHaveTextContent('Time logged');
    expect(getDb().cases.find((x) => x.id === c.id)!.work).toHaveLength(1);
  });
});
