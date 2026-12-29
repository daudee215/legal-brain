import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssistantPanel } from '../../src/components/assistant/AssistantPanel';
import type { AssistantBackend, Passage, Reply } from '../../src/lib/assistant';

vi.mock('next/navigation', () => ({ usePathname: () => '/app/assistant/' }));

const credits = { balance: 12, bonus: 0, allowance: 30, resetsAt: '2026-12-01T00:00:00+05:00' };
const P1: Passage = { tag: 'P1', kind: 'judgment', id: 'sc-1', citation: 'Ali v. The State, 2020 SCMR 1, Supreme Court of Pakistan', href: '/app/case-law/read/?id=sc-1', text: 'x' };
const P2: Passage = { tag: 'P2', kind: 'statute', id: 'crpc-1898#497', citation: 'Code of Criminal Procedure 1898, section 497 (Bail)', href: '/app/laws/crpc-1898/#s-497', text: 'x' };

function fake(status: Reply, answer?: Reply): AssistantBackend & { ask: ReturnType<typeof vi.fn> } {
  return {
    userId: async () => 'u1',
    status: async () => status,
    retrieve: async () => [P1, P2],
    ask: vi.fn(async () => answer ?? status),
  };
}

afterEach(() => window.localStorage.clear());

describe('AssistantPanel', () => {
  it('asks a signed-out person to sign in', () => {
    render(<AssistantPanel backend={fake({ kind: 'ok', credits })} signedIn="no" />);
    expect(screen.getByText('Sign in to use the AI assistant')).toBeInTheDocument();
    expect(screen.getByText(/The assistant is not switched on yet/)).toBeInTheDocument(); // said before an account is made for it
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', expect.stringMatching(/^\/login\/?$/));
  });

  it('shows a calm "being set up" state when the function is not configured', async () => {
    render(<AssistantPanel backend={fake({ kind: 'not_configured' })} signedIn="yes" />);
    expect(await screen.findByText('AI is being set up')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('link', { name: /Case Law/ })).toHaveAttribute('href', expect.stringMatching(/^\/app\/case-law\/?$/));
  });

  it('out of credits: says when they reset and offers to request more by email', async () => {
    const out = { ...credits, balance: 0 };
    render(<AssistantPanel backend={fake({ kind: 'ok', credits: out })} signedIn="yes" email="me@x.pk" />);
    expect(await screen.findByText('You have used this month’s AI credits')).toBeInTheDocument();
    expect(screen.getByText(/Your credits reset to 30 on 1 December 2026/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Request more credits' }).getAttribute('href')).toMatch(/^mailto:support@wakeelpropk\.com\?/);
    expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled();
  });

  it('shows an answer with clickable citations and its sources, and keeps it on this device', async () => {
    const backend = fake(
      { kind: 'ok', credits },
      { kind: 'ok', credits: { ...credits, balance: 11 }, answer: 'Bail may be granted on further inquiry [P1] under section 497 [P2].\nThis is not legal advice. Verify against the official text before relying on it.', lang: 'en' },
    );
    render(<AssistantPanel backend={backend} signedIn="yes" names={['rashid mehmood']} />);
    expect(await screen.findByText('12 credits left this month')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Your question'), 'When is bail granted on further inquiry?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));

    expect(await screen.findByText('11 credits left this month')).toBeInTheDocument();
    expect(backend.ask).toHaveBeenCalledWith('When is bail granted on further inquiry?', [P1, P2], true);
    expect(screen.getByRole('link', { name: '2020 SCMR 1' })).toHaveAttribute('href', expect.stringMatching(/^\/app\/case-law\/read\/?\?id=sc-1$/));
    expect(screen.getByRole('link', { name: 'Code of Criminal Procedure 1898, section 497' })).toHaveAttribute('href', expect.stringMatching(/^\/app\/laws\/crpc-1898\/?#s-497$/));
    expect(screen.getByRole('link', { name: P1.citation })).toBeInTheDocument();
    expect(screen.getByText(/This is not legal advice/)).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem('lb.assistant.chats.u1') ?? '[]')).toHaveLength(1);
  });

  it('keeps a question naming someone from the practice out of the shared cache', async () => {
    const backend = fake({ kind: 'ok', credits }, { kind: 'ok', credits, answer: 'ok', lang: 'en' });
    render(<AssistantPanel backend={backend} signedIn="yes" names={['rashid mehmood']} />);
    await screen.findByText('12 credits left this month');
    await userEvent.type(screen.getByLabelText('Your question'), 'Can Rashid Mehmood get bail?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await waitFor(() => expect(backend.ask).toHaveBeenCalled());
    expect(backend.ask.mock.calls[0][2]).toBe(false);
  });

  it('shows Urdu answers right to left, and the fixed disclaimer if the model left it out', async () => {
    const backend = fake({ kind: 'ok', credits }, { kind: 'ok', credits, answer: 'ضمانت دی جا سکتی ہے [P1]', lang: 'ur' });
    render(<AssistantPanel backend={backend} signedIn="yes" />);
    await screen.findByText('12 credits left this month');
    await userEvent.type(screen.getByLabelText('Your question'), 'ضمانت کب ملتی ہے؟');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    const text = await screen.findByText(/ضمانت دی جا سکتی ہے/);
    expect(text.closest('[dir]')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByText(/Not legal advice\. AI answers can be wrong/)).toBeInTheDocument();
  });

  it('lists only what the answer cites as its sources', async () => {
    const backend = fake({ kind: 'ok', credits }, { kind: 'ok', credits, answer: 'Bail is the rule [P1].', lang: 'en' });
    render(<AssistantPanel backend={backend} signedIn="yes" />);
    await screen.findByText('12 credits left this month');
    await userEvent.type(screen.getByLabelText('Your question'), 'When is bail granted?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    const listUnder = async (heading: string) => (await screen.findByText(heading)).parentElement!;
    expect(await listUnder('Sources from the library')).toHaveTextContent(P1.citation);
    expect(await listUnder('Sources from the library')).not.toHaveTextContent(P2.citation);
    expect(await listUnder('Also found, not used in this answer')).toHaveTextContent(P2.citation);
  });

  it('leaves out a passage the server did not use for the answer', async () => {
    const backend = fake({ kind: 'ok', credits }, { kind: 'ok', credits, answer: 'Bail is the rule [P1].', lang: 'en', used: ['P1'] });
    render(<AssistantPanel backend={backend} signedIn="yes" />);
    await screen.findByText('12 credits left this month');
    await userEvent.type(screen.getByLabelText('Your question'), 'When is bail granted?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByRole('link', { name: P1.citation })).toBeInTheDocument();
    expect(screen.queryByText(P2.citation)).toBeNull();
  });

  it('warns when the answer cites nothing, even though passages were found', async () => {
    const backend = fake({ kind: 'ok', credits }, { kind: 'ok', credits, answer: 'The passages do not answer this. In general, yes.', lang: 'en' });
    render(<AssistantPanel backend={backend} signedIn="yes" />);
    await screen.findByText('12 credits left this month');
    await userEvent.type(screen.getByLabelText('Your question'), 'Is a verbal will valid?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByText(/does not cite any passage from the library/)).toBeInTheDocument();
    expect(screen.queryByText(/No matching passages were found/)).toBeNull();
    expect(screen.getByRole('link', { name: P1.citation })).toBeInTheDocument();
  });

  it('a refused question has no such warning', async () => {
    const backend = fake({ kind: 'ok', credits }, { kind: 'ok', credits, answer: '', refused: true });
    render(<AssistantPanel backend={backend} signedIn="yes" />);
    await screen.findByText('12 credits left this month');
    await userEvent.type(screen.getByLabelText('Your question'), 'Something else');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByText(/could not answer this question/)).toBeInTheDocument();
    expect(screen.queryByText(/not grounded on a source/)).toBeNull();
  });

  it('keeps the question and past chats when the connection drops while waiting, and says a credit may be used', async () => {
    const backend = fake({ kind: 'ok', credits }, { kind: 'unreachable' });
    render(<AssistantPanel backend={backend} signedIn="yes" />);
    await screen.findByText('12 credits left this month');
    await userEvent.type(screen.getByLabelText('Your question'), 'What is khula?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A credit may have been used');
    expect(screen.getByLabelText('Your question')).toHaveValue('What is khula?');
    expect(screen.queryByText('AI is being set up')).toBeNull();
  });

  it('a first check that cannot reach the assistant shows "being set up"', async () => {
    render(<AssistantPanel backend={fake({ kind: 'unreachable' })} signedIn="yes" />);
    expect(await screen.findByText('AI is being set up')).toBeInTheDocument();
  });

  it('says so, without charging, when the answer fails', async () => {
    const backend = fake({ kind: 'ok', credits }, { kind: 'error', credits });
    render(<AssistantPanel backend={backend} signedIn="yes" />);
    await screen.findByText('12 credits left this month');
    await userEvent.type(screen.getByLabelText('Your question'), 'What is khula?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No credit was used');
  });
});
