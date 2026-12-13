'use client';

import { ExternalLink, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { loadSectionCounts } from '../../lib/caselaw';
import { Card, inputCls } from '../ui';

/** Full official text of a key statute, built by scripts/build-key-statutes.mjs from the Pakistan Code PDF. */
export type FullStatuteText = {
  id: string;
  title: string;
  source: string;
  fetchedAt: string;
  sections: { no: string; title: string; text: string }[];
};

export async function loadFullStatute(id: string): Promise<FullStatuteText | null> {
  try {
    const r = await fetch(`/statutes/full/${id}.json`);
    return r.ok ? ((await r.json()) as FullStatuteText) : null;
  } catch {
    return null;
  }
}

const SHOW = 60;
const label = (no: string, constitutional: boolean) => (/^\d/.test(no) ? `${constitutional ? 'Art.' : 'S.'} ${no}` : no);

/** Every section, searchable by number or words; each opens to its full text. #s-497 opens section 497. */
export function FullStatute({ data, constitutional }: { data: FullStatuteText; constitutional: boolean }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(SHOW);
  const [jump, setJump] = useState<string | null>(null);
  const [cites, setCites] = useState<Record<string, number>>({});
  useEffect(() => {
    let live = true;
    loadSectionCounts().then((c) => live && setCites(c));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const fromHash = () => {
      const no = decodeURIComponent(window.location.hash.replace(/^#s-/, ''));
      if (no && data.sections.some((s) => s.no === no)) {
        setOpen(no);
        setQ('');
        setLimit(Infinity);
        setJump(no);
      }
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, [data]);

  // Scroll once the section is on the page (it may sit past the first 60 shown).
  useEffect(() => {
    if (!jump) return;
    document.getElementById(`s-${jump}`)?.scrollIntoView({ block: 'start' });
    setJump(null);
  }, [jump, limit]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return data.sections;
    const bare = term.replace(/^(?:s|sec|section|art|article|o|order)\.?\s*/, '');
    return data.sections.filter(
      (s) => s.no.toLowerCase() === bare || s.no.toLowerCase() === term || s.title.toLowerCase().includes(term) || s.text.toLowerCase().includes(term),
    );
  }, [q, data]);
  const term = q.trim().toLowerCase();

  return (
    <div className="space-y-4">
      <Card>
        <p className="text-sm">
          <span className="font-semibold">Full official text</span>, {data.sections.length.toLocaleString()}{' '}
          {constitutional ? 'articles and schedules' : 'sections, orders and schedules'}, taken from the official {data.source.includes('punjabcode') ? 'Punjab Code' : 'Pakistan Code'} PDF on {data.fetchedAt}. Amendment
          footnotes are left out; check the{' '}
          <a href={data.source} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-bronze hover:underline">
            official PDF <ExternalLink className="h-3 w-3" aria-hidden />
          </a>{' '}
          before relying on a provision.
        </p>
        <label className="relative mt-3 block">
          <span className="sr-only">Search this law</span>
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-soft" aria-hidden />
          <input
            className={`${inputCls} pl-9`}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setLimit(SHOW);
            }}
            placeholder={constitutional ? 'Article number or words, e.g. 199 or fair trial' : 'Section number or words, e.g. 497 or bail'}
          />
        </label>
        {term && (
          <p className="mt-2 text-xs text-ink-soft" role="status">
            {shown.length.toLocaleString()} found
          </p>
        )}
      </Card>

      <ul className="space-y-2">
        {shown.slice(0, limit).map((s) => {
          const isOpen = open === s.no || (!!term && shown.length <= 5);
          return (
            <li key={s.no}>
              <Card>
                <details
                  id={`s-${s.no}`}
                  className="scroll-mt-24"
                  open={isOpen}
                  onToggle={(e) => {
                    const now = (e.currentTarget as HTMLDetailsElement).open;
                    if (now !== isOpen) setOpen(now ? s.no : null);
                  }}
                >
                  <summary className="cursor-pointer list-none text-base font-semibold">
                    <span className="text-bronze">{label(s.no, constitutional)}</span> — {s.title}
                  </summary>
                  <div className="mt-2 space-y-2 font-reading text-[1.02rem] leading-relaxed">
                    {s.text ? (
                      s.text.split('\n').map((p, i) => <p key={i}>{p}</p>)
                    ) : (
                      <p className="text-ink-soft">No text in the official PDF (see the PDF).</p>
                    )}
                  </div>
                  {!!cites[`${data.id}:${s.no}`] && (
                    <Link href={`/app/case-law/?section=${encodeURIComponent(`${data.id}:${s.no}`)}`} className="mt-3 inline-block text-sm text-bronze hover:underline">
                      {cites[`${data.id}:${s.no}`].toLocaleString()} {cites[`${data.id}:${s.no}`] === 1 ? 'judgment cites' : 'judgments cite'} this section →
                    </Link>
                  )}
                </details>
              </Card>
            </li>
          );
        })}
      </ul>
      {shown.length > limit && (
        <button type="button" className="w-full rounded-lg border border-line py-2 text-sm text-bronze hover:bg-line/40" onClick={() => setLimit(limit + 200)}>
          Show more ({(shown.length - limit).toLocaleString()} left)
        </button>
      )}
    </div>
  );
}
