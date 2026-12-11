// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fillTemplate } from '../../scripts/push/schedule.mjs';

describe('the reminder job the schedule script creates', () => {
  const tpl = readFileSync('supabase/push-cron.sql', 'utf8');
  const token = 'a'.repeat(43);
  const sql = fillTemplate(tpl, 'abcdefghijklmnopqrst', token);

  it('fills the function address and token inside the job, not just in the comment', () => {
    const job = sql.slice(sql.indexOf('$job$'), sql.lastIndexOf('$job$'));
    expect(job).toContain("url := 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/push-reminders'");
    expect(job).toContain(`'x-push-token', '${token}'`);
    expect(sql).not.toMatch(/__[A-Z_]+__/);
  });

  it('refuses a template with a placeholder it does not know', () => {
    expect(() => fillTemplate(tpl + '\n-- __OTHER__', 'abcdefghijklmnopqrst', token)).toThrow(/placeholder/);
  });
});
