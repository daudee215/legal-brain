import { periodLabel, REMEDIES, REMEDY_KINDS } from '../../lib/limitation';

/** The remedies as <option>s, grouped into appeals, applications and suits, for any remedy <select>. */
export function RemedyOptions() {
  return (
    <>
      {REMEDY_KINDS.map((g) => (
        <optgroup key={g.kind} label={g.label}>
          {REMEDIES.filter((r) => r.kind === g.kind).map((r) => (
            <option key={r.id} value={r.id}>
              {r.label} — {periodLabel(r)}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}
