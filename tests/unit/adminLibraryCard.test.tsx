import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminLibraryCard } from '../../src/components/library/AdminLibraryCard';
import { setContributionsBackend, type Contribution, type ContributionsBackend } from '../../src/lib/cloud/contributions';

const row: Contribution = {
  id: 'x1',
  kind: 'book',
  title: 'An Old Law Book',
  issuer: 'A. Author',
  year: 1890,
  basis: 'publicDomain',
  sourceUrl: '',
  note: 'Printed 1890',
  status: 'pending',
  reviewNote: '',
  credits: 0,
  filePath: 'u/x1.pdf',
  fileBytes: 2048,
  createdAt: '2026-11-30T00:00:00Z',
  email: 'lawyer@example.pk',
};

function fake(queue: Contribution[]) {
  const review = vi.fn(async () => {});
  const be = {
    queue: vi.fn(async () => queue),
    review,
  } as unknown as ContributionsBackend;
  setContributionsBackend(be);
  return { review };
}

afterEach(() => setContributionsBackend(null));

describe('AdminLibraryCard', () => {
  it('publishes with the standard credits for a book', async () => {
    const { review } = fake([row]);
    render(<AdminLibraryCard />);
    await screen.findByText('An Old Law Book');
    expect(screen.getByLabelText('Credits for An Old Law Book')).toHaveValue('20');
    fireEvent.click(screen.getByRole('button', { name: /Publish/ }));
    await waitFor(() => expect(review).toHaveBeenCalledWith('x1', true, '', 20));
  });

  it('needs a reason to turn an upload down', async () => {
    const { review } = fake([row]);
    render(<AdminLibraryCard />);
    await screen.findByText('An Old Law Book');
    fireEvent.click(screen.getByRole('button', { name: /Turn down/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Write a reason');
    expect(review).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Note to uploader about An Old Law Book'), { target: { value: 'Still in copyright' } });
    fireEvent.click(screen.getByRole('button', { name: /Turn down/ }));
    await waitFor(() => expect(review).toHaveBeenCalledWith('x1', false, 'Still in copyright', undefined));
  });

  it('tells the admin when the SQL has not been run', async () => {
    setContributionsBackend({ queue: vi.fn(async () => Promise.reject(new Error('missing'))) } as unknown as ContributionsBackend);
    render(<AdminLibraryCard />);
    expect(await screen.findByText(/Run supabase\/contributions.sql/)).toBeInTheDocument();
  });
});
