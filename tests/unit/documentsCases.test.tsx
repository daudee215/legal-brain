import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: 'senior', plan: 'chamber', cloud: false, member: { id: 'm1', name: 'Adv. Test', role: 'senior' } }),
}));

import DocumentsPage from '../../src/app/app/documents/page';
import { PaperBookBuilder } from '../../src/components/docs/PaperBookBuilder';
import { buildSamplePractice, savedSamplePractice } from '../fixtures/samplePractice';

const TITLE = 'Muhammad Aslam v. The State';
const LABELS = [`${TITLE} (Crl. Misc. 1/2026)`, `${TITLE} (Sessions Trial 9/2026)`];
beforeEach(() => {
  window.localStorage.clear();
  const db = buildSamplePractice();
  db.cases = [
    { ...db.cases[0], id: 'a', title: TITLE, caseNo: 'Crl. Misc. 1/2026' },
    { ...db.cases[0], id: 'b', title: TITLE, caseNo: 'Sessions Trial 9/2026' },
  ];
  db.docs = [{ ...db.docs[0], caseId: 'b' }];
  window.localStorage.setItem('lb.db.v1', savedSamplePractice(db));
});
afterEach(cleanup);
const options = (select: HTMLElement) => within(select).getAllByRole('option').slice(1).map((o) => o.textContent);

describe('two cases with the same title', () => {
  it('can be told apart on Documents: in the upload list, the table and the edit form', async () => {
    render(<DocumentsPage />);
    expect(options(await screen.findByLabelText('Case (optional)'))).toEqual(LABELS);
    expect(within(screen.getByRole('table')).getByRole('link', { name: LABELS[1] })).toBeTruthy();
    fireEvent.click(within(screen.getByRole('table')).getByRole('button', { name: /^Edit details of/ }));
    expect(options(within(screen.getByRole('dialog')).getByLabelText('Case (optional)'))).toEqual(LABELS);
  });
  it('can be told apart in the paper book', async () => {
    render(<PaperBookBuilder />);
    expect(options(await screen.findByLabelText('Case'))).toEqual(LABELS);
  });
});
