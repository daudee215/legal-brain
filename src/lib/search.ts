/** "Aslam v. State", "Aslam vs State" and "Aslam versus State" are the same search: the joining word is left out. */
const JOINING = new Set(['v', 'v.', 'vs', 'vs.', 'versus', 'v/s', 'v/s.']);

/** The words of a search, lower case. A joining word counts only when it is all that was typed. */
export function searchTokens(query: string): string[] {
  const all = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const names = all.filter((t) => !JOINING.has(t));
  return names.length ? names : all;
}

const hayOf = (fields: string[]) => fields.join(' \u0000 ').toLowerCase();

/** Every whitespace-separated token in `query` must appear (case-insensitive) in at least one field. */
export function searchItems<T>(items: T[], query: string, fields: (item: T) => string[]): T[] {
  const tokens = searchTokens(query);
  if (tokens.length === 0) return items;
  return items.filter((item) => {
    const hay = hayOf(fields(item));
    return tokens.every((t) => hay.includes(t));
  });
}

/**
 * searchItems for a very long list: each item's search text is built once, at the first search that needs it, and
 * reused for every later one.
 */
export function cachedSearch<T extends object>(fields: (item: T) => string[]): (items: T[], query: string) => T[] {
  const built = new WeakMap<T, string>();
  const hay = (item: T) => {
    let h = built.get(item);
    if (h === undefined) built.set(item, (h = hayOf(fields(item))));
    return h;
  };
  return (items, query) => {
    const tokens = searchTokens(query);
    if (tokens.length === 0) return items;
    return items.filter((item) => {
      const h = hay(item);
      return tokens.every((t) => h.includes(t));
    });
  };
}
