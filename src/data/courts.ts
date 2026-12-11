/**
 * The courts list that ships with the app (never stored in the database).
 * Kept in its own file so the public client status page can name a court without loading the whole library.
 */
import type { Court } from '../types';

/** District Judiciary Punjab's public case system: cause lists and case search (the lawyer answers its check question). */
export const PUNJAB_DISTRICT_CMS = 'https://dsj.punjab.gov.pk/';

export const courts: Court[] = [
  { id: 'sc', name: 'Supreme Court of Pakistan', shortName: 'SC', level: 'SC', city: 'Islamabad', statusUrl: 'https://scp.gov.pk/CauseList' },
  { id: 'fcc', name: 'Federal Constitutional Court', shortName: 'FCC', level: 'FCC', city: 'Islamabad', statusUrl: 'https://www.fccp.gov.pk/online-case-information' },
  { id: 'lhc', name: 'Lahore High Court', shortName: 'LHC', level: 'HC', city: 'Lahore', statusUrl: 'https://www.lhc.gov.pk' },
  { id: 'ihc', name: 'Islamabad High Court', shortName: 'IHC', level: 'HC', city: 'Islamabad', statusUrl: 'https://www.ihc.gov.pk' },
  { id: 'shc', name: 'Sindh High Court', shortName: 'SHC', level: 'HC', city: 'Karachi', statusUrl: 'https://sindhhighcourt.gov.pk/causelist.php' },
  { id: 'cjl', name: 'Civil Courts Lahore', shortName: 'Civil Lhr', level: 'District', city: 'Lahore', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'phc', name: 'Peshawar High Court', shortName: 'PHC', level: 'HC', city: 'Peshawar', statusUrl: 'https://www.peshawarhighcourt.gov.pk/app/site/4/p/Causelists_List.html' },
  { id: 'phc-abbottabad', name: 'Peshawar High Court, Abbottabad Bench', shortName: 'PHC Abbottabad', level: 'HC', city: 'Abbottabad', statusUrl: 'https://www.peshawarhighcourt.gov.pk/app/site/4/p/Causelists_List.html' },
  { id: 'phc-dikhan', name: 'Peshawar High Court, D.I. Khan Bench', shortName: 'PHC D.I. Khan', level: 'HC', city: 'Dera Ismail Khan', statusUrl: 'https://www.peshawarhighcourt.gov.pk/app/site/4/p/Causelists_List.html' },
  { id: 'phc-mingora', name: 'Peshawar High Court, Mingora Bench', shortName: 'PHC Mingora', level: 'HC', city: 'Mingora', statusUrl: 'https://www.peshawarhighcourt.gov.pk/app/site/4/p/Causelists_List.html' },
  { id: 'phc-bannu', name: 'Peshawar High Court, Bannu Bench', shortName: 'PHC Bannu', level: 'HC', city: 'Bannu', statusUrl: 'https://www.peshawarhighcourt.gov.pk/app/site/4/p/Causelists_List.html' },
  { id: 'ict-east', name: 'District Courts Islamabad (East)', shortName: 'ICT East', level: 'District', city: 'Islamabad', statusUrl: 'https://mis.ihc.gov.pk/frmCausLst' },
  { id: 'ict-west', name: 'District Courts Islamabad (West)', shortName: 'ICT West', level: 'District', city: 'Islamabad', statusUrl: 'https://mis.ihc.gov.pk/frmCausLst' },
  { id: 'karachi-south-district', name: 'District Courts Karachi (South)', shortName: 'Karachi South', level: 'District', city: 'Karachi', statusUrl: 'https://cases.districtcourtssindh.gos.pk/causelist' },
  { id: 'karachi-east-district', name: 'District Courts Karachi (East)', shortName: 'Karachi East', level: 'District', city: 'Karachi', statusUrl: 'https://cases.districtcourtssindh.gos.pk/causelist' },
  { id: 'karachi-west-district', name: 'District Courts Karachi (West)', shortName: 'Karachi West', level: 'District', city: 'Karachi', statusUrl: 'https://cases.districtcourtssindh.gos.pk/causelist' },
  { id: 'karachi-central-district', name: 'District Courts Karachi (Central)', shortName: 'Karachi Central', level: 'District', city: 'Karachi', statusUrl: 'https://cases.districtcourtssindh.gos.pk/causelist' },
  { id: 'karachi-malir-district', name: 'District Courts Karachi (Malir)', shortName: 'Karachi Malir', level: 'District', city: 'Karachi', statusUrl: 'https://cases.districtcourtssindh.gos.pk/causelist' },
  // Punjab's 36 sessions divisions, as the District Judiciary's case system lists them (dsj.punjab.gov.pk, 11 Dec 2026).
  { id: 'pb-attock', name: 'District & Sessions Courts Attock', shortName: 'Attock Dist.', level: 'District', city: 'Attock', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-bahawalnagar', name: 'District & Sessions Courts Bahawalnagar', shortName: 'Bahawalnagar Dist.', level: 'District', city: 'Bahawalnagar', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-bahawalpur', name: 'District & Sessions Courts Bahawalpur', shortName: 'Bahawalpur Dist.', level: 'District', city: 'Bahawalpur', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-bhakkar', name: 'District & Sessions Courts Bhakkar', shortName: 'Bhakkar Dist.', level: 'District', city: 'Bhakkar', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-chakwal', name: 'District & Sessions Courts Chakwal', shortName: 'Chakwal Dist.', level: 'District', city: 'Chakwal', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-chiniot', name: 'District & Sessions Courts Chiniot', shortName: 'Chiniot Dist.', level: 'District', city: 'Chiniot', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-dera-ghazi-khan', name: 'District & Sessions Courts Dera Ghazi Khan', shortName: 'Dera Ghazi Khan Dist.', level: 'District', city: 'Dera Ghazi Khan', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-faisalabad', name: 'District & Sessions Courts Faisalabad', shortName: 'Faisalabad Dist.', level: 'District', city: 'Faisalabad', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-gujranwala', name: 'District & Sessions Courts Gujranwala', shortName: 'Gujranwala Dist.', level: 'District', city: 'Gujranwala', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-gujrat', name: 'District & Sessions Courts Gujrat', shortName: 'Gujrat Dist.', level: 'District', city: 'Gujrat', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-hafizabad', name: 'District & Sessions Courts Hafizabad', shortName: 'Hafizabad Dist.', level: 'District', city: 'Hafizabad', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-jhang', name: 'District & Sessions Courts Jhang', shortName: 'Jhang Dist.', level: 'District', city: 'Jhang', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-jhelum', name: 'District & Sessions Courts Jhelum', shortName: 'Jhelum Dist.', level: 'District', city: 'Jhelum', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-kasur', name: 'District & Sessions Courts Kasur', shortName: 'Kasur Dist.', level: 'District', city: 'Kasur', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-khanewal', name: 'District & Sessions Courts Khanewal', shortName: 'Khanewal Dist.', level: 'District', city: 'Khanewal', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-khushab', name: 'District & Sessions Courts Khushab', shortName: 'Khushab Dist.', level: 'District', city: 'Khushab', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-lahore', name: 'District & Sessions Courts Lahore', shortName: 'Lahore Dist.', level: 'District', city: 'Lahore', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-layyah', name: 'District & Sessions Courts Layyah', shortName: 'Layyah Dist.', level: 'District', city: 'Layyah', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-lodhran', name: 'District & Sessions Courts Lodhran', shortName: 'Lodhran Dist.', level: 'District', city: 'Lodhran', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-mandi-bahauddin', name: 'District & Sessions Courts Mandi Bahauddin', shortName: 'Mandi Bahauddin Dist.', level: 'District', city: 'Mandi Bahauddin', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-mianwali', name: 'District & Sessions Courts Mianwali', shortName: 'Mianwali Dist.', level: 'District', city: 'Mianwali', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-multan', name: 'District & Sessions Courts Multan', shortName: 'Multan Dist.', level: 'District', city: 'Multan', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-muzaffargarh', name: 'District & Sessions Courts Muzaffargarh', shortName: 'Muzaffargarh Dist.', level: 'District', city: 'Muzaffargarh', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-nankana-sahib', name: 'District & Sessions Courts Nankana Sahib', shortName: 'Nankana Sahib Dist.', level: 'District', city: 'Nankana Sahib', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-narowal', name: 'District & Sessions Courts Narowal', shortName: 'Narowal Dist.', level: 'District', city: 'Narowal', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-okara', name: 'District & Sessions Courts Okara', shortName: 'Okara Dist.', level: 'District', city: 'Okara', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-pakpattan', name: 'District & Sessions Courts Pakpattan', shortName: 'Pakpattan Dist.', level: 'District', city: 'Pakpattan', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-rahim-yar-khan', name: 'District & Sessions Courts Rahim Yar Khan', shortName: 'Rahim Yar Khan Dist.', level: 'District', city: 'Rahim Yar Khan', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-rajanpur', name: 'District & Sessions Courts Rajanpur', shortName: 'Rajanpur Dist.', level: 'District', city: 'Rajanpur', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-rawalpindi', name: 'District & Sessions Courts Rawalpindi', shortName: 'Rawalpindi Dist.', level: 'District', city: 'Rawalpindi', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-sahiwal', name: 'District & Sessions Courts Sahiwal', shortName: 'Sahiwal Dist.', level: 'District', city: 'Sahiwal', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-sargodha', name: 'District & Sessions Courts Sargodha', shortName: 'Sargodha Dist.', level: 'District', city: 'Sargodha', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-sheikhupura', name: 'District & Sessions Courts Sheikhupura', shortName: 'Sheikhupura Dist.', level: 'District', city: 'Sheikhupura', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-sialkot', name: 'District & Sessions Courts Sialkot', shortName: 'Sialkot Dist.', level: 'District', city: 'Sialkot', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-toba-tek-singh', name: 'District & Sessions Courts Toba Tek Singh', shortName: 'Toba Tek Singh Dist.', level: 'District', city: 'Toba Tek Singh', statusUrl: PUNJAB_DISTRICT_CMS },
  { id: 'pb-vehari', name: 'District & Sessions Courts Vehari', shortName: 'Vehari Dist.', level: 'District', city: 'Vehari', statusUrl: PUNJAB_DISTRICT_CMS },
];

/** Which heading a court sits under in pickers. */
export type CourtGroup = 'apex' | 'hc' | 'punjab' | 'islamabad' | 'sindh' | 'other';
export function courtGroup(c: Pick<Court, 'id' | 'level'>): CourtGroup {
  if (c.level === 'SC' || c.level === 'FCC') return 'apex';
  if (c.level === 'HC') return 'hc';
  if (c.id === 'cjl' || c.id.startsWith('pb-')) return 'punjab';
  if (c.id.startsWith('ict-')) return 'islamabad';
  if (c.id.startsWith('karachi-')) return 'sindh';
  return 'other';
}
export const COURT_GROUPS: { id: CourtGroup; en: string; ur: string }[] = [
  { id: 'apex', en: 'Supreme Court', ur: 'سپریم کورٹ' },
  { id: 'hc', en: 'High Courts', ur: 'ہائی کورٹس' },
  { id: 'punjab', en: 'Punjab district courts', ur: 'پنجاب کی ضلعی عدالتیں' },
  { id: 'islamabad', en: 'Islamabad district courts', ur: 'اسلام آباد کی ضلعی عدالتیں' },
  { id: 'sindh', en: 'Sindh district courts', ur: 'سندھ کی ضلعی عدالتیں' },
  { id: 'other', en: 'Other courts', ur: 'دیگر عدالتیں' },
];
