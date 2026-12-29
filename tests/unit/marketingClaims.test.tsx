/** The home page may only promise what is true today (src/lib/legal.ts is the reference for privacy). */
import { fireEvent, render, screen } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AuthCard } from '../../src/components/marketing/AuthCard';
import { Bento, Chambers, FAQ, Stats } from '../../src/components/marketing/Sections';

const file = (p: string) => join(process.cwd(), p);
beforeAll(() => {
  // The sections fade in when scrolled to, which jsdom cannot tell them.
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
});
const answer = (q: RegExp) => {
  render(<FAQ />);
  const b = screen.getByRole('button', { name: q });
  if (b.getAttribute('aria-expanded') !== 'true') fireEvent.click(b);
  return document.body;
};

describe('what the home page promises', () => {
  it('the AI assistant is announced, not sold as working', () => {
    render(<Bento />);
    expect(screen.getByRole('heading', { name: /AI research assistant/ })).toHaveTextContent(/coming soon/i);
    expect(document.body).not.toHaveTextContent(/Monthly credits/);
    expect(answer(/Does the AI give legal advice/)).toHaveTextContent(/not switched on yet/);
  });

  it('reminders and the diary are described, not guaranteed', () => {
    render(<Bento />);
    expect(screen.getByRole('heading', { name: 'Hearing reminders' })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/never (missed|miss|lose)/i);
  });

  it('client data: who can see it is said as in the Privacy Policy', () => {
    render(<Chambers />);
    render(
      <AuthCard title="t" subtitle="s" footer="">
        x
      </AuthCard>,
    );
    const page = answer(/data safe/);
    expect(page).not.toHaveTextContent(/never leaves|Nobody outside|no one else sees/i);
    expect(page).toHaveTextContent(/Other chambers cannot see it. Our staff open it only when needed to run the service, fix a problem you report, keep it secure, or when Pakistani law requires it/);
    expect(page).toHaveTextContent(/Encrypted backup copies are kept off-site for 90 days/);
    expect(screen.getByRole('link', { name: /Privacy Policy/ })).toHaveAttribute('href', expect.stringMatching(/^\/privacy\/?$/));
  });

  it('the size of the case-law library is not overstated, nor long out of date', () => {
    const { judgments } = JSON.parse(readFileSync(file('public/caselaw/precedents-meta.json'), 'utf8')) as { judgments: number };
    const { container } = render(<Bento />);
    const said = Number(/Over ([\d,]+) judgments/.exec(container.textContent ?? '')![1].replace(',', ''));
    expect(said).toBeLessThanOrEqual(judgments);
    expect(said).toBeGreaterThan(judgments * 0.75);
    const stats = render(<Stats />).container.textContent ?? '';
    expect(stats).toContain('Superior courts');
    const src = readFileSync(file('src/components/marketing/Sections.tsx'), 'utf8');
    expect(Number(/\[(\d+), '\+', 'Free judgments/.exec(src)![1])).toBe(said);
    // One folder for each court; pakistancaselaw is a website, not a court.
    const courts = readdirSync(file('public/caselaw'), { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== 'pakistancaselaw');
    expect(Number(/\[(\d+), '', 'Superior courts/.exec(src)![1])).toBe(courts.length);
  });
});
