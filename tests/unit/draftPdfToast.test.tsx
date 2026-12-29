import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: 'senior', plan: 'chamber', cloud: false, member: { id: 'm1', name: 'Adv. Test', role: 'senior' } }),
}));
const saved = vi.hoisted(() => ({ n: 0 }));
vi.mock('../../src/lib/files', async (original) => ({ ...(await original<object>()), downloadBlob: () => void saved.n++ }));

import { DraftEditor } from '../../src/app/app/drafting/[id]/DraftEditor';
import { moreTemplates } from '../../src/data/templates';
import { loadSamplePractice } from '../fixtures/samplePractice';

beforeEach(() => {
  window.localStorage.clear();
  saved.n = 0;
  loadSamplePractice({ empty: true });
});
afterEach(cleanup);

const box = () => document.querySelector('form input:not([type="date"]), form textarea')!;
/** Fill the first text field of a built-in template and download its PDF. */
async function download(value: string) {
  render(<DraftEditor id={moreTemplates[0].id} />);
  const button = await screen.findByRole('button', { name: 'Download PDF' });
  fireEvent.change(box(), { target: { value } });
  fireEvent.click(button);
  await waitFor(() => expect(saved.n).toBe(1));
  await screen.findByText('PDF downloaded');
}

describe('Download PDF of a draft', () => {
  it('names the characters that the PDF could not print, until they are replaced', async () => {
    await download('Rent of ✓ 5,000 → landlord');
    expect(screen.getByText(/print as “\?”: ✓ →/)).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('PDF downloaded')).toBeNull(), { timeout: 4000 });
    expect(screen.getByText(/print as “\?”: ✓ →/)).toBeTruthy(); // the short message has gone, this one has not
    fireEvent.change(box(), { target: { value: 'Rent of ✓ 5,000 to the landlord' } });
    expect(screen.getByText(/print as “\?”: ✓\./)).toBeTruthy();
    fireEvent.change(box(), { target: { value: 'Rent of 5,000 to the landlord' } });
    expect(screen.queryByText(/print as/)).toBeNull();
  });
  it('says nothing more for text that prints in full, a pasted rupee sign included', async () => {
    await download('Rent of ₨5,000 to the landlord');
    expect(screen.queryByText(/print as/)).toBeNull();
  });
});
