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

  it('reads the other ways a Bench says it', () => {
    expect(ending('11. For the reasons stated above, this petition is admitted and allowed and the respondents are directed to pay.')).toBe('Allowed');
    expect(ending('10. For reasons recorded above, we allow both these petitions and set aside the impugned orders.')).toBe('Allowed');
    expect(ending('11. For the foregoing reasons, we are thus inclined to partly allow this appeal.')).toBe('Partly allowed');
    expect(ending('11. By allowing the instant writ petition, order dated 03.07.2017 is set aside.')).toBe('Allowed');
    expect(ending('The decision in appeal is unexceptionable. 21. Dismissed.')).toBe('Dismissed');
    expect(ending('Petition fails. Leave declined.')).toBe('Dismissed');
    expect(ending('He is on bail and his sureties are discharged. HBT/434/P Appeal accepted.')).toBe('Allowed');
    expect(ending('The record shall be sent back forthwith. H.B.T./372/P Case remanded.')).toBe('Remanded');
  });

  it('an argument before "therefore" does not hide the decision', () => {
    expect(ending('14- No infirmity or want of jurisdiction could be pointed out, therefore, the instant writ petition is accordingly dismissed.')).toBe('Dismissed');
  });

  it('what only follows from the decision does not replace it', () => {
    expect(ending('Consequently, the revision petition is accepted and the judgments below are set aside. Resultantly, suit of the plaintiff is dismissed with costs.')).toBe('Allowed');
    expect(ending('For the reasons, the appeal is allowed and the appellant is acquitted of the charge. So far as the criminal revision for enhancement of sentence is concerned, the same is dismissed.')).toBe('Acquitted');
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

/** Endings of the judgments named, shortened. */
const read = (caseNo: string, court: string, opening: string, ...end: string[]) => judgmentOutcome([opening, 'Arguments heard. Record perused.', ...end, 'JUDGE'], caseNo, court);

describe('"allowed" that is not a result', () => {
  it('leave to do something, or a refusal of it', () => {
    // sc-c-p-9-2010, sc-c-p-l-a-756-l-2013
    expect(ending('He will ensure that no trespasser in this case is allowed to occupy any portion of the land.', 'Re-list during the next session.')).toBe('');
    expect(ending('It was argued before the High Court that in the petition the respondent be allowed to contest the election. To come up on 3.5.2013.')).toBe('');
    // ihc-64205
    expect(ending('The petitioner in this petition cannot be allowed to blow hot and cold. The petition is not maintainable and, therefore, accordingly dismissed.')).toBe('Dismissed');
    expect(ending('No trespasser in this case can be allowed to occupy the land.')).toBe('');
    expect(ending('This petition cannot be allowed.')).toBe('');
    expect(ending('The order in his appeal cannot be withdrawn at will. This petition is allowed.')).toBe('Allowed');
  });
  it('a result all the same', () => {
    expect(ending('The appeal is allowed to the following extent: the sentence is reduced.')).toBe('Allowed');
    // sc-c-p-l-a-4725-2018
    expect(read('Civil Petition No.4725 of 2018', 'sc', 'Leave to appeal is sought.', 'The respondent cannot be allowed to blow hot and cold. Above are the reasons for the short order of even date whereby this petition was converted into appeal and allowed.')).toBe('Allowed');
    // A High Court quoting the Supreme Court.
    expect(read('W.P No. 47-B of 2018', 'phc', 'Through this petition…', '“These petitions are converted into appeals and allowed.” The writ petition, being bereft of merit, is dismissed.')).toBe('Dismissed');
    expect(ending('The petitioner is allowed to withdraw this petition.')).toBe('Withdrawn');
  });
});

describe('bail, the right way round', () => {
  const asks = 'Through this petition the petitioner seeks post-arrest bail in case FIR No. 1/2013.';
  it('a refusal, whatever else the ending quotes', () => {
    // lhc-20133900, lhc-20135074, phc-3972057636960145954
    expect(read('Criminal Miscellaneous (Bails) 5749-B-13', 'lhc', 'that the petitioner is innocent', 'I am not inclined to grant the extraordinary relief of prearrest bail to the petitioner. The petition is, therefore, dismissed.')).toBe('Bail refused');
    expect(read('Criminal Miscellaneous (Bails) 13864-B-13', 'lhc', 'that the petitioner is innocent', '“Relief of prearrest bail is granted only in those matters where malice is shown.” The petition in hand having no force is hereby dismissed.')).toBe('Bail refused');
    expect(read('Cr.M.B.A No. 28-B of 2018', 'phc', asks, 'In that case the accused was admitted to bail. There being no merit in the petition in hand, it is hereby dismissed.')).toBe('Bail refused');
    expect(read('Crl. Misc. 15581/25', 'lhc', asks, 'The present petition has no force, hence, dismissed.')).toBe('Bail refused');
    // "-B" at Peshawar is the Bannu Bench, not bail.
    expect(read('W.P No. 47-B of 2018', 'phc', 'Through this petition the petitioner seeks his salary.', 'This petition is dismissed.')).toBe('Dismissed');
  });
  it('a petition to cancel bail is allowed or dismissed', () => {
    // phc-15430172651163949266, phc-16880403830357307938, lhc-202320, lhc-20154802, gbsac-272398666352276497
    expect(read('BCA No. 82-B of 2017', 'phc', 'The complainant…', 'This petition is allowed, impugned order of learned lower Court is recalled and bail of respondent is cancelled.')).toBe('Allowed');
    expect(read('B.C.A No. 110-M of 2021', 'phc', 'The complainant…', 'The instant bail cancellation application is found to be meritless, therefore, is hereby dismissed.')).toBe('Dismissed');
    expect(read('Crl. Misc-Cancellation of Bail 2759-B-22', 'lhc', 'The complainant…', 'The petition is accepted and the pre-arrest bail granted to respondent No.1 is cancelled.')).toBe('Allowed');
    expect(read('Crl. Misc. (Bail Cancellation) 12125-B-13', 'lhc', 'The complainant…', 'Once bail is granted by a competent court there must be strong reasons for recalling the same. Consequently, this petition is dismissed.')).toBe('Dismissed');
    expect(read('Cr. Appeal No. 09/2016', 'gbsac', 'This petition is directed against the order whereby the bail was granted.', 'The appeal is allowed and the bail granted to the respondent is hereby cancelled.')).toBe('Allowed');
    // The case number does not say so: sc-c-p-l-a-1885-2017, lhc-20151299
    expect(read('Civil Petition No.1885 of 2017', 'sc', 'NAB seeks cancellation of the bail granted to the respondent.', 'The petition for recall of the order of bail is dismissed and leave declined.')).toBe('Dismissed');
    expect(read('Crl. Misc. (Bail Cancellation) 10730-B-13', 'lhc', '', 'The impugned order is suspended and pre-arrest bail granted to the respondents is recalled. Petition is allowed.')).toBe('Allowed');
  });
  it('bail granted is still read', () => {
    expect(read('Crl. Misc. 3831/21', 'lhc', asks, 'This petition is allowed and the petitioner is admitted to post arrest bail subject to surety. In case of misuse, the complainant may apply for cancellation of bail.')).toBe('Bail granted');
    expect(read('Cr.M B.A No. 12-P of 2018', 'phc', asks, 'The petition is accepted.')).toBe('Bail granted');
    expect(read('CRIMINAL PETITION NO. 245 OF 2023', 'sc', 'The complainant sought cancellation of bail, which the High Court allowed.', 'We convert this petition into appeal, allow it and set aside the impugned judgment. The petitioners are admitted to bail subject to surety.')).toBe('Bail granted');
  });
  it('an acquittal is not a bail result, and a mixed ending is left blank', () => {
    // lhc-20265821
    expect(read('Crl. Appeal 234815/18', 'lhc', 'Appellant (on bail) by counsel.', 'Hence, the instant criminal appeal is allowed and the appellant is acquitted of the charge; he is on bail, and his surety stands discharged.')).toBe('Acquitted');
    expect(read('Criminal Miscellaneous (Bails) 7200-B-15', 'lhc', asks, 'The petition of Tariq is accepted and he is admitted to bail. The petition of Imran is dismissed.')).toBe('');
  });
});

describe('a result in part, and cases heard together', () => {
  it('"allowed partially" and "allowed in part" are partly allowed', () => {
    expect(ending('For what has been discussed above, the instant appeal is allowed partially and the sentence of death is altered to imprisonment for life.')).toBe('Partly allowed');
    expect(ending('Resultantly, this appeal is allowed in part.')).toBe('Partly allowed');
    expect(ending('The petition is allowed to the effect that the respondents shall decide the representation.')).toBe('Allowed');
  });
  it('the case’s own number decides when the appeal is partly allowed and the one beside it dismissed', () => {
    const own = (caseNo: string, ...lines: string[]) => judgmentOutcome(['IN THE LAHORE HIGH COURT', 'Some facts and arguments.', ...lines, 'JUDGE'], caseNo);
    const words = 'Criminal Appeal No. 352 of 2009 is partly allowed. The connected Criminal Appeal No. 341 of 2009 is dismissed.';
    expect(own('Criminal Appeal No. 352 of 2009', words)).toBe('Partly allowed');
    expect(own('Criminal Appeal No. 341 of 2009', words)).toBe('Dismissed');
    expect(own('', words)).toBe('');
  });
  it('reads what the Bench does itself, past "Crl." and "No."', () => {
    expect(ending('For the foregoing reasons, we allow Crl. Appeal No. 80 of 2013 and consequently set aside the conviction.')).toBe('Allowed');
    expect(ending('For the foregoing reasons, we dismiss Criminal Appeal No. 352 of 2009.')).toBe('Dismissed');
    expect(ending('I am inclined to confirm the ad-interim pre-arrest bail granted to the petitioner.')).toBe('Bail confirmed');
  });
  it('an earlier case that "has been dismissed" is not this one', () => {
    expect(ending('The petitioner relied on W.P. No. 5965/97, which has been dismissed. The instant petition is allowed.')).toBe('Allowed');
    expect(ending('As a corollary of the above discussion, this petition is dismissed.')).toBe('Dismissed');
  });
});

describe('an earlier remand', () => {
  it('is not the result', () => {
    // lhc-20229725, phc-11514298451543528872, lhc-20133617
    expect(ending('The matter was remanded to the trial Court by this Court in 2010. For the reasons above, the appeal is dismissed.')).toBe('Dismissed');
    expect(ending('The case has rightly been remanded to the trial Court. This revision petition being without any substance is hereby dismissed.')).toBe('Dismissed');
    expect(ending('The case cannot be remanded merely for that reason. The writ petition is without merit and the same is hereby dismissed.')).toBe('Dismissed');
  });
  it('a real one still is', () => {
    expect(ending('These appeals are allowed. The orders are set aside and both suits are remanded to the trial court. ')).toBe('Remanded');
    expect(ending('The impugned order is set aside and the case remanded to the learned trial Court.')).toBe('Remanded');
    expect(ending('The case is remanded to the trial Court. The connected application is dismissed.')).toBe('Remanded');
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
