#!/usr/bin/env node
/**
 * Create (or replace) the half-hourly database job that runs the push-reminders function.
 *   node scripts/push/schedule.mjs <key file from make-keys.mjs> <project-ref>
 * Fills supabase/push-cron.sql with the function URL and token in a temporary file, runs it with the Supabase
 * CLI, and deletes the file. Nothing secret is printed or saved in the repository.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function fillTemplate(template, ref, token) {
  // Every occurrence: the template's own comment names the placeholders too.
  const sql = template
    .split('__FUNCTION_URL__')
    .join(`https://${ref}.supabase.co/functions/v1/push-reminders`)
    .split('__PUSH_CRON_TOKEN__')
    .join(token);
  if (/__[A-Z_]+__/.test(sql)) throw new Error('a placeholder was left in the job');
  return sql;
}

function main() {
  const [keyFile, ref] = process.argv.slice(2);
  if (!keyFile || !/^[a-z0-9]{20}$/.test(ref ?? '')) throw new Error('usage: node scripts/push/schedule.mjs <key file> <project-ref>');
  const { PUSH_CRON_TOKEN: token } = JSON.parse(readFileSync(keyFile, 'utf8'));
  if (!/^[\w-]{40,}$/.test(token ?? '')) throw new Error('no PUSH_CRON_TOKEN in the key file');


  const sql = fillTemplate(readFileSync('supabase/push-cron.sql', 'utf8'), ref, token);
  const dir = mkdtempSync(join(tmpdir(), 'push-cron-'));
  const file = join(dir, 'job.sql');
  try {
    writeFileSync(file, sql, { mode: 0o600 });
    const cli = process.env.SUPABASE_CLI || 'supabase';
    const r = spawnSync(cli, ['db', 'query', `--remote=${ref}`, '--file', file, '--yes'], { encoding: 'utf8', shell: process.platform === 'win32' });
    const said = `${r.stdout ?? ''}${r.stderr ?? ''}`.split(token).join('<token>');
    console.log(said.split('\n').filter((l) => !/new version|recommend updating/i.test(l)).join('\n').trim());
    process.exitCode = r.status ?? 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
