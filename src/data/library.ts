/**
 * The reference library that ships with the app (never uploaded, never part of a backup's practice data):
 * courts, our own fill-in drafting templates, and the key statutes. Every key statute also has its full official text
 * (public/statutes/full/); the few section summaries below only help the Laws page search find the right provision.
 */
import type { Db } from '../types';
import { moreTemplates } from './templates';
import { courts as shippedCourts } from './courts';

export const courts: Db['courts'] = shippedCourts;

const S = (no: string, heading: string, text: string) => ({ no, heading, text });

export const statutes: Db['statutes'] = [
  {
    id: 'constitution-1973', title: 'Constitution of the Islamic Republic of Pakistan', year: 1973, jurisdiction: 'Federal', category: 'Constitutional',
    sourceUrl: 'https://pakistancode.gov.pk', sections: [
      S('4', 'Right of individuals to be dealt with in accordance with law', 'Every person is entitled to the protection of law and to be treated in accordance with law.'),
      S('10A', 'Right to fair trial', 'For the determination of civil rights and obligations or any criminal charge, a person is entitled to a fair trial and due process.'),
      S('19A', 'Right to information', 'Every citizen has the right to access information in all matters of public importance, subject to reasonable restrictions imposed by law.'),
      S('199', 'Jurisdiction of High Court', 'A High Court may, on application of an aggrieved party, make orders in the nature of writs where no other adequate remedy is provided by law.'),
    ],
  },
  {
    id: 'crpc-1898', title: 'Code of Criminal Procedure', year: 1898, jurisdiction: 'Federal', category: 'Criminal',
    sourceUrl: 'https://pakistancode.gov.pk', sections: [
      S('154', 'Information in cognizable cases', 'Information relating to the commission of a cognizable offence given to the officer in charge of a police station is to be reduced into writing (FIR).'),
      S('497', 'When bail may be taken in case of non-bailable offence', 'Governs grant of bail in non-bailable offences, including the prohibitory clause and grounds of further inquiry.'),
      S('498', 'Power to direct admission to bail or reduction of bail', 'The High Court or Court of Session may direct that any person be admitted to bail, including pre-arrest bail.'),
      S('561-A', 'Saving of inherent powers of High Court', 'Nothing in the Code limits the inherent power of the High Court to prevent abuse of process or secure the ends of justice.'),
    ],
  },
  {
    id: 'ppc-1860', title: 'Pakistan Penal Code', year: 1860, jurisdiction: 'Federal', category: 'Criminal',
    sourceUrl: 'https://pakistancode.gov.pk', sections: [
      S('302', 'Punishment of qatl-i-amd', 'Prescribes punishment for intentional murder, as qisas, death or imprisonment for life as ta’zir.'),
      S('420', 'Cheating and dishonestly inducing delivery of property', 'Punishment for cheating and thereby dishonestly inducing delivery of property.'),
      S('489-F', 'Dishonestly issuing a cheque', 'Punishment for dishonestly issuing a cheque towards repayment of a loan or fulfilment of an obligation which is dishonoured.'),
    ],
  },
  {
    id: 'cpc-1908', title: 'Code of Civil Procedure', year: 1908, jurisdiction: 'Federal', category: 'Civil',
    sourceUrl: 'https://pakistancode.gov.pk', sections: [
      S('9', 'Courts to try all civil suits unless barred', 'Courts have jurisdiction to try all suits of a civil nature except those expressly or impliedly barred.'),
      S('12(2)', 'Setting aside decree obtained by fraud', 'A person challenging a judgment on the plea of fraud, misrepresentation or want of jurisdiction shall apply to the court which passed it.'),
      S('115', 'Revision', 'The High Court may call for the record of a case decided by a subordinate court and interfere for jurisdictional error.'),
      S('O. XXXIX R. 1-2', 'Temporary injunctions', 'Court may grant temporary injunction where property is in danger of being wasted or alienated, or to restrain breach.'),
    ],
  },
  {
    id: 'qso-1984', title: 'Qanun-e-Shahadat Order', year: 1984, jurisdiction: 'Federal', category: 'Evidence',
    sourceUrl: 'https://pakistancode.gov.pk', sections: [
      S('17', 'Competence and number of witnesses', 'Sets out competence of witnesses and the number required in matters of financial obligations.'),
      S('79', 'Proof of execution of document required by law to be attested', 'A document required by law to be attested shall not be used as evidence until two attesting witnesses are called.'),
    ],
  },
  {
    id: 'limitation-1908', title: 'Limitation Act', year: 1908, jurisdiction: 'Federal', category: 'Civil',
    sourceUrl: 'https://pakistancode.gov.pk', sections: [
      S('3', 'Dismissal of suits etc. instituted after period of limitation', 'Every suit, appeal or application made after the prescribed period shall be dismissed, although limitation is not set up as a defence.'),
      S('5', 'Extension of period in certain cases', 'An appeal or application may be admitted after the period if sufficient cause is shown for not filing it in time.'),
      S('12', 'Exclusion of time in legal proceedings', 'Time requisite for obtaining a copy of the decree or order appealed from is excluded in computing limitation.'),
    ],
  },
  {
    id: 'family-courts-1964', title: 'Family Courts Act', year: 1964, jurisdiction: 'Federal', category: 'Family',
    sourceUrl: 'https://pakistancode.gov.pk', sections: [
      S('5', 'Jurisdiction', 'Family Courts have exclusive jurisdiction over dissolution of marriage, dower, maintenance, custody, guardianship and related matters.'),
      S('10', 'Pre-trial', 'The Family Court shall make an effort to effect a compromise or reconciliation between the parties.'),
      S('17A', 'Interim order for maintenance', 'The Family Court may pass an interim order for maintenance at any stage of proceedings.'),
    ],
  },
  {
    id: 'punjab-rent-2009', title: 'Punjab Rented Premises Act', year: 2009, jurisdiction: 'Punjab', category: 'Rent',
    sourceUrl: 'https://punjabcode.punjab.gov.pk', sections: [
      S('15', 'Eviction of tenant', 'A landlord may seek eviction of a tenant on grounds including default in payment of rent and personal need.'),
      S('22', 'Leave to contest', 'A respondent seeking to contest an eviction application shall apply for leave to contest within the prescribed time.'),
    ],
  },
  // Full official text only (public/statutes/full/, built by scripts/build-key-statutes.mjs): no summaries of our own.
  { id: 'contract-1872', title: 'Contract Act', year: 1872, jurisdiction: 'Federal', category: 'Civil', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'specific-relief-1877', title: 'Specific Relief Act', year: 1877, jurisdiction: 'Federal', category: 'Civil', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'tpa-1882', title: 'Transfer of Property Act', year: 1882, jurisdiction: 'Federal', category: 'Property', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'succession-1925', title: 'Succession Act', year: 1925, jurisdiction: 'Federal', category: 'Succession', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'guardians-1890', title: 'Guardians and Wards Act', year: 1890, jurisdiction: 'Federal', category: 'Family', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'mflo-1961', title: 'Muslim Family Laws Ordinance', year: 1961, jurisdiction: 'Federal', category: 'Family', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'court-fees-1870', title: 'Court Fees Act', year: 1870, jurisdiction: 'Federal', category: 'Civil', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'nia-1881', title: 'Negotiable Instruments Act', year: 1881, jurisdiction: 'Federal', category: 'Commercial', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'illegal-dispossession-2005', title: 'Illegal Dispossession Act', year: 2005, jurisdiction: 'Federal', category: 'Property', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'firf-2001', title: 'Financial Institutions (Recovery of Finances) Ordinance', year: 2001, jurisdiction: 'Federal', category: 'Banking', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'ata-1997', title: 'Anti-Terrorism Act', year: 1997, jurisdiction: 'Federal', category: 'Criminal', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'cnsa-1997', title: 'Control of Narcotic Substances Act', year: 1997, jurisdiction: 'Federal', category: 'Criminal', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'stamp-1899', title: 'Stamp Act (as applied in Punjab)', year: 1899, jurisdiction: 'Punjab', category: 'Property', sourceUrl: 'https://punjabcode.punjab.gov.pk', sections: [] },
  { id: 'police-order-2002', title: 'Police Order', year: 2002, jurisdiction: 'Federal', category: 'Criminal', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'peca-2016', title: 'Prevention of Electronic Crimes Act', year: 2016, jurisdiction: 'Federal', category: 'Criminal', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'juvenile-2018', title: 'Juvenile Justice System Act', year: 2018, jurisdiction: 'Federal', category: 'Criminal', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'corruption-1947', title: 'Prevention of Corruption Act', year: 1947, jurisdiction: 'Federal', category: 'Criminal', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'punjab-arms-1965', title: 'Punjab Arms Ordinance', year: 1965, jurisdiction: 'Punjab', category: 'Criminal', sourceUrl: 'https://punjabcode.punjab.gov.pk', sections: [] },
  { id: 'punjab-women-2016', title: 'Punjab Protection of Women against Violence Act', year: 2016, jurisdiction: 'Punjab', category: 'Family', sourceUrl: 'https://punjabcode.punjab.gov.pk', sections: [] },
  { id: 'arbitration-1940', title: 'Arbitration Act', year: 1940, jurisdiction: 'Federal', category: 'Civil', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'easements-1882', title: 'Easements Act', year: 1882, jurisdiction: 'Federal', category: 'Property', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'partition-1893', title: 'Partition Act', year: 1893, jurisdiction: 'Federal', category: 'Property', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'punjab-partition-2012', title: 'Punjab Partition of Immovable Property Act', year: 2012, jurisdiction: 'Punjab', category: 'Property', sourceUrl: 'https://punjabcode.punjab.gov.pk', sections: [] },
  { id: 'punjab-preemption-1991', title: 'Punjab Pre-emption Act', year: 1991, jurisdiction: 'Punjab', category: 'Property', sourceUrl: 'https://punjabcode.punjab.gov.pk', sections: [] },
  { id: 'punjab-land-revenue-1967', title: 'Punjab Land Revenue Act', year: 1967, jurisdiction: 'Punjab', category: 'Property', sourceUrl: 'https://punjabcode.punjab.gov.pk', sections: [] },
  { id: 'punjab-tenancy-1887', title: 'Punjab Tenancy Act', year: 1887, jurisdiction: 'Punjab', category: 'Property', sourceUrl: 'https://punjabcode.punjab.gov.pk', sections: [] },
  { id: 'punjab-civil-courts-1962', title: 'Punjab Civil Courts Ordinance', year: 1962, jurisdiction: 'Punjab', category: 'Civil', sourceUrl: 'https://punjabcode.punjab.gov.pk', sections: [] },
  { id: 'punjab-adr-2019', title: 'Punjab Alternate Dispute Resolution Act', year: 2019, jurisdiction: 'Punjab', category: 'Civil', sourceUrl: 'https://punjabcode.punjab.gov.pk', sections: [] },
  { id: 'punjab-consumer-2005', title: 'Punjab Consumer Protection Act', year: 2005, jurisdiction: 'Punjab', category: 'Civil', sourceUrl: 'https://punjabcode.punjab.gov.pk', sections: [] },
  { id: 'shariat-application-1962', title: 'West Pakistan Muslim Personal Law (Shariat) Application Act', year: 1962, jurisdiction: 'Punjab', category: 'Succession', sourceUrl: 'https://punjabcode.punjab.gov.pk', sections: [] },
  { id: 'civil-servants-1973', title: 'Civil Servants Act', year: 1973, jurisdiction: 'Federal', category: 'Service', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'companies-2017', title: 'Companies Act', year: 2017, jurisdiction: 'Federal', category: 'Commercial', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'registration-1908', title: 'Registration Act (as applied in Punjab)', year: 1908, jurisdiction: 'Punjab', category: 'Property', sourceUrl: 'https://punjabcode.punjab.gov.pk', sections: [] },
  { id: 'dmma-1939', title: 'Dissolution of Muslim Marriages Act', year: 1939, jurisdiction: 'Federal', category: 'Family', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'nao-1999', title: 'National Accountability Ordinance', year: 1999, jurisdiction: 'Federal', category: 'Criminal', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'customs-1969', title: 'Customs Act', year: 1969, jurisdiction: 'Federal', category: 'Tax', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'sales-tax-1990', title: 'Sales Tax Act', year: 1990, jurisdiction: 'Federal', category: 'Tax', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'law-reforms-1972', title: 'Law Reforms Ordinance', year: 1972, jurisdiction: 'Federal', category: 'Civil', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'elections-2017', title: 'Elections Act', year: 2017, jurisdiction: 'Federal', category: 'Constitutional', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'ira-2012', title: 'Industrial Relations Act', year: 2012, jurisdiction: 'Federal', category: 'Labour', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'federal-excise-2005', title: 'Federal Excise Act', year: 2005, jurisdiction: 'Federal', category: 'Tax', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'service-tribunals-1973', title: 'Service Tribunals Act', year: 1973, jurisdiction: 'Federal', category: 'Service', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'explosive-substances-1908', title: 'Explosive Substances Act', year: 1908, jurisdiction: 'Federal', category: 'Criminal', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'zina-1979', title: 'Offence of Zina (Enforcement of Hudood) Ordinance', year: 1979, jurisdiction: 'Federal', category: 'Criminal', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'punjab-civil-servants-1974', title: 'Punjab Civil Servants Act', year: 1974, jurisdiction: 'Punjab', category: 'Service', sourceUrl: 'https://punjabcode.punjab.gov.pk', sections: [] },
  { id: 'banking-companies-1962', title: 'Banking Companies Ordinance', year: 1962, jurisdiction: 'Federal', category: 'Banking', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'standing-orders-1968', title: 'Industrial and Commercial Employment (Standing Orders) Ordinance', year: 1968, jurisdiction: 'Federal', category: 'Labour', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'nadra-2000', title: 'National Database and Registration Authority Ordinance', year: 2000, jurisdiction: 'Federal', category: 'Civil', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
  { id: 'sindh-rent-1979', title: 'Sindh Rented Premises Ordinance', year: 1979, jurisdiction: 'Sindh', category: 'Rent', sourceUrl: 'https://sindhlaws.gov.pk', sections: [] },
  { id: 'sindh-civil-servants-1973', title: 'Sindh Civil Servants Act', year: 1973, jurisdiction: 'Sindh', category: 'Service', sourceUrl: 'https://sindhlaws.gov.pk', sections: [] },
  { id: 'urban-rent-1959', title: 'West Pakistan Urban Rent Restriction Ordinance (Khyber Pakhtunkhwa)', year: 1959, jurisdiction: 'KP', category: 'Rent', sourceUrl: 'https://kpcode.kp.gov.pk', sections: [] },
  { id: 'income-tax-2001', title: 'Income Tax Ordinance', year: 2001, jurisdiction: 'Federal', category: 'Tax', sourceUrl: 'https://pakistancode.gov.pk', sections: [] },
];

export const templates: Db['templates'] = [
  {
    id: 't-bail', title: 'Post-arrest Bail Petition u/s 497 CrPC', category: 'Criminal', court: 'High Court / Court of Session',
    fields: [
      { key: 'court', label: 'Court', type: 'text' },
      { key: 'petitioner', label: 'Petitioner (accused)', type: 'text' },
      { key: 'fir_no', label: 'FIR No. & date', type: 'text' },
      { key: 'police_station', label: 'Police Station', type: 'text' },
      { key: 'offence', label: 'Offence (sections)', type: 'text' },
      { key: 'grounds', label: 'Grounds', type: 'textarea' },
      { key: 'advocate', label: 'Advocate', type: 'text' },
    ],
    body: `IN THE {{court}}

Criminal Miscellaneous No. ______ / 20__

{{petitioner}}  ......... Petitioner
VERSUS
The State  ......... Respondent

FIR No. {{fir_no}}, Police Station {{police_station}}, Offence u/s {{offence}}

PETITION UNDER SECTION 497 Cr.P.C. FOR GRANT OF POST-ARREST BAIL

Respectfully Sheweth:

1. That the petitioner has been falsely implicated in the above-mentioned FIR.

2. GROUNDS:
{{grounds}}

PRAYER
It is, therefore, most respectfully prayed that the petitioner may kindly be admitted to post-arrest bail in the above case.

Through
{{advocate}}
Advocate High Court`,
  },
  {
    id: 't-declaration', title: 'Suit for Declaration and Permanent Injunction', category: 'Civil', court: 'Civil Court',
    fields: [
      { key: 'court', label: 'Court', type: 'text' },
      { key: 'plaintiff', label: 'Plaintiff', type: 'text' },
      { key: 'defendant', label: 'Defendant', type: 'text' },
      { key: 'property', label: 'Suit property', type: 'textarea' },
      { key: 'facts', label: 'Facts', type: 'textarea' },
      { key: 'amount', label: 'Value of the suit (Rs.)', type: 'text' },
      { key: 'advocate', label: 'Advocate', type: 'text' },
    ],
    body: `IN THE COURT OF {{court}}

{{plaintiff}}  ......... Plaintiff
VERSUS
{{defendant}}  ......... Defendant

SUIT FOR DECLARATION AND PERMANENT INJUNCTION

Respectfully Sheweth:

1. That the plaintiff is the lawful owner in possession of the following property:
{{property}}

2. FACTS:
{{facts}}

3. That the cause of action arose within the territorial jurisdiction of this Honourable Court. The suit is valued at Rs. {{amount}} for the purposes of court fee and jurisdiction, and the requisite court fee is affixed.

PRAYER
It is prayed that a decree for declaration be passed in favour of the plaintiff, and the defendant be permanently restrained from interfering with the suit property.

Through
{{advocate}}
Advocate

VERIFICATION
Verified on oath at __________ on this ____ day of __________ 20__ that the contents of the above paragraphs are true and correct to the best of my knowledge and belief and nothing has been concealed.

                                                  Deponent`,
  },
  {
    id: 't-vakalatnama', title: 'Vakalatnama', category: 'Civil', court: 'Any Court',
    fields: [
      { key: 'court', label: 'Court', type: 'text' },
      { key: 'case_title', label: 'Case title', type: 'text' },
      { key: 'client', label: 'Client', type: 'text' },
      { key: 'advocate', label: 'Advocate', type: 'text' },
      { key: 'date', label: 'Date', type: 'date' },
    ],
    body: `VAKALATNAMA

IN THE {{court}}

In the matter of: {{case_title}}

I/We, {{client}}, do hereby appoint and retain {{advocate}}, Advocate, to appear, plead and act on my/our behalf in the above matter, and to do all acts necessary for its conduct, including filing and withdrawing documents and receiving payments.

Dated: {{date}}

Signature of Client: ____________          Accepted: ____________
                                                    {{advocate}}`,
  },
  {
    id: 't-ws', title: 'Written Statement', category: 'Civil', court: 'Civil Court',
    fields: [
      { key: 'court', label: 'Court', type: 'text' },
      { key: 'suit_no', label: 'Suit No.', type: 'text' },
      { key: 'plaintiff', label: 'Plaintiff', type: 'text' },
      { key: 'defendant', label: 'Defendant', type: 'text' },
      { key: 'preliminary', label: 'Preliminary objections', type: 'textarea' },
      { key: 'reply', label: 'Reply on facts', type: 'textarea' },
      { key: 'advocate', label: 'Advocate', type: 'text' },
    ],
    body: `IN THE COURT OF {{court}}

Suit No. {{suit_no}}

{{plaintiff}}  ......... Plaintiff
VERSUS
{{defendant}}  ......... Defendant

WRITTEN STATEMENT ON BEHALF OF THE DEFENDANT

PRELIMINARY OBJECTIONS:
{{preliminary}}

REPLY ON FACTS:
{{reply}}

It is prayed that the suit may be dismissed with costs.

Through
{{advocate}}
Advocate

VERIFICATION
Verified on oath at __________ on this ____ day of __________ 20__ that the contents of the above preliminary objections and reply on facts are true and correct to the best of my knowledge and belief and nothing has been concealed.

                                                  Deponent`,
  },
  {
    id: 't-writ', title: 'Writ Petition under Article 199', category: 'Constitutional', court: 'High Court',
    fields: [
      { key: 'court', label: 'High Court', type: 'text' },
      { key: 'petitioner', label: 'Petitioner', type: 'text' },
      { key: 'respondents', label: 'Respondents', type: 'textarea' },
      { key: 'impugned', label: 'Impugned order / action', type: 'text' },
      { key: 'grounds', label: 'Grounds', type: 'textarea' },
      { key: 'advocate', label: 'Advocate', type: 'text' },
    ],
    body: `IN THE {{court}}

Writ Petition No. ______ / 20__

{{petitioner}}  ......... Petitioner
VERSUS
{{respondents}}  ......... Respondents

WRIT PETITION UNDER ARTICLE 199 OF THE CONSTITUTION OF THE ISLAMIC REPUBLIC OF PAKISTAN, 1973

Impugned: {{impugned}}

GROUNDS:
{{grounds}}

PRAYER
It is prayed that the impugned action be declared illegal, without lawful authority and of no legal effect.

Through
{{advocate}}
Advocate High Court`,
  },
  ...moreTemplates,
];
