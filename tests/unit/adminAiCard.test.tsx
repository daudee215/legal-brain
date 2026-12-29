import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminAiCard } from '../../src/components/assistant/AdminAiCard';

const api = vi.hoisted(() => ({ grant: vi.fn() }));
vi.mock('../../src/lib/cloud/admin', () => ({
  adminAiUsage: async () => ({ questions: 1, cached: 0, credits: 1, people: 1, tokens_in: 1, tokens_out: 1 }),
  adminGrantAiCredits: api.grant,
}));

describe('bonus AI credits', () => {
  beforeEach(() => {
    api.grant.mockReset();
  });

  it('two quick presses give the credits once, and the button works again afterwards', async () => {
    let reply: (r: { email: string; bonus: number }) => void = () => {};
    api.grant.mockImplementation(() => new Promise((r) => (reply = r)));
    const { container } = render(<AdminAiCard />);
    fireEvent.change(screen.getByLabelText('Their sign-in email'), { target: { value: 'lawyer@example.test' } });
    const form = container.querySelector('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(api.grant).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button')).toBeDisabled();
    reply({ email: 'lawyer@example.test', bonus: 20 });
    expect(await screen.findByRole('status')).toHaveTextContent('20 bonus credits');
    expect(screen.getByRole('button')).toBeEnabled();
  });

  it('can be tried again after an error', async () => {
    api.grant.mockRejectedValueOnce(new Error('no such person'));
    const { container } = render(<AdminAiCard />);
    fireEvent.submit(container.querySelector('form')!);
    await screen.findByRole('alert');
    expect(screen.getByRole('button')).toBeEnabled();
  });
});
