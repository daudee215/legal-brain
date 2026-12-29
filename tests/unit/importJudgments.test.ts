// @vitest-environment node
/** The importers that make the public list of judgments, run on a made-up judgment in a folder of their own. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let dir = '';
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'import-'));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = (script: string, ...args: string[]) => execFileSync(process.execPath, [resolve('scripts', script), ...args], { cwd: dir, encoding: 'utf8' });
const opening = 'The applicant Bashir Ahmed, holding CNIC No. 41201-1234567-1 and Passport No. HE-1234567, seeks the restoration of his application, which was filed within the time the law allows.';
const filler = 'The learned counsel has been heard at length and the record has been perused with his able assistance.';

describe('importing judgments', () => {
  it('Sindh High Court: no personal number in the list, a notice that some were removed, and the result in our words', () => {
    mkdirSync(join(dir, 'pdf'));
    const listing = [{ n: 1, label: 'Const. P. 12/2024 (S.B.) Bashir Ahmed (Petitioner) V/S Province of Sindh (Respondent)', citation: '', orderDate: '26-NOV-24', summary: '', topic: '', matter: '', bench: 'Hon’ble Mr. Justice Adnan Iqbal Chaudhry', doc: 'x', station: '', disposal: 'Dismissed Merit', afr: false }];
    writeFileSync(join(dir, 'listing.json'), JSON.stringify(listing));
    writeFileSync(join(dir, 'pdf', '1.html'), `<body><p>IN THE HIGH COURT OF SINDH</p><p>Const. P. 12 of 2024</p><p>Bashir Ahmed</p><p>Date of hearing 26.11.2024</p><p>ORDER</p><p>${opening}</p>${`<p>${filler}</p>`.repeat(5)}<p>The petition is dismissed.</p></body>`);
    run('import-shc-judgments.mjs', dir);
    const [row] = JSON.parse(readFileSync(join(dir, 'public/caselaw/shc/index.json'), 'utf8'));
    expect(row.summary).toContain('Bashir Ahmed, holding CNIC No. [number removed]');
    expect(JSON.stringify(row)).not.toMatch(/1234567/);
    expect(row).toMatchObject({ outcome: 'Dismissed', redacted: true, date: '2024-11-26' });
  });

  it('Supreme Court: the same, with the date it was announced', () => {
    const lines = ['SUPREME COURT OF PAKISTAN', 'PRESENT:', 'MR. JUSTICE YAHYA AFRIDI', 'CIVIL APPEAL NO.653 OF 2014', 'Sher Khan', 'VERSUS', 'Kifayat Ali', 'Date of hearing: 06.12.2021', 'JUDGMENT', opening, ...Array(16).fill(filler).map((x, i) => `${i + 2}. ${x}`), 'The order dated 12.5.1995 is restored and the appeal is allowed.', 'Judge', 'Announced in open Court on 30.12.2021 at Islamabad'];
    writeFileSync(join(dir, 'sc.json'), JSON.stringify([{ text: lines.join('\n'), details: "{'id': 'C.A._653_2014.pdf', 'url': ''}" }]));
    run('import-sc-judgments.mjs', 'sc.json');
    const [row] = JSON.parse(readFileSync(join(dir, 'public/caselaw/sc/index.json'), 'utf8'));
    expect(JSON.stringify(row)).not.toMatch(/1234567/);
    expect(row).toMatchObject({ date: '2021-12-30', dateKnown: true, redacted: true, outcome: 'Allowed' });
  });
});
