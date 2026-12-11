'use client';

import { COURT_GROUPS, courtGroup } from '../../data/courts';
import { useLang } from '../../lib/i18n';
import type { Court } from '../../types';

/** <option>s for a court picker, under headings (Supreme Court, High Courts, Punjab district courts…). */
export function CourtOptions({ courts }: { courts: Court[] }) {
  const { lang } = useLang();
  return (
    <>
      {COURT_GROUPS.map((g) => {
        const list = courts.filter((c) => courtGroup(c) === g.id);
        if (!list.length) return null;
        return (
          <optgroup key={g.id} label={lang === 'ur' ? g.ur : g.en}>
            {list.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </optgroup>
        );
      })}
    </>
  );
}
