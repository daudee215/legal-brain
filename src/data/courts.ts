/**
 * The courts list that ships with the app (never stored in the database).
 * Kept in its own file so the public client status page can name a court without loading the whole library.
 */
import type { Court } from '../types';

export const courts: Court[] = [
  { id: 'sc', name: 'Supreme Court of Pakistan', shortName: 'SC', level: 'SC', city: 'Islamabad', statusUrl: 'https://www.supremecourt.gov.pk' },
  { id: 'fcc', name: 'Federal Constitutional Court', shortName: 'FCC', level: 'FCC', city: 'Islamabad', statusUrl: 'https://www.fccp.gov.pk/online-case-information' },
  { id: 'lhc', name: 'Lahore High Court', shortName: 'LHC', level: 'HC', city: 'Lahore', statusUrl: 'https://www.lhc.gov.pk' },
  { id: 'ihc', name: 'Islamabad High Court', shortName: 'IHC', level: 'HC', city: 'Islamabad', statusUrl: 'https://www.ihc.gov.pk' },
  { id: 'shc', name: 'Sindh High Court', shortName: 'SHC', level: 'HC', city: 'Karachi', statusUrl: 'https://sindhhighcourt.gov.pk/causelist.php' },
  { id: 'cjl', name: 'Civil Courts Lahore', shortName: 'Civil Lhr', level: 'District', city: 'Lahore', statusUrl: 'https://www.lhc.gov.pk' },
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
];
