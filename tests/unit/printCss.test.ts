import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('print rules', () => {
  // The draft sheet scrolls sideways on screen. On paper, a sheet pinned to one page's height would cut the rest off.
  it('let a sheet run on to as many pages as it needs', () => {
    const css = readFileSync('src/app/globals.css', 'utf8');
    const print = css.slice(css.indexOf('@media print'));
    const sheet = /\n {2}\.print-area \{([^}]*)\}/.exec(print)![1];
    expect(sheet).toMatch(/overflow: visible !important;/);
    expect(sheet).toMatch(/inset: 0 0 auto 0;/);
  });
});
