// @vitest-environment node
/**
 * Every judgment in the library must be one the server functions accept: caselaw-key hands out its key, and the
 * assistant reads it. A new court's ids are checked here as soon as its folder is in public/caselaw.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sanitizeAsk } from '../../supabase/functions/assistant/core';
import { JUDGMENT_ID } from '../../supabase/functions/caselaw-key/ids';

const folders = readdirSync('public/caselaw', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const idsIn = (folder: string) => (JSON.parse(readFileSync(`public/caselaw/${folder}/index.json`, 'utf8')) as { id: string }[]).map((j) => j.id);
const readByAssistant = (id: string) =>
  sanitizeAsk({ question: 'bail', passages: [{ tag: 'P1', kind: 'judgment', id, citation: 'c', href: '/app/case-law/read/', text: 't' }] })!.passages.length === 1;

describe('judgment ids', () => {
  it.each(folders)('%s: every judgment can be opened, and read by the assistant', (folder) => {
    const ids = idsIn(folder);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.filter((id) => !JUDGMENT_ID.test(id))).toEqual([]);
    expect(ids.filter((id) => !readByAssistant(id))).toEqual([]);
  });

  it('anything else is refused', () => {
    for (const bad of ['', 'shc', 'shc-', '-1', 'shc-1/../x', 'SHC-1', 'shc-1 ', 's-1', `shc-${'1'.repeat(41)}`, 'ppc#302']) expect(JUDGMENT_ID.test(bad), bad).toBe(false);
  });
});
