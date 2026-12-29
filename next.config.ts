import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { NextConfig } from 'next';

/**
 * A fingerprint of each big list the pages download (court lists, precedents, laws), by address. The app asks for a list
 * with it ("?v=…"), so the offline worker (public/sw.js) downloads a list again only when the list itself has changed,
 * not at every release.
 */
function listVersions(): Record<string, string> {
  const courts = readdirSync('public/caselaw', { withFileTypes: true }).filter((d) => d.isDirectory());
  const lists = [
    ...courts.map((d) => `caselaw/${d.name}/index.json`),
    ...['precedents', 'case-links', 'sections'].map((n) => `caselaw/${n}.json`),
    ...readdirSync('public/statutes').filter((n) => n.endsWith('.json') && n !== 'meta.json').map((n) => `statutes/${n}`),
  ];
  return Object.fromEntries(
    lists
      .map((path) => [`/${path}`, join('public', path)])
      .filter(([, file]) => existsSync(file))
      .map(([address, file]) => [address, createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 10)]),
  );
}

const nextConfig: NextConfig = {
  output: 'export',
  images: { unoptimized: true },
  trailingSlash: true,
  env: { NEXT_PUBLIC_LIST_VERSIONS: JSON.stringify(listVersions()) },
};

export default nextConfig;
