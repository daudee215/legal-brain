/**
 * A judgment's id: its court's letters, a dash, its number. Kept apart from index.ts so tests/unit/judgmentIds.test.ts
 * can check it against the whole library. Any court's letters are accepted, so a court added to the library needs no
 * new deployment here; a key for an id that does not exist opens nothing.
 */
export const JUDGMENT_ID = /^[a-z]{2,8}-[a-z0-9-]{1,40}$/;
