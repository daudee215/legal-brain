// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { judgmentOutcome, normaliseDisposal } from '../../scripts/lib/outcome.mjs';
import { withOutcome } from '../../scripts/fill-outcomes.mjs';

const ending = (...lines: string[]) => judgmentOutcome(['IN THE LAHORE HIGH COURT', 'Some facts and arguments.', ...lines, 'JUDGE']);

describe('the result of a judgment, from its last paragraph', () => {
  it('reads the usual words', () => {
    expect(ending('25. Consequently, this revision petition, being devoid of merit, is dismissed. There shall be no order as to costs.')).toBe('Dismissed');
    expect(ending('Consequently, the instant petition is allowed with no order as to costs.')).toBe('Allowed');
    expect(ending('The appeal is partly allowed and the sentence is reduced.')).toBe('Partly allowed');
    expect(ending('This Criminal Miscellaneous Application is accordingly dismissed.')).toBe('Dismissed');
  });

  it('knows bail results', () => {
    expect(ending('9. In view of the above, this application is allowed. The applicant is admitted to post-arrest bail subject to surety.')).toBe('Bail granted');
    expect(ending('Accordingly, the interim pre-arrest bail granted to the applicants vide order dated 10.07.2026 is hereby confirmed. 7. The instant Criminal Bail Application stands disposed of.')).toBe('Bail confirmed');
    expect(ending('7- The bail application is dismissed.')).toBe('Bail refused');
  });

  it('a closing "disposed of in the above terms" does not hide the real result', () => {
    expect(ending('17. For the foregoing reasons, the instant criminal jail appeal is dismissed. 18. The instant appeal stands disposed of in the above terms.')).toBe('Dismissed');
    expect(ending('7. Instant petitions stand disposed of in the said terms alongwith pending application(s), if any.')).toBe('Disposed of');
  });

  it('withdrawals, non-prosecution and remands', () => {
    expect(ending('Learned counsel does not press the instant petition, which is dismissed as not pressed.')).toBe('Withdrawn');
    expect(ending('Accordingly, this petition is dismissed for non-prosecution alongwith listed application.')).toBe('Dismissed for non-prosecution');
    expect(ending('The case is remanded to the Family Court to decide afresh. Petition is allowed accordingly.')).toBe('Remanded');
  });

  it('leaves it blank rather than guess', () => {
    expect(ending('The observations made herein are tentative.')).toBe('');
    expect(ending('If the amount is not deposited, the suit shall be dismissed.')).toBe('');
    expect(ending('The appeal is allowed. The connected appeal is dismissed.')).toBe('');
    expect(judgmentOutcome([])).toBe('');
  });

  it('does not take what a court below did for the result', () => {
    expect(ending('These are the reasons for the short order dated 16.11.2026, by which the application was dismissed.')).toBe('');
    expect(ending('The applicants are present on bail; their bail bonds are cancelled and surety stands discharged.')).toBe('');
  });
});

describe('the court’s own record comes first', () => {
  it('tidies the SHC disposal and keeps it', () => {
    expect(normaliseDisposal('Dismissed Merit')).toBe('Dismissed');
    expect(normaliseDisposal('Bail Granted. Merit')).toBe('Bail granted');
    const row = { id: 'shc-1', courtId: 'shc', outcome: 'Allowed Merit' };
    expect(withOutcome(row, ['The petition is dismissed.']).outcome).toBe('Allowed');
  });
  it('fills a blank result from the text, and leaves a row alone when nothing changes', () => {
    const row = { id: 'lhc-1', courtId: 'lhc', outcome: '' };
    expect(withOutcome(row, ['The writ petition having no merits is hereby dismissed.']).outcome).toBe('Dismissed');
    expect(withOutcome(row, ['Nothing decided here.'])).toBe(row);
  });
});
