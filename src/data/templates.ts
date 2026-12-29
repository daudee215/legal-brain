/**
 * More built-in drafting templates: the court papers and letters a Pakistani practice files most often.
 *
 * Each one cites only provisions checked against the official text in public/statutes/full (CrPC, CPC,
 * Specific Relief, Succession, Guardians and Wards, Family Courts, Illegal Dispossession, FIRF, Punjab
 * Rented Premises, Limitation, Constitution, Punjab Partition of Immovable Property); the Punjab Service Tribunals Act is not in that set and is cited by section only.
 * They are starting points for a lawyer to adapt, not finished pleadings: every fact, ground and prayer
 * is a blank to fill. Field keys match the ones "Fill from a case" knows (court, petitioner, plaintiff,
 * defendant, respondents, appellant, applicant, client, case_title, suit_no, advocate).
 */
import type { DraftTemplate, TemplateField } from '../types';

const text = (key: string, label: string): TemplateField => ({ key, label, type: 'text' });
const area = (key: string, label: string): TemplateField => ({ key, label, type: 'textarea' });
const date = (key: string, label: string): TemplateField => ({ key, label, type: 'date' });

const COURT = text('court', 'Court');
const ADVOCATE = text('advocate', 'Advocate');
const FIR = [text('fir_no', 'FIR No. & date'), text('police_station', 'Police Station'), text('offence', 'Offence (sections)')];
const FIR_LINE = 'FIR No. {{fir_no}}, Police Station {{police_station}}, Offence u/s {{offence}}';
const SIGN = `Through
{{advocate}}
Advocate`;
const SIGN_HC = `Through
{{advocate}}
Advocate High Court`;
const VERIFY = `VERIFICATION
Verified on oath at __________ on this ____ day of __________ 20__ that the contents of the above paragraphs are true and correct to the best of my knowledge and belief and nothing has been concealed.

                                                  Deponent`;
/** For an application whose items are lettered, not numbered paragraphs. */
const VERIFY_APPLICATION = VERIFY.replace('the above paragraphs', 'the above application');

export const moreTemplates: DraftTemplate[] = [
  // ── Criminal ────────────────────────────────────────────────────────────────
  {
    id: 't-pre-arrest-bail', title: 'Pre-arrest Bail Petition u/s 498 CrPC', category: 'Criminal', court: 'High Court / Court of Session',
    fields: [COURT, text('petitioner', 'Petitioner (accused)'), ...FIR, area('malafide', 'Mala fide / ulterior motive of the complainant or police'), area('grounds', 'Other grounds'), ADVOCATE],
    body: `IN THE {{court}}

Criminal Miscellaneous No. ______ / 20__

{{petitioner}}  ......... Petitioner
VERSUS
The State, etc.  ......... Respondents

${FIR_LINE}

PETITION UNDER SECTION 498 Cr.P.C. FOR GRANT OF PRE-ARREST BAIL

Respectfully Sheweth:

1. That the petitioner has been falsely implicated in the above-mentioned FIR and apprehends his arrest at the hands of the police.

2. That the arrest of the petitioner is sought for ulterior motives and with mala fide intention, as under:
{{malafide}}

3. GROUNDS:
{{grounds}}

4. That the petitioner is ready to join the investigation and to furnish surety to the satisfaction of this Honourable Court.

PRAYER
It is, therefore, most respectfully prayed that the petitioner may kindly be granted ad-interim pre-arrest bail, and the same may be confirmed after notice to the respondents.

${SIGN}`,
  },
  {
    id: 't-suspension-426', title: 'Application for Suspension of Sentence u/s 426 CrPC', category: 'Criminal', court: 'High Court',
    fields: [COURT, text('appeal_no', 'Criminal Appeal No.'), text('appellant', 'Appellant (convict)'), text('convicting_court', 'Convicting court'), date('judgment_date', 'Date of judgment'), text('sentence', 'Sentence awarded'), area('grounds', 'Grounds'), ADVOCATE],
    body: `IN THE {{court}}

Criminal Miscellaneous No. ______ / 20__
In Criminal Appeal No. {{appeal_no}}

{{appellant}}  ......... Appellant
VERSUS
The State, etc.  ......... Respondents

APPLICATION UNDER SECTION 426 Cr.P.C. FOR SUSPENSION OF SENTENCE AND RELEASE OF THE APPELLANT ON BAIL

Respectfully Sheweth:

1. That the appellant was convicted by the {{convicting_court}} vide judgment dated {{judgment_date}} and sentenced to {{sentence}}.

2. That the appellant has filed the above appeal, which is pending adjudication before this Honourable Court and is not likely to be decided in the near future.

3. GROUNDS:
{{grounds}}

PRAYER
It is, therefore, most respectfully prayed that the sentence of the appellant may kindly be suspended during the pendency of the appeal and the appellant be released on bail.

${SIGN_HC}`,
  },
  {
    id: 't-justice-peace-22a', title: 'Application u/s 22-A(6) CrPC for Registration of FIR', category: 'Criminal', court: 'Ex-officio Justice of the Peace',
    fields: [text('court', 'Court (Sessions Judge / Additional Sessions Judge)'), text('petitioner', 'Petitioner'), area('respondents', 'Respondents (SHO, accused persons)'), text('police_station', 'Police Station'), area('occurrence', 'Occurrence (date, place, what happened)'), text('offence', 'Offences disclosed (sections)'), area('approach', 'How the police were approached'), ADVOCATE],
    body: `IN THE COURT OF {{court}}, EX-OFFICIO JUSTICE OF THE PEACE

{{petitioner}}  ......... Petitioner
VERSUS
{{respondents}}  ......... Respondents

APPLICATION UNDER SECTIONS 22-A(6) AND 22-B Cr.P.C. FOR A DIRECTION TO REGISTER A CRIMINAL CASE

Respectfully Sheweth:

1. That the occurrence took place as under:
{{occurrence}}

2. That the above facts disclose the commission of cognizable offences under sections {{offence}}.

3. That the petitioner approached the SHO, Police Station {{police_station}}, but the case has not been registered:
{{approach}}

4. That the refusal to register the case is illegal, as the SHO is bound under section 154 Cr.P.C. to record information disclosing a cognizable offence.

PRAYER
It is, therefore, most respectfully prayed that the SHO, Police Station {{police_station}}, may kindly be directed to record the statement of the petitioner and to proceed in accordance with law.

${SIGN}`,
  },
  {
    id: 't-private-complaint', title: 'Private Complaint u/s 200 CrPC', category: 'Criminal', court: 'Court of Session / Magistrate',
    fields: [COURT, text('complainant', 'Complainant'), area('accused', 'Accused persons (names, parentage, addresses)'), text('offence', 'Offences (sections)'), text('police_station', 'Police Station (area)'), area('facts', 'Facts of the occurrence'), area('witnesses', 'Witnesses'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

{{complainant}}  ......... Complainant
VERSUS
{{accused}}  ......... Accused

PRIVATE COMPLAINT UNDER SECTION 200 Cr.P.C. FOR OFFENCES UNDER SECTIONS {{offence}}
(Police Station {{police_station}})

Respectfully Sheweth:

1. FACTS:
{{facts}}

2. That the occurrence was witnessed by the following persons, who will be produced in support of this complaint:
{{witnesses}}

3. That the accused have committed the above offences, which are triable by this Honourable Court within whose jurisdiction the occurrence took place.

PRAYER
It is, therefore, most respectfully prayed that after recording the statement of the complainant and the evidence, the accused may kindly be summoned, tried and punished in accordance with law.

${SIGN}`,
  },
  {
    id: 't-superdari-516a', title: 'Application for Custody of Property (Superdari) u/s 516-A CrPC', category: 'Criminal', court: 'Magistrate / Court of Session',
    fields: [COURT, text('applicant', 'Applicant (owner)'), ...FIR, area('property', 'Property (e.g. vehicle: make, registration, chassis and engine no.)'), area('ownership', 'Proof of ownership'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

{{applicant}}  ......... Applicant
VERSUS
The State  ......... Respondent

${FIR_LINE}

APPLICATION UNDER SECTION 516-A Cr.P.C. FOR CUSTODY OF CASE PROPERTY ON SUPERDARI

Respectfully Sheweth:

1. That the following property has been taken into possession by the police in the above case:
{{property}}

2. That the applicant is its lawful owner:
{{ownership}}

3. That the property is lying in the open at the police station and is deteriorating, and it is not required for any purpose of the investigation.

4. That the applicant undertakes to produce the property before the Court whenever directed and not to alter or transfer it during the trial.

PRAYER
It is, therefore, most respectfully prayed that the above property may kindly be handed over to the applicant on superdari, on such terms as this Honourable Court thinks fit.

${SIGN}`,
  },
  {
    id: 't-acquittal', title: 'Application for Acquittal u/s 249-A / 265-K CrPC', category: 'Criminal', court: 'Magistrate / Court of Session',
    fields: [COURT, text('case_no', 'Case No.'), text('applicant', 'Applicant (accused)'), ...FIR, text('section', 'Section (249-A before a Magistrate, 265-K before a Court of Session)'), area('grounds', 'Why there is no probability of conviction'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

Case No. {{case_no}}
The State  VERSUS  {{applicant}}
${FIR_LINE}

APPLICATION UNDER SECTION {{section}} Cr.P.C. FOR ACQUITTAL OF THE ACCUSED

Respectfully Sheweth:

1. That the applicant is facing trial in the above case.

2. That the charge against the applicant is groundless and there is no probability of his conviction of any offence, for the following reasons:
{{grounds}}

3. That continuing the trial would be an abuse of the process of the Court.

PRAYER
It is, therefore, most respectfully prayed that the applicant may kindly be acquitted of the charge.

${SIGN}`,
  },
  {
    id: 't-crl-appeal-410', title: 'Criminal Appeal against Conviction u/s 410 CrPC', category: 'Criminal', court: 'High Court',
    fields: [COURT, text('appellant', 'Appellant (convict)'), text('convicting_court', 'Court of Session that convicted'), text('case_no', 'Sessions Case No.'), date('judgment_date', 'Date of judgment'), text('offence', 'Offence (sections)'), text('sentence', 'Sentence awarded'), area('grounds', 'Grounds of appeal'), ADVOCATE],
    body: `IN THE {{court}}

Criminal Appeal No. ______ / 20__

{{appellant}}  ......... Appellant
VERSUS
The State, etc.  ......... Respondents

CRIMINAL APPEAL UNDER SECTION 410 Cr.P.C. AGAINST THE JUDGMENT DATED {{judgment_date}} PASSED BY THE {{convicting_court}} IN SESSIONS CASE No. {{case_no}}, WHEREBY THE APPELLANT WAS CONVICTED UNDER SECTIONS {{offence}} AND SENTENCED TO {{sentence}}

Respectfully Sheweth:

1. That the appellant was tried and convicted as stated above. A certified copy of the impugned judgment is attached.

2. GROUNDS:
{{grounds}}

PRAYER
It is, therefore, most respectfully prayed that the appeal may kindly be accepted, the impugned judgment set aside, and the appellant acquitted of the charge.

${SIGN_HC}`,
  },
  {
    id: 't-acquittal-appeal-417', title: 'Criminal Appeal against Acquittal u/s 417(2A) CrPC', category: 'Criminal', court: 'High Court',
    fields: [COURT, text('appellant', 'Appellant (person aggrieved)'), text('respondents', 'Respondents (accused acquitted, and the State)'), ...FIR, text('trial_court', 'Court that acquitted'), date('acquittal_date', 'Date of the order of acquittal'), area('grounds', 'Grounds (misreading or non-reading of evidence, etc.)'), ADVOCATE],
    body: `IN THE {{court}}

Criminal Appeal No. ______ / 20__

{{appellant}}  ......... Appellant
VERSUS
{{respondents}}  ......... Respondents

${FIR_LINE}

APPEAL UNDER SECTION 417(2A) Cr.P.C. AGAINST THE ORDER OF ACQUITTAL DATED {{acquittal_date}} PASSED BY {{trial_court}}

Respectfully Sheweth:

1. That by the impugned order dated {{acquittal_date}}, the learned {{trial_court}} acquitted the respondents of the charge. A certified copy is attached.

2. That the appellant is a person aggrieved by the order of acquittal, and this appeal is filed within thirty days of it, excluding the time taken to obtain the certified copy.

3. GROUNDS:
{{grounds}}

4. That the impugned order is perverse, arbitrary and based on misreading and non-reading of the evidence on record, and has resulted in a miscarriage of justice.

PRAYER
It is, therefore, most respectfully prayed that this appeal may kindly be accepted, the impugned order of acquittal set aside, and the respondents convicted and sentenced in accordance with law.

${SIGN_HC}`,
  },
  {
    id: 't-crl-revision', title: 'Criminal Revision u/ss 435/439 CrPC', category: 'Criminal', court: 'High Court',
    fields: [COURT, text('petitioner', 'Petitioner'), area('respondents', 'Respondents'), text('impugned', 'Impugned order (court, date)'), area('grounds', 'Grounds'), ADVOCATE],
    body: `IN THE {{court}}

Criminal Revision No. ______ / 20__

{{petitioner}}  ......... Petitioner
VERSUS
{{respondents}}  ......... Respondents

CRIMINAL REVISION UNDER SECTIONS 435 AND 439 Cr.P.C. AGAINST THE ORDER {{impugned}}

Respectfully Sheweth:

1. That the impugned order is illegal, improper and against the record. A certified copy is attached.

2. GROUNDS:
{{grounds}}

PRAYER
It is, therefore, most respectfully prayed that the record may kindly be called for and the impugned order set aside.

${SIGN_HC}`,
  },
  {
    id: 't-quashment-561a', title: 'Petition u/s 561-A CrPC for Quashing of Proceedings', category: 'Criminal', court: 'High Court',
    fields: [COURT, text('petitioner', 'Petitioner (accused)'), area('respondents', 'Respondents'), ...FIR, area('grounds', 'Why the proceedings are an abuse of process'), ADVOCATE],
    body: `IN THE {{court}}

Criminal Miscellaneous No. ______ / 20__

{{petitioner}}  ......... Petitioner
VERSUS
{{respondents}}  ......... Respondents

${FIR_LINE}

PETITION UNDER SECTION 561-A Cr.P.C. FOR QUASHING OF THE FIR AND THE PROCEEDINGS ARISING OUT OF IT

Respectfully Sheweth:

1. That the above FIR has been registered against the petitioner. A copy is attached.

2. GROUNDS:
{{grounds}}

3. That allowing the proceedings to continue would be an abuse of the process of the Court, and the inherent power of this Honourable Court is needed to secure the ends of justice.

PRAYER
It is, therefore, most respectfully prayed that the FIR and all proceedings arising out of it may kindly be quashed.

${SIGN_HC}`,
  },
  {
    id: 't-bail-cancellation', title: 'Petition for Cancellation of Bail u/s 497(5) CrPC', category: 'Criminal', court: 'High Court / Court of Session',
    fields: [COURT, text('petitioner', 'Petitioner (complainant)'), area('respondents', 'Respondents (accused and the State)'), ...FIR, text('bail_order', 'Bail order (court, date)'), area('grounds', 'Grounds (misuse of bail, threats, order perverse, etc.)'), ADVOCATE],
    body: `IN THE {{court}}

Criminal Miscellaneous No. ______ / 20__

{{petitioner}}  ......... Petitioner
VERSUS
{{respondents}}  ......... Respondents

${FIR_LINE}

PETITION UNDER SECTION 497(5) Cr.P.C. FOR CANCELLATION OF BAIL GRANTED VIDE ORDER {{bail_order}}

Respectfully Sheweth:

1. That the respondent-accused was granted bail by the above order. A certified copy is attached.

2. GROUNDS:
{{grounds}}

PRAYER
It is, therefore, most respectfully prayed that the bail granted to the respondent-accused may kindly be cancelled and he be taken into custody.

${SIGN}`,
  },
  {
    id: 't-compromise-345', title: 'Application for Acquittal on Compromise u/s 345 CrPC', category: 'Criminal', court: 'Any Criminal Court',
    fields: [COURT, text('case_no', 'Case No.'), text('accused', 'Accused'), text('complainant', 'Complainant / legal heirs'), ...FIR, area('terms', 'Terms of the compromise'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

Case No. {{case_no}}
The State  VERSUS  {{accused}}
${FIR_LINE}

APPLICATION UNDER SECTION 345 Cr.P.C. FOR ACQUITTAL OF THE ACCUSED ON THE BASIS OF COMPROMISE

Respectfully Sheweth:

1. That the parties have compromised the matter outside the Court, with the intervention of respectable persons, out of their free will and without any pressure, on the following terms:
{{terms}}

2. That the complainant ({{complainant}}) has forgiven the accused in the name of Allah Almighty and has no objection to his acquittal. The compromise deed and the affidavits are attached, and the complainant (and every legal heir, where required) will appear to record their statements.

3. That the offences are compoundable, and where permission of the Court is required under section 345(2) Cr.P.C., it is prayed for.

PRAYER
It is, therefore, most respectfully prayed that the compromise may kindly be accepted and the accused acquitted of the charge.

${SIGN}`,
  },
  {
    id: 't-habeas-491', title: 'Habeas Corpus Petition u/s 491 CrPC', category: 'Criminal', court: 'High Court',
    fields: [COURT, text('petitioner', 'Petitioner'), text('detenu', 'Detenu (name, relation to petitioner)'), area('respondents', 'Respondents'), area('detention', 'Detention (where, since when, by whom)'), ADVOCATE],
    body: `IN THE {{court}}

Criminal Miscellaneous No. ______ / 20__

{{petitioner}}  ......... Petitioner
VERSUS
{{respondents}}  ......... Respondents

PETITION UNDER SECTION 491 Cr.P.C. FOR RECOVERY AND PRODUCTION OF {{detenu}}

Respectfully Sheweth:

1. That {{detenu}} is being held in illegal and improper custody as under:
{{detention}}

2. That the detenu is not wanted in any criminal case, and no lawful order for the detention has been made.

PRAYER
It is, therefore, most respectfully prayed that the respondents may kindly be directed to produce the detenu before this Honourable Court, and that the detenu be set at liberty.

${SIGN_HC}`,
  },
  {
    id: 't-illegal-dispossession', title: 'Complaint under the Illegal Dispossession Act, 2005', category: 'Criminal', court: 'Court of Session',
    fields: [COURT, text('complainant', 'Complainant (owner / lawful occupier)'), area('accused', 'Accused persons'), area('property', 'Property (description, khasra / plot no., location)'), area('facts', 'How the complainant was dispossessed'), area('witnesses', 'Witnesses'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

{{complainant}}  ......... Complainant
VERSUS
{{accused}}  ......... Accused

COMPLAINT UNDER SECTIONS 3 AND 4 OF THE ILLEGAL DISPOSSESSION ACT, 2005

Respectfully Sheweth:

1. That the complainant is the owner / lawful occupier of the following property:
{{property}}

2. That the accused, without any lawful authority, entered upon the property and dispossessed the complainant, as under:
{{facts}}

3. That the occurrence was witnessed by:
{{witnesses}}

4. That the accused have committed an offence under section 3 of the Act, triable by this Honourable Court under section 4.

PRAYER
It is, therefore, most respectfully prayed that:
(a) the police may be directed to investigate under section 5 of the Act;
(b) the accused may be summoned, tried and punished;
(c) possession may be restored to the complainant as interim relief under section 7, and finally under section 8.

${SIGN}`,
  },

  // ── Civil ───────────────────────────────────────────────────────────────────
  {
    id: 't-summary-suit-o37', title: 'Summary Suit for Recovery under Order XXXVII CPC', category: 'Civil', court: 'District Court',
    fields: [COURT, text('plaintiff', 'Plaintiff'), text('defendant', 'Defendant'), area('instrument', 'Negotiable instrument (cheque / pronote: number, date, amount, bank)'), text('amount', 'Amount claimed (Rs)'), area('facts', 'Facts (consideration, presentation, dishonour)'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

{{plaintiff}}  ......... Plaintiff
VERSUS
{{defendant}}  ......... Defendant

SUIT FOR RECOVERY OF Rs. {{amount}} UNDER ORDER XXXVII RULES 1 AND 2 OF THE CODE OF CIVIL PROCEDURE, 1908

Respectfully Sheweth:

1. That the defendant issued the following negotiable instrument in favour of the plaintiff:
{{instrument}}

2. FACTS:
{{facts}}

3. That the defendant is liable to pay the plaintiff Rs. {{amount}}, which he has failed to pay despite demand.

4. That the cause of action arose within the territorial jurisdiction of this Honourable Court. The suit is valued at Rs. {{amount}} for the purposes of court fee and jurisdiction, and the requisite court fee is affixed.

PRAYER
It is, therefore, most respectfully prayed that a decree for Rs. {{amount}}, with costs and such profit / markup as the Court thinks fit, may kindly be passed in favour of the plaintiff and against the defendant.

${SIGN}

${VERIFY}`,
  },
  {
    id: 't-specific-performance', title: 'Suit for Specific Performance of Agreement to Sell', category: 'Civil', court: 'Civil Court',
    fields: [COURT, text('plaintiff', 'Plaintiff (buyer)'), text('defendant', 'Defendant (seller)'), area('agreement', 'Agreement (date, price, earnest money paid, time for completion)'), area('property', 'Suit property'), area('facts', 'Facts (payments, demands, refusal)'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

{{plaintiff}}  ......... Plaintiff
VERSUS
{{defendant}}  ......... Defendant

SUIT FOR SPECIFIC PERFORMANCE OF AGREEMENT TO SELL AND PERMANENT INJUNCTION

Respectfully Sheweth:

1. That the defendant agreed to sell the following property to the plaintiff:
{{property}}

2. That the agreement was as under:
{{agreement}}

3. FACTS:
{{facts}}

4. That the plaintiff has always been, and still is, ready and willing to perform his part of the agreement and to pay the balance sale price.

5. That the cause of action arose within the territorial jurisdiction of this Honourable Court and the suit is within time.

PRAYER
It is, therefore, most respectfully prayed that a decree may kindly be passed:
(a) for specific performance of the agreement, directing the defendant to receive the balance price and execute and register the sale deed in favour of the plaintiff, failing which the Court may execute it;
(b) permanently restraining the defendant from alienating the suit property or creating any third-party interest in it;
(c) with costs, and any other relief the Court thinks fit.

${SIGN}

${VERIFY}`,
  },
  {
    id: 't-possession-suit', title: 'Suit for Possession of Immovable Property (s.8 Specific Relief Act)', category: 'Civil', court: 'Civil Court',
    fields: [COURT, text('plaintiff', 'Plaintiff'), text('defendant', 'Defendant'), area('property', 'Suit property'), area('title', "Plaintiff's title"), area('facts', 'How the defendant came into possession'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

{{plaintiff}}  ......... Plaintiff
VERSUS
{{defendant}}  ......... Defendant

SUIT FOR POSSESSION UNDER SECTION 8 OF THE SPECIFIC RELIEF ACT, 1877, AND FOR MESNE PROFITS

Respectfully Sheweth:

1. That the plaintiff is the owner of the following property:
{{property}}

2. TITLE:
{{title}}

3. That the defendant is in unlawful possession of the suit property:
{{facts}}

4. That the defendant has no right to retain possession and has refused to deliver it despite demand.

5. That the cause of action arose within the territorial jurisdiction of this Honourable Court, where the property is situated.

PRAYER
It is, therefore, most respectfully prayed that a decree for possession of the suit property may kindly be passed in favour of the plaintiff, together with mesne profits and costs.

${SIGN}

${VERIFY}`,
  },
  {
    id: 't-temp-injunction', title: 'Application for Temporary Injunction under Order XXXIX Rules 1 & 2 CPC', category: 'Civil', court: 'Civil Court',
    fields: [COURT, text('suit_no', 'Suit No.'), text('plaintiff', 'Plaintiff'), text('defendant', 'Defendant'), area('threat', 'What the defendant threatens to do'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

Suit No. {{suit_no}}

{{plaintiff}}  ......... Plaintiff
VERSUS
{{defendant}}  ......... Defendant

APPLICATION UNDER ORDER XXXIX RULES 1 AND 2 READ WITH SECTION 151 CPC FOR GRANT OF TEMPORARY INJUNCTION

Respectfully Sheweth:

1. That the plaintiff has filed the above suit, which is pending before this Honourable Court. Its contents may be read as part of this application.

2. That the defendant is threatening as under:
{{threat}}

3. That the plaintiff has a good prima facie case, the balance of convenience lies in his favour, and he will suffer irreparable loss if the injunction is refused.

PRAYER
It is, therefore, most respectfully prayed that the defendant may kindly be restrained from the above acts until the final decision of the suit, and ad-interim relief be granted in the meantime.

${SIGN}`,
  },
  {
    id: 't-o7r11', title: 'Application under Order VII Rule 11 CPC for Rejection of Plaint', category: 'Civil', court: 'Civil Court',
    fields: [COURT, text('suit_no', 'Suit No.'), text('plaintiff', 'Plaintiff'), text('defendant', 'Defendant (applicant)'), area('grounds', 'Grounds (no cause of action, undervalued, insufficiently stamped, barred by law)'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

Suit No. {{suit_no}}

{{plaintiff}}  ......... Plaintiff
VERSUS
{{defendant}}  ......... Defendant

APPLICATION UNDER ORDER VII RULE 11 CPC FOR REJECTION OF THE PLAINT

Respectfully Sheweth:

1. That the plaintiff has filed the above suit against the defendant.

2. That the plaint is liable to be rejected on the following grounds:
{{grounds}}

PRAYER
It is, therefore, most respectfully prayed that the plaint may kindly be rejected with costs.

${SIGN}`,
  },
  {
    id: 't-s12-2', title: 'Application u/s 12(2) CPC to Set Aside Judgment and Decree', category: 'Civil', court: 'Civil Court',
    fields: [COURT, text('suit_no', 'Suit No.'), text('applicant', 'Applicant'), text('plaintiff', 'Plaintiff'), text('defendant', 'Defendant'), date('decree_date', 'Date of judgment and decree'), area('fraud', 'Fraud, misrepresentation or want of jurisdiction'), text('knowledge', 'When and how the applicant learnt of the decree'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

In Suit No. {{suit_no}}
{{plaintiff}}  VERSUS  {{defendant}}

{{applicant}}  ......... Applicant

APPLICATION UNDER SECTION 12(2) CPC FOR SETTING ASIDE THE JUDGMENT AND DECREE DATED {{decree_date}}

Respectfully Sheweth:

1. That the above judgment and decree were passed by this Honourable Court on {{decree_date}}.

2. That the judgment and decree were obtained by fraud and misrepresentation, as under:
{{fraud}}

3. That the applicant learnt of the decree {{knowledge}}, and this application is within time.

PRAYER
It is, therefore, most respectfully prayed that the judgment and decree dated {{decree_date}} may kindly be set aside and the suit decided afresh after hearing the applicant.

${SIGN}`,
  },
  {
    id: 't-o9r13', title: 'Application under Order IX Rule 13 CPC to Set Aside Ex Parte Decree', category: 'Civil', court: 'Civil Court',
    fields: [COURT, text('suit_no', 'Suit No.'), text('plaintiff', 'Plaintiff'), text('defendant', 'Defendant (applicant)'), date('decree_date', 'Date of ex parte decree'), text('knowledge', 'When the defendant learnt of it'), area('reasons', 'Why summons was not served / sufficient cause for absence'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

Suit No. {{suit_no}}

{{plaintiff}}  ......... Plaintiff
VERSUS
{{defendant}}  ......... Defendant

APPLICATION UNDER ORDER IX RULE 13 CPC FOR SETTING ASIDE THE EX PARTE DECREE DATED {{decree_date}}

Respectfully Sheweth:

1. That an ex parte decree was passed against the defendant on {{decree_date}}.

2. That the summons was not duly served on the defendant / the defendant was prevented by sufficient cause from appearing, as under:
{{reasons}}

3. That the defendant learnt of the decree {{knowledge}}, and this application is within time.

4. That the defendant has a good defence on merits and will suffer irreparable loss if the decree stands.

PRAYER
It is, therefore, most respectfully prayed that the ex parte decree may kindly be set aside and the defendant allowed to defend the suit.

${SIGN}`,
  },
  {
    id: 't-civil-revision-115', title: 'Civil Revision u/s 115 CPC', category: 'Civil', court: 'High Court',
    fields: [COURT, text('petitioner', 'Petitioner'), area('respondents', 'Respondents'), area('impugned', 'Impugned judgments / orders (courts, dates)'), area('grounds', 'Grounds (no jurisdiction, failure to exercise it, illegality or material irregularity)'), ADVOCATE],
    body: `IN THE {{court}}

Civil Revision No. ______ / 20__

{{petitioner}}  ......... Petitioner
VERSUS
{{respondents}}  ......... Respondents

CIVIL REVISION UNDER SECTION 115 CPC AGAINST:
{{impugned}}

Respectfully Sheweth:

1. That the facts giving rise to this revision are stated in the impugned judgments, certified copies of which are attached.

2. GROUNDS:
{{grounds}}

PRAYER
It is, therefore, most respectfully prayed that the revision may kindly be accepted and the impugned judgments / orders set aside.

${SIGN_HC}`,
  },
  {
    id: 't-civil-appeal-96', title: 'Civil Appeal against Decree u/s 96 CPC', category: 'Civil', court: 'District Court / High Court',
    fields: [COURT, text('appellant', 'Appellant'), area('respondents', 'Respondents'), text('trial_court', 'Trial court'), text('suit_no', 'Suit No.'), date('decree_date', 'Date of judgment and decree'), area('grounds', 'Grounds of appeal'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

Civil Appeal No. ______ / 20__

{{appellant}}  ......... Appellant
VERSUS
{{respondents}}  ......... Respondents

APPEAL UNDER SECTION 96 READ WITH ORDER XLI CPC AGAINST THE JUDGMENT AND DECREE DATED {{decree_date}} PASSED BY THE {{trial_court}} IN SUIT No. {{suit_no}}

Respectfully Sheweth:

1. That the facts are stated in the impugned judgment. Certified copies of the judgment and decree are attached.

2. GROUNDS:
{{grounds}}

PRAYER
It is, therefore, most respectfully prayed that the appeal may kindly be accepted and the impugned judgment and decree set aside, with costs throughout.

${SIGN}`,
  },
  {
    id: 't-execution-o21', title: 'Execution Petition under Order XXI Rule 11 CPC', category: 'Civil', court: 'Civil Court',
    fields: [COURT, text('decree_holder', 'Decree-holder'), text('judgment_debtor', 'Judgment-debtor'), text('suit_no', 'Suit No.'), date('decree_date', 'Date of decree'), area('relief', 'Relief granted by the decree'), text('appeal', 'Any appeal against the decree'), text('paid', 'Payment or adjustment made, if any'), text('previous', 'Previous applications for execution'), area('mode', 'Mode of execution sought (attachment, arrest, delivery of possession)'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

Execution Petition No. ______ / 20__

{{decree_holder}}  ......... Decree-holder
VERSUS
{{judgment_debtor}}  ......... Judgment-debtor

APPLICATION UNDER ORDER XXI RULE 11 CPC FOR EXECUTION OF THE DECREE DATED {{decree_date}}

(a) Number of suit: {{suit_no}}
(b) Names of parties: {{decree_holder}} versus {{judgment_debtor}}
(c) Date of decree: {{decree_date}}
(d) Whether any appeal was preferred: {{appeal}}
(e) Payment or adjustment made: {{paid}}
(f) Previous applications for execution: {{previous}}
(g) Relief granted / amount with interest due under the decree:
{{relief}}
(h) Costs awarded: as per decree
(i) Against whom execution is sought: {{judgment_debtor}}
(j) Mode in which the assistance of the Court is required:
{{mode}}

The decree-holder prays that the decree may be executed in the above manner.

${SIGN}

${VERIFY_APPLICATION}`,
  },
  {
    id: 't-condonation', title: 'Application u/s 5 Limitation Act for Condonation of Delay', category: 'Civil', court: 'Any Court',
    fields: [COURT, text('case_title', 'Case title'), text('applicant', 'Applicant'), text('filed', 'Appeal / application filed'), text('delay', 'Delay (days)'), area('reasons', 'Explanation for each day of delay'), ADVOCATE],
    body: `IN THE {{court}}

In the matter of: {{case_title}}

{{applicant}}  ......... Applicant

APPLICATION UNDER SECTION 5 OF THE LIMITATION ACT, 1908 FOR CONDONATION OF DELAY OF {{delay}} DAYS IN FILING THE {{filed}}

Respectfully Sheweth:

1. That the applicant has filed the accompanying {{filed}}, which is delayed by {{delay}} days.

2. That the delay was not intentional or deliberate; the applicant was prevented by sufficient cause, as under:
{{reasons}}

3. That the applicant has a good case on merits, and the matter deserves to be decided on merits rather than on technicalities.

PRAYER
It is, therefore, most respectfully prayed that the delay of {{delay}} days may kindly be condoned.

${SIGN}`,
  },
  {
    id: 't-leave-to-defend', title: 'Application for Leave to Defend under Order XXXVII Rule 3 CPC', category: 'Civil', court: 'District Court',
    fields: [COURT, text('suit_no', 'Suit No.'), text('plaintiff', 'Plaintiff'), text('defendant', 'Defendant (applicant)'), date('service_date', 'Date summons was served'), area('defence', 'Substantial defence / triable issues'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

Suit No. {{suit_no}}

{{plaintiff}}  ......... Plaintiff
VERSUS
{{defendant}}  ......... Defendant

APPLICATION UNDER ORDER XXXVII RULE 3 CPC FOR LEAVE TO APPEAR AND DEFEND THE SUIT

Respectfully Sheweth:

1. That the summons in the above suit was served on the defendant on {{service_date}}, and this application is within time.

2. That the defendant has a substantial defence, and the suit raises triable issues, as under:
{{defence}}

3. An affidavit of the defendant in support of the above facts is attached.

PRAYER
It is, therefore, most respectfully prayed that the defendant may kindly be granted unconditional leave to appear and defend the suit.

${SIGN}`,
  },
  {
    id: 't-succession-cert', title: 'Petition for Succession Certificate u/s 372 Succession Act', category: 'Civil', court: 'Court of District Judge',
    fields: [COURT, text('petitioner', 'Petitioner'), text('deceased', 'Deceased'), date('death_date', 'Date of death'), text('residence', 'Ordinary residence of the deceased'), area('heirs', 'Legal heirs and their residences'), text('right', 'Right in which the petitioner claims'), area('debts', 'Debts and securities (bank accounts, certificates, shares, amounts)'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

Succession Petition No. ______ / 20__

{{petitioner}}  ......... Petitioner

PETITION UNDER SECTION 372 OF THE SUCCESSION ACT, 1925 FOR GRANT OF SUCCESSION CERTIFICATE IN RESPECT OF THE DEBTS AND SECURITIES OF {{deceased}} (DECEASED)

Respectfully Sheweth:

(a) Time of death: {{deceased}} died on {{death_date}}.
(b) Ordinary residence at the time of death: {{residence}}, within the jurisdiction of this Honourable Court.
(c) Family and near relatives of the deceased, with their residences:
{{heirs}}
(d) Right in which the petitioner claims: {{right}}
(e) There is no impediment under section 370 or any other provision of the Act, or any other law, to the grant of the certificate.
(f) Debts and securities for which the certificate is applied for:
{{debts}}

PRAYER
It is, therefore, most respectfully prayed that a succession certificate may kindly be granted to the petitioner in respect of the above debts and securities.

${SIGN}

${VERIFY}`,
  },
  {
    id: 't-legal-notice', title: 'Legal Notice', category: 'Civil', court: 'Out of court',
    fields: [date('date', 'Date'), area('recipient', 'To (name and address)'), text('client', 'On behalf of (client)'), area('facts', 'Facts'), area('demand', 'Demand'), text('days', 'Days allowed to comply'), ADVOCATE],
    body: `LEGAL NOTICE

Dated: {{date}}

To:
{{recipient}}

Subject: LEGAL NOTICE ON BEHALF OF {{client}}

Under instructions from and on behalf of my client, {{client}}, I serve upon you the following notice:

1. FACTS:
{{facts}}

2. You are hereby called upon to:
{{demand}}

3. Within {{days}} days of receipt of this notice. If you fail to do so, my client shall be constrained to initiate appropriate civil and / or criminal proceedings against you at your risk as to costs and consequences.

A copy of this notice is retained in my office for record and further action.

{{advocate}}
Advocate`,
  },
  {
    id: 't-affidavit', title: 'Affidavit', category: 'Civil', court: 'Any Court',
    fields: [COURT, text('case_title', 'Case title'), area('deponent', 'Deponent (name, parentage, CNIC, address)'), area('statements', 'Statements (one per paragraph)'), date('date', 'Date')],
    body: `IN THE {{court}}

In the matter of: {{case_title}}

AFFIDAVIT OF:
{{deponent}}

I, the above-named deponent, do hereby solemnly affirm and declare on oath as under:

{{statements}}

                                                  DEPONENT

VERIFICATION
Verified on oath at __________ on {{date}} that the contents of the above affidavit are true and correct to the best of my knowledge and belief and nothing has been concealed therefrom.

                                                  DEPONENT`,
  },

  // ── Family ──────────────────────────────────────────────────────────────────
  {
    id: 't-khula', title: 'Suit for Dissolution of Marriage (including Khula)', category: 'Family', court: 'Family Court',
    fields: [COURT, text('plaintiff', 'Plaintiff (wife)'), text('defendant', 'Defendant (husband)'), date('nikah_date', 'Date of Nikah'), text('dower', 'Dower (amount, paid / unpaid)'), area('children', 'Children, if any (names and ages)'), area('facts', 'Facts and grounds'), area('witnesses', 'Witnesses (names, addresses, what each will say)'), ADVOCATE],
    body: `IN THE COURT OF {{court}}, FAMILY COURT

{{plaintiff}}  ......... Plaintiff
VERSUS
{{defendant}}  ......... Defendant

SUIT FOR DISSOLUTION OF MARRIAGE ON THE BASIS OF KHULA AND ON THE GROUNDS AVAILABLE UNDER THE DISSOLUTION OF MUSLIM MARRIAGES ACT, 1939
(under section 5 and the Schedule of the Family Courts Act, 1964)

Respectfully Sheweth:

1. That the parties were married on {{nikah_date}} against dower of {{dower}}. A copy of the Nikahnama is attached.

2. That the following children were born of the wedlock:
{{children}}

3. FACTS AND GROUNDS:
{{facts}}

4. That the plaintiff has developed such hatred towards the defendant that it is not possible for the parties to live together within the limits prescribed by Allah Almighty, and she seeks dissolution of the marriage by way of khula.

5. That the parties reside within the territorial jurisdiction of this Honourable Court.

6. LIST OF WITNESSES AND SUMMARY OF EVIDENCE:
{{witnesses}}

PRAYER
It is, therefore, most respectfully prayed that a decree for dissolution of marriage may kindly be passed in favour of the plaintiff and against the defendant, on the grounds stated above, or in the alternative on the basis of khula.

${SIGN}

${VERIFY}`,
  },
  {
    id: 't-maintenance', title: 'Suit for Maintenance (Wife and Minors)', category: 'Family', court: 'Family Court',
    fields: [COURT, text('plaintiff', 'Plaintiff(s) (wife and / or minors through their mother)'), text('defendant', 'Defendant'), date('nikah_date', 'Date of Nikah'), area('children', 'Minors (names and ages)'), text('income', "Defendant's income and means"), text('amount', 'Maintenance claimed per month (Rs)'), area('facts', 'Facts'), area('witnesses', 'Witnesses (names, addresses, what each will say)'), ADVOCATE],
    body: `IN THE COURT OF {{court}}, FAMILY COURT

{{plaintiff}}  ......... Plaintiff(s)
VERSUS
{{defendant}}  ......... Defendant

SUIT FOR RECOVERY OF MAINTENANCE ALLOWANCE
(under section 5 and the Schedule of the Family Courts Act, 1964)

Respectfully Sheweth:

1. That the plaintiff and the defendant were married on {{nikah_date}}, and the following minors were born of the wedlock:
{{children}}

2. FACTS:
{{facts}}

3. That the defendant has failed and neglected to maintain the plaintiff(s), although his income and means are: {{income}}.

4. That the plaintiff(s) require Rs. {{amount}} per month for their maintenance, considering their needs and the defendant's means.

5. That the plaintiff(s) reside within the territorial jurisdiction of this Honourable Court.

6. LIST OF WITNESSES AND SUMMARY OF EVIDENCE:
{{witnesses}}

PRAYER
It is, therefore, most respectfully prayed that a decree may kindly be passed directing the defendant to pay maintenance of Rs. {{amount}} per month, with past maintenance and an annual increase as the Court thinks fit, and that interim maintenance be fixed under section 17-A of the Family Courts Act, 1964 meanwhile.

${SIGN}

${VERIFY}`,
  },
  {
    id: 't-dowry', title: 'Suit for Recovery of Dowry Articles and Personal Property', category: 'Family', court: 'Family Court',
    fields: [COURT, text('plaintiff', 'Plaintiff (wife)'), text('defendant', 'Defendant(s)'), date('nikah_date', 'Date of Nikah'), area('articles', 'List of articles with value (or attach as a list)'), text('value', 'Total value (Rs)'), area('facts', 'Facts (when and how the articles were retained)'), area('witnesses', 'Witnesses (names, addresses, what each will say)'), ADVOCATE],
    body: `IN THE COURT OF {{court}}, FAMILY COURT

{{plaintiff}}  ......... Plaintiff
VERSUS
{{defendant}}  ......... Defendant(s)

SUIT FOR RECOVERY OF DOWRY ARTICLES AND PERSONAL PROPERTY, OR THEIR VALUE OF Rs. {{value}}
(under section 5 and the Schedule of the Family Courts Act, 1964)

Respectfully Sheweth:

1. That the parties were married on {{nikah_date}}, and at the time of the marriage the parents of the plaintiff gave her the following dowry articles, which remain her exclusive property:
{{articles}}

2. FACTS:
{{facts}}

3. That the defendant has refused to return the articles despite demand.

4. LIST OF WITNESSES AND SUMMARY OF EVIDENCE:
{{witnesses}}

PRAYER
It is, therefore, most respectfully prayed that a decree may kindly be passed for the return of the above articles, or in the alternative for their value of Rs. {{value}}.

${SIGN}

${VERIFY}`,
  },
  {
    id: 't-guardianship', title: 'Petition for Custody of Minor u/s 25 Guardians and Wards Act', category: 'Family', court: 'Guardian Judge (Family Court)',
    fields: [COURT, text('petitioner', 'Petitioner'), text('respondent', 'Respondent'), area('minors', 'Minors (names, dates of birth)'), text('with_whom', 'Present custody (with whom, since when)'), area('welfare', 'Why custody with the petitioner is for the welfare of the minors'), ADVOCATE],
    body: `IN THE COURT OF {{court}}, GUARDIAN JUDGE

Guardian Petition No. ______ / 20__

{{petitioner}}  ......... Petitioner
VERSUS
{{respondent}}  ......... Respondent

PETITION UNDER SECTION 25 OF THE GUARDIANS AND WARDS ACT, 1890 FOR CUSTODY OF THE MINORS

Respectfully Sheweth:

1. That the petitioner seeks custody of the following minors:
{{minors}}

2. That the minors are presently {{with_whom}}.

3. That the welfare of the minors, which is the paramount consideration, lies with the petitioner, for the following reasons:
{{welfare}}

4. That the minors ordinarily reside within the jurisdiction of this Honourable Court.

PRAYER
It is, therefore, most respectfully prayed that the custody of the minors may kindly be handed over to the petitioner, and that interim custody / visitation be arranged meanwhile.

${SIGN}

${VERIFY}`,
  },

  // ── Rent, banking and service ───────────────────────────────────────────────
  {
    id: 't-eviction-rent', title: 'Eviction Application under the Punjab Rented Premises Act, 2009', category: 'Rent', court: 'Rent Tribunal',
    fields: [COURT, text('petitioner', 'Landlord'), text('respondents', 'Tenant'), area('premises', 'Rented premises'), area('tenancy', 'Tenancy (agreement date, rent, period)'), area('grounds', 'Grounds for eviction'), ADVOCATE],
    body: `IN THE COURT OF {{court}}, RENT TRIBUNAL

Rent Case No. ______ / 20__

{{petitioner}}  ......... Applicant / Landlord
VERSUS
{{respondents}}  ......... Respondent / Tenant

APPLICATION UNDER SECTIONS 15 AND 19 OF THE PUNJAB RENTED PREMISES ACT, 2009 FOR EVICTION OF THE TENANT

Respectfully Sheweth:

1. That the respondent is a tenant of the applicant in the following premises:
{{premises}}

2. TENANCY:
{{tenancy}}

3. That the respondent is liable to be evicted on the following grounds:
{{grounds}}

4. That the affidavit of the applicant, affidavits of not more than two witnesses, and copies of all relevant documents in the applicant's possession are attached, as section 19 requires.

PRAYER
It is, therefore, most respectfully prayed that the respondent may kindly be directed to vacate the premises and hand over vacant possession to the applicant, and to pay the arrears of rent and utility charges.

${SIGN}`,
  },
  {
    id: 't-firf-suit', title: 'Suit for Recovery u/s 9 FIRF Ordinance, 2001', category: 'Banking', court: 'Banking Court',
    fields: [COURT, text('plaintiff', 'Plaintiff (financial institution)'), text('defendant', 'Defendant(s) (customer, guarantors)'), area('finance', 'Finance availed (facility, date, amount, security)'), area('paid', 'Amounts paid by the defendant, with dates'), text('amount', 'Amount claimed (Rs)'), text('officer', 'Officer verifying the plaint'), ADVOCATE],
    body: `IN THE {{court}}

{{plaintiff}}  ......... Plaintiff
VERSUS
{{defendant}}  ......... Defendant(s)

SUIT FOR RECOVERY OF Rs. {{amount}} UNDER SECTION 9 OF THE FINANCIAL INSTITUTIONS (RECOVERY OF FINANCES) ORDINANCE, 2001

Respectfully Sheweth:

1. That the plaintiff is a financial institution and the defendant(s) its customer(s).

2. (a) Amount of finance availed by the defendant:
{{finance}}

(b) Amounts paid by the defendant, and the dates of payment:
{{paid}}

(c) Amount of finance and other amounts payable, up to the date of institution of the suit: Rs. {{amount}}

3. That the defendant has committed default in the fulfilment of his obligations with regard to the finance.

4. That the plaint is supported by a statement of account certified under the Bankers' Books Evidence Act, 1891 and all other relevant documents, with a set of copies for each defendant and one extra copy.

PRAYER
It is, therefore, most respectfully prayed that a decree for Rs. {{amount}}, with costs of funds, may kindly be passed in favour of the plaintiff and against the defendant(s), and that the mortgaged / pledged property be sold in satisfaction of the decree.

${SIGN}

VERIFICATION
Verified on oath by {{officer}}, duly authorised officer of the plaintiff, that the contents of this plaint are true and correct to the best of his knowledge and belief and are based on the plaintiff's record.`,
  },
  {
    id: 't-service-appeal', title: 'Service Appeal before the Punjab Service Tribunal (s.4)', category: 'Service', court: 'Punjab Service Tribunal',
    fields: [COURT, text('appellant', 'Appellant (civil servant: name, designation)'), area('respondents', 'Respondents'), text('impugned', 'Impugned order (authority, number, date)'), text('departmental', 'Departmental appeal / representation (date, result)'), area('grounds', 'Grounds'), ADVOCATE],
    body: `BEFORE THE {{court}}

Service Appeal No. ______ / 20__

{{appellant}}  ......... Appellant
VERSUS
{{respondents}}  ......... Respondents

APPEAL UNDER SECTION 4 OF THE PUNJAB SERVICE TRIBUNALS ACT, 1974 AGAINST THE ORDER {{impugned}}

Respectfully Sheweth:

1. That the appellant is a civil servant, aggrieved by the impugned order, a copy of which is attached.

2. That the appellant filed a departmental appeal / representation: {{departmental}}. This appeal is within time.

3. GROUNDS:
{{grounds}}

PRAYER
It is, therefore, most respectfully prayed that the impugned order may kindly be set aside, and the appellant restored with all back benefits.

${SIGN}`,
  },
  // ── Added 14 Dec 2026 ───────────────────────────────────────────────────────
  {
    id: 't-partition-punjab', title: 'Suit for Partition of Immovable Property (Punjab Partition Act, 2012, s.4)', category: 'Civil', court: 'Civil Court',
    fields: [COURT, text('plaintiff', 'Plaintiff (co-owner)'), area('defendants', 'Defendants (all other co-owners)'), area('property', 'Property (khasra / khewat / house no., area, location)'), area('shares', 'Shares of each co-owner and how they are held'), text('possession', 'Who is in possession'), area('documents', 'Documents attached'), text('amount', 'Value of the suit (Rs)'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

Civil Suit No. ______ / 20__

{{plaintiff}}  ......... Plaintiff
VERSUS
{{defendants}}  ......... Defendants

SUIT FOR PARTITION OF IMMOVABLE PROPERTY UNDER SECTION 4 OF THE PUNJAB PARTITION OF IMMOVABLE PROPERTY ACT, 2012

Respectfully Sheweth:

1. That the plaintiff and the defendants are co-owners of the following immovable property:
{{property}}

2. That the shares of the co-owners are as under:
{{shares}}

3. That the property is in the possession of {{possession}}. The plaintiff wants his share separated, and the defendants have not agreed to a partition.

4. That all other co-owners have been cited as defendants, and the following documents are attached:
{{documents}}

5. That the cause of action is continuing, the property lies within the jurisdiction of this Honourable Court, and the suit is valued at Rs. {{amount}} for the purposes of court fee and jurisdiction, and the requisite court fee is affixed.

PRAYER
It is, therefore, most respectfully prayed that a decree for partition of the property may kindly be passed, the plaintiff's share separated and put in his possession, interim mesne profits directed under section 7 pending the suit, and any other relief granted that this Honourable Court deems fit.

${SIGN}

${VERIFY}`,
  },
  {
    id: 't-o9r9-restoration', title: 'Application under Order IX Rule 9 CPC for Restoration of Suit Dismissed for Default', category: 'Civil', court: 'Civil Court',
    fields: [COURT, text('case_title', 'Case title'), text('suit_no', 'Suit No.'), date('dismissal_date', 'Date of dismissal'), area('reason', 'Why the plaintiff or counsel could not appear (sufficient cause)'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

In Civil Suit No. {{suit_no}}
{{case_title}}

APPLICATION UNDER ORDER IX RULE 9 C.P.C. FOR SETTING ASIDE THE ORDER OF DISMISSAL DATED {{dismissal_date}} AND RESTORATION OF THE SUIT

Respectfully Sheweth:

1. That the above suit was fixed for {{dismissal_date}} and was dismissed for non-appearance of the plaintiff.

2. That the absence was neither intentional nor deliberate. The plaintiff was prevented by sufficient cause, as under:
{{reason}}

3. That this application is filed within thirty days of the dismissal (Limitation Act, First Schedule, Article 163).

4. That the plaintiff has a good case on merits and will suffer irreparable loss if the suit is not restored.

PRAYER
It is, therefore, most respectfully prayed that the order of dismissal dated {{dismissal_date}} may kindly be set aside and the suit restored to its original number, to be decided on merits.

${SIGN}

${VERIFY}`,
  },
  {
    id: 't-o1r10-impleadment', title: 'Application under Order I Rule 10 CPC for Impleadment of a Party', category: 'Civil', court: 'Civil Court',
    fields: [COURT, text('case_title', 'Case title'), text('suit_no', 'Suit No.'), text('applicant', 'Applicant'), text('party_to_add', 'Person to be added (name, parentage, address)'), area('interest', 'Why that person is a necessary or proper party'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

In Civil Suit No. {{suit_no}}
{{case_title}}

APPLICATION UNDER ORDER I RULE 10 C.P.C. FOR IMPLEADMENT OF {{party_to_add}} AS A PARTY

Respectfully Sheweth:

1. That the above suit is pending before this Honourable Court and is fixed for ______.

2. That {{party_to_add}} is a necessary and proper party, whose presence is needed to enable the Court effectually and completely to adjudicate upon and settle all the questions involved in the suit, for the following reasons:
{{interest}}

3. That no prejudice will be caused to any party if the said person is added, and the amended memo of parties is attached.

PRAYER
It is, therefore, most respectfully prayed that {{party_to_add}} may kindly be impleaded as a party to the suit, and the applicant {{applicant}} permitted to file an amended title.

${SIGN}

${VERIFY}`,
  },
  {
    id: 't-o6r17-amendment', title: 'Application under Order VI Rule 17 CPC for Amendment of Pleadings', category: 'Civil', court: 'Civil Court',
    fields: [COURT, text('case_title', 'Case title'), text('suit_no', 'Suit No.'), text('applicant', 'Applicant (plaintiff / defendant)'), text('pleading', 'Pleading to amend (plaint / written statement)'), area('amendment', 'The amendment sought (paragraphs to add or change)'), area('reason', 'Why it is needed and why it was not made earlier'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

In Civil Suit No. {{suit_no}}
{{case_title}}

APPLICATION UNDER ORDER VI RULE 17 C.P.C. FOR AMENDMENT OF THE {{pleading}}

Respectfully Sheweth:

1. That the applicant {{applicant}} filed the {{pleading}} in the above suit, which is pending.

2. That the applicant seeks to amend the {{pleading}} as under:
{{amendment}}

3. That the amendment is necessary for determining the real questions in controversy between the parties, for the following reasons:
{{reason}}

4. That the amendment does not change the nature of the suit, does not take away any right accrued to the other side, and can be compensated by costs if the Court so directs. The amended {{pleading}} is attached.

PRAYER
It is, therefore, most respectfully prayed that the applicant may kindly be allowed to amend the {{pleading}} as proposed, and the amended {{pleading}} placed on record.

${SIGN}

${VERIFY}`,
  },
  {
    id: 't-local-commission', title: 'Application under Order XXVI Rule 9 CPC for Appointment of Local Commission', category: 'Civil', court: 'Civil Court',
    fields: [COURT, text('case_title', 'Case title'), text('suit_no', 'Suit No.'), text('applicant', 'Applicant'), area('property', 'Property or site to be inspected'), area('points', 'Points the commission should report on'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

In Civil Suit No. {{suit_no}}
{{case_title}}

APPLICATION UNDER ORDER XXVI RULE 9 C.P.C. FOR APPOINTMENT OF A LOCAL COMMISSION

Respectfully Sheweth:

1. That the above suit concerns the following property / site:
{{property}}

2. That a local investigation is requisite and proper for elucidating the matter in dispute, and the commission may kindly report on:
{{points}}

3. That the applicant {{applicant}} undertakes to deposit the commission fee and expenses as the Court directs.

PRAYER
It is, therefore, most respectfully prayed that a local commission may kindly be appointed to visit the site and report on the above points.

${SIGN}`,
  },
  {
    id: 't-pauper-o33', title: 'Application under Order XXXIII CPC to Sue as a Pauper', category: 'Civil', court: 'Civil Court',
    fields: [COURT, text('applicant', 'Applicant (intending plaintiff)'), area('defendants', 'Intending defendants'), area('claim', 'Claim in brief (the suit intended)'), area('means', 'Applicant\'s means: all moveable and immoveable property, with values'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

{{applicant}}  ......... Applicant
VERSUS
{{defendants}}  ......... Respondents

APPLICATION UNDER ORDER XXXIII C.P.C. FOR PERMISSION TO SUE AS A PAUPER

Respectfully Sheweth:

1. That the applicant intends to file a suit against the respondents, the particulars of which are set out in the plaint attached:
{{claim}}

2. That the applicant is not possessed of sufficient means to pay the court fee prescribed for the plaint. A schedule of all the applicant's property, with its estimated value, is as under:
{{means}}

3. That the applicant has not, within two months before this application, disposed of any property in order to be able to apply as a pauper.

PRAYER
It is, therefore, most respectfully prayed that the applicant may kindly be permitted to sue as a pauper and the plaint attached registered without payment of court fee.

${SIGN}

${VERIFY}`,
  },
  {
    id: 't-transfer-24', title: 'Application u/s 24 CPC for Transfer of a Suit or Appeal', category: 'Civil', court: 'District Judge / High Court',
    fields: [COURT, text('applicant', 'Applicant'), text('respondent', 'Respondent'), text('case_title', 'Case to transfer (title, number)'), text('from_court', 'Court where it is pending'), area('grounds', 'Grounds for transfer'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

Transfer Application No. ______ / 20__

{{applicant}}  ......... Applicant
VERSUS
{{respondent}}  ......... Respondent

APPLICATION UNDER SECTION 24 C.P.C. FOR TRANSFER OF {{case_title}} FROM THE COURT OF {{from_court}}

Respectfully Sheweth:

1. That the above case is pending in the Court of {{from_court}}.

2. That the case may kindly be transferred to another competent court on the following grounds:
{{grounds}}

3. That the applicant has no confidence that the case will be decided fairly where it is, and the transfer will cause no prejudice to the respondent.

PRAYER
It is, therefore, most respectfully prayed that the case may kindly be withdrawn from the Court of {{from_court}} and transferred to any other court of competent jurisdiction, and proceedings there stayed meanwhile.

${SIGN}

${VERIFY}`,
  },
  {
    id: 't-transfer-526', title: 'Petition u/s 526 CrPC for Transfer of a Criminal Case', category: 'Criminal', court: 'High Court',
    fields: [COURT, text('petitioner', 'Petitioner'), text('respondent', 'Respondents (State and complainant)'), text('case_title', 'Case to transfer (title, number)'), ...FIR, text('from_court', 'Court where it is pending'), area('grounds', 'Why a fair and impartial trial cannot be had there'), ADVOCATE],
    body: `IN THE {{court}}

Criminal Miscellaneous No. ______ / 20__

{{petitioner}}  ......... Petitioner
VERSUS
{{respondent}}  ......... Respondents

${FIR_LINE}

PETITION UNDER SECTION 526 Cr.P.C. FOR TRANSFER OF {{case_title}} FROM THE COURT OF {{from_court}}

Respectfully Sheweth:

1. That the above case is pending trial before the Court of {{from_court}}.

2. That a fair and impartial inquiry or trial cannot be had in that court, for the following reasons:
{{grounds}}

3. That the petitioner has informed the Public Prosecutor in writing of this petition, as section 526 requires.

PRAYER
It is, therefore, most respectfully prayed that the case may kindly be transferred to any other court of competent jurisdiction, and proceedings stayed till this petition is decided.

${SIGN_HC}

${VERIFY}`,
  },
  {
    id: 't-witness-540', title: 'Application u/s 540 CrPC to Summon or Recall a Witness', category: 'Criminal', court: 'Any Criminal Court',
    fields: [COURT, text('case_title', 'Case title'), ...FIR, text('applicant', 'Applicant'), text('witness', 'Witness (name, address)'), area('why', 'Why the evidence is essential to a just decision'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

{{case_title}}
${FIR_LINE}

APPLICATION UNDER SECTION 540 Cr.P.C. TO SUMMON / RECALL {{witness}} AS A WITNESS

Respectfully Sheweth:

1. That the above case is pending before this Honourable Court.

2. That the evidence of {{witness}} is essential to the just decision of the case, for the following reasons:
{{why}}

3. That the application is made in good faith and not to fill gaps or delay the trial.

PRAYER
It is, therefore, most respectfully prayed that {{witness}} may kindly be summoned and examined as a court witness, on behalf of the applicant {{applicant}}.

${SIGN}`,
  },
  {
    id: 't-documents-94', title: 'Application u/s 94 CrPC for Production of a Document', category: 'Criminal', court: 'Any Criminal Court',
    fields: [COURT, text('case_title', 'Case title'), ...FIR, text('applicant', 'Applicant'), text('holder', 'Person or office holding the document'), area('document', 'Document or thing to be produced'), area('why', 'Why it is necessary for the trial'), ADVOCATE],
    body: `IN THE COURT OF {{court}}

{{case_title}}
${FIR_LINE}

APPLICATION UNDER SECTION 94 Cr.P.C. FOR A SUMMONS TO PRODUCE A DOCUMENT

Respectfully Sheweth:

1. That the following document / thing is in the possession or power of {{holder}}:
{{document}}

2. That its production is necessary and desirable for the purposes of the trial, as under:
{{why}}

PRAYER
It is, therefore, most respectfully prayed that a summons may kindly be issued to {{holder}} to produce the said document / thing before this Honourable Court on the date fixed, on the application of {{applicant}}.

${SIGN}`,
  },
  {
    id: 't-contempt-204', title: 'Contempt Petition under Article 204 of the Constitution', category: 'Constitutional', court: 'High Court',
    fields: [COURT, text('petitioner', 'Petitioner'), area('respondents', 'Respondents (alleged contemners)'), text('order', 'Order disobeyed (case no., date)'), area('direction', 'What the order directed'), area('disobedience', 'How it has been disobeyed, with dates'), ADVOCATE],
    body: `IN THE {{court}}

Contempt Petition No. ______ / 20__

{{petitioner}}  ......... Petitioner
VERSUS
{{respondents}}  ......... Respondents

PETITION UNDER ARTICLE 204 OF THE CONSTITUTION OF THE ISLAMIC REPUBLIC OF PAKISTAN, 1973 FOR INITIATING CONTEMPT PROCEEDINGS FOR DISOBEDIENCE OF THE ORDER {{order}}

Respectfully Sheweth:

1. That this Honourable Court, by its order {{order}}, directed as under:
{{direction}}

2. That the order was duly communicated to the respondents, who have wilfully disobeyed it:
{{disobedience}}

3. That the respondents' conduct amounts to contempt of this Honourable Court within the meaning of Article 204.

PRAYER
It is, therefore, most respectfully prayed that contempt proceedings may kindly be initiated against the respondents, they be punished in accordance with law, and directed to comply with the order forthwith.

${SIGN_HC}

${VERIFY}`,
  },
  {
    id: 't-dower', title: 'Suit for Recovery of Dower', category: 'Family', court: 'Family Court',
    fields: [COURT, text('plaintiff', 'Plaintiff (wife)'), text('defendant', 'Defendant (husband)'), date('nikah_date', 'Date of nikah'), area('dower', 'Dower fixed in the nikahnama (amount, gold, property; prompt or deferred)'), area('demand', 'Demand and refusal, or dissolution of marriage (dates)'), ADVOCATE],
    body: `IN THE COURT OF {{court}}, FAMILY COURT

Family Suit No. ______ / 20__

{{plaintiff}}  ......... Plaintiff
VERSUS
{{defendant}}  ......... Defendant

SUIT FOR RECOVERY OF DOWER

Respectfully Sheweth:

1. That the plaintiff was married to the defendant on {{nikah_date}} according to Muslim rites, and a nikahnama was registered.

2. That the dower was fixed as under:
{{dower}}

3. That the dower has not been paid:
{{demand}}

4. That this Honourable Court has jurisdiction under section 5 of the Family Courts Act, 1964 and Part I of its Schedule (dower). A copy of the nikahnama is attached.

PRAYER
It is, therefore, most respectfully prayed that a decree for recovery of the dower set out above may kindly be passed in favour of the plaintiff against the defendant, with costs.

${SIGN}

${VERIFY}`,
  },
];
