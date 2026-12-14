/**
 * The provisions each built-in template rests on, as [law id, section, title] from the official full text
 * (public/statutes/full/). tests/unit/templateLaw.test.ts checks every one against that text.
 * Templates with no statutory basis of their own (a vakalatnama, an affidavit, a legal notice) have none.
 */
export type TemplateProvision = readonly [lawId: string, no: string, title: string];

export const TEMPLATE_LAW: Record<string, readonly TemplateProvision[]> = {
  't-bail': [
    ['crpc-1898', '497', "When bail may be taken in case of non-bailable offence"],
  ],
  't-pre-arrest-bail': [
    ['crpc-1898', '498', "Power to direct admission to bail or reduction of bail"],
  ],
  't-suspension-426': [
    ['crpc-1898', '426', "Suspension of sentence pending appeals. Release of appellant on bail"],
  ],
  't-justice-peace-22a': [
    ['crpc-1898', '22A', "Powers of Justices of the peace"],
    ['crpc-1898', '154', "Information in cognizable cases"],
  ],
  't-private-complaint': [
    ['crpc-1898', '200', "Examination of complainant"],
  ],
  't-superdari-516a': [
    ['crpc-1898', '516A', "Order for custody and disposal of property pending trial in certain cases"],
  ],
  't-acquittal': [
    ['crpc-1898', '249A', "Power of magistrate to acquit accused at any stage"],
    ['crpc-1898', '265K', "Power of Court to acquit accused at any stage"],
  ],
  't-crl-appeal-410': [
    ['crpc-1898', '410', "Appeal from sentence of Court of Session"],
  ],
  't-crl-revision': [
    ['crpc-1898', '435', "Power to call for records of inferior Courts"],
    ['crpc-1898', '439', "High Court's powers of revision"],
  ],
  't-quashment-561a': [
    ['crpc-1898', '561A', "Saving of inherent power of High Court"],
  ],
  't-bail-cancellation': [
    ['crpc-1898', '497', "When bail may be taken in case of non-bailable offence"],
  ],
  't-compromise-345': [
    ['crpc-1898', '345', "Compounding offences"],
  ],
  't-habeas-491': [
    ['crpc-1898', '491', "Power to issue directions of the nature of a habeas carpus"],
  ],
  't-illegal-dispossession': [
    ['illegal-dispossession-2005', '3', "Prevention of illegal possession of property, etc"],
    ['illegal-dispossession-2005', '4', "Cognizance of offence"],
    ['illegal-dispossession-2005', '5', "Investigation and procedure"],
    ['illegal-dispossession-2005', '7', "Eviction and mode of recovery as an interim relief"],
    ['illegal-dispossession-2005', '8', "Delivery of possession of property to owner, etc"],
  ],
  't-summary-suit-o37': [
    ['cpc-1908', 'O. XXXVII', "Summary Procedure On Negotiable Instruments"],
  ],
  't-leave-to-defend': [
    ['cpc-1908', 'O. XXXVII', "Summary Procedure On Negotiable Instruments"],
  ],
  't-specific-performance': [
    ['specific-relief-1877', '12', "Cases in which specific performance enforceable"],
  ],
  't-possession-suit': [
    ['specific-relief-1877', '8', "Recovery of specific immoveable property"],
  ],
  't-declaration': [
    ['specific-relief-1877', '42', "Discretion of Court as to declaration of status or right"],
    ['specific-relief-1877', '54', "Perpetual injunctions when granted"],
  ],
  't-temp-injunction': [
    ['cpc-1908', 'O. XXXIX', "Temporary Injunctions And Interlocutory Orders"],
  ],
  't-o7r11': [
    ['cpc-1908', 'O. VII', "Plaint"],
  ],
  't-s12-2': [
    ['cpc-1908', '12', "Bar to further suits"],
  ],
  't-o9r13': [
    ['cpc-1908', 'O. IX', "Appearance Of Parties And Consequence Of Non-Appearance"],
  ],
  't-civil-revision-115': [
    ['cpc-1908', '115', "Revision"],
  ],
  't-civil-appeal-96': [
    ['cpc-1908', '96', "Appeal from original decree"],
  ],
  't-execution-o21': [
    ['cpc-1908', 'O. XXI', "Execution Of Decrees And Orders"],
  ],
  't-condonation': [
    ['limitation-1908', '5', "Extension of period in certain cases"],
  ],
  't-succession-cert': [
    ['succession-1925', '372', "Application for certificate"],
    ['succession-1925', '370', "Restriction on grant of certificates under this part"],
  ],
  't-khula': [
    ['family-courts-1964', '5', "Jurisdiction"],
  ],
  't-maintenance': [
    ['family-courts-1964', '5', "Jurisdiction"],
    ['family-courts-1964', '17A', "Interim order for maintenance"],
  ],
  't-dowry': [
    ['family-courts-1964', '5', "Jurisdiction"],
  ],
  't-guardianship': [
    ['guardians-1890', '25', "Title of guardian to custody of ward"],
  ],
  't-eviction-rent': [
    ['punjab-rent-2009', '15', "Grounds for eviction"],
    ['punjab-rent-2009', '19', "Filing of application"],
  ],
  't-firf-suit': [
    ['firf-2001', '9', "Procedure of Banking Courts"],
  ],
  't-writ': [
    ['constitution-1973', '199', "Jurisdiction of High Court"],
  ],
  't-ws': [
    ['cpc-1908', 'O. VIII', "Written Statement And Set-Off"],
  ],
  't-partition-punjab': [
    ['punjab-partition-2012', '4', "Suit for partition of immovable property"],
    ['punjab-partition-2012', '7', "Mesne profits pending adjudication"],
  ],
  't-o9r9-restoration': [
    ['cpc-1908', 'O. IX', "Appearance Of Parties And Consequence Of Non-Appearance"],
  ],
  't-o1r10-impleadment': [
    ['cpc-1908', 'O. I', "Parties To Suits"],
  ],
  't-o6r17-amendment': [
    ['cpc-1908', 'O. VI', "Pleadings Generally"],
  ],
  't-local-commission': [
    ['cpc-1908', 'O. XXVI', "Commissions"],
  ],
  't-pauper-o33': [
    ['cpc-1908', 'O. XXXIII', "Suits By Paupers"],
  ],
  't-transfer-24': [
    ['cpc-1908', '24', "General power of transfer and withdrawal"],
  ],
  't-transfer-526': [
    ['crpc-1898', '526', "High Court may transfer case or itself try it"],
  ],
  't-witness-540': [
    ['crpc-1898', '540', "Power to summon material witness or examine person present"],
  ],
  't-documents-94': [
    ['crpc-1898', '94', "Summons to produce document or other thing"],
  ],
  't-contempt-204': [
    ['constitution-1973', '204', "Contempt of Court"],
  ],
  't-dower': [
    ['family-courts-1964', '5', "Jurisdiction"],
  ],
  't-acquittal-appeal-417': [
    ['crpc-1898', '417', "Appeal in case of acquittal"],
  ],
};
