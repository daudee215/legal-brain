/**
 * The big lists are asked for with their version ("?v=…", made from their content in next.config.ts), so the offline
 * worker (public/sw.js) can keep them: the same version is never downloaded twice, and the last one still opens offline.
 */
const VERSIONS = JSON.parse(process.env.NEXT_PUBLIC_LIST_VERSIONS || '{}') as Record<string, string>;

/** A list's address with its version; unchanged when it has none (tests, or a list added while the server runs). */
export const listUrl = (path: string) => (VERSIONS[path] ? `${path}?v=${VERSIONS[path]}` : path);
