export type Role = 'senior' | 'junior' | 'clerk';
export type CourtLevel = 'SC' | 'FCC' | 'HC' | 'District';
export type Jurisdiction = 'Federal' | 'Punjab' | 'Sindh' | 'KP' | 'Balochistan' | 'ICT';
export type CaseCategory =
  | 'Civil'
  | 'Criminal'
  | 'Family'
  | 'Constitutional'
  | 'Rent'
  | 'Banking'
  | 'Tax'
  | 'Service'
  | 'Corporate';
export type CaseStatus = 'pending' | 'adjourned' | 'reserved' | 'decided' | 'disposed';

export const CASE_STATUSES: CaseStatus[] = ['pending', 'adjourned', 'reserved', 'decided', 'disposed'];
export const CASE_CATEGORIES: CaseCategory[] = [
  'Civil',
  'Criminal',
  'Family',
  'Constitutional',
  'Rent',
  'Banking',
  'Tax',
  'Service',
  'Corporate',
];
export const JURISDICTIONS: Jurisdiction[] = ['Federal', 'Punjab', 'Sindh', 'KP', 'Balochistan', 'ICT'];

export interface Court {
  id: string;
  name: string;
  shortName: string;
  level: CourtLevel;
  city: string;
  statusUrl: string;
}
export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
}
export interface Chamber {
  id: string;
  name: string;
  members: Member[];
  /** Solo, Chamber or Firm (absent: Chamber). */
  plan?: import('./lib/plans').Plan;
}
/** 'both': English, then the same in Urdu. */
export type MsgLang = 'both' | 'ur' | 'en';

export interface Client {
  id: string;
  name: string;
  phone: string;
  cnicMasked: string;
  city: string;
  caseIds: string[];
  /** Language of the WhatsApp messages sent to this client; unset means English and Urdu. */
  msgLang?: MsgLang;
  /** Only the person who added it can see it: kept in their private store, never in the chamber's shared data. */
  private?: boolean;
}
export interface Hearing {
  /** Tells it apart from the others once lists are merged. Older entries have none. */
  id?: string;
  date: string;
  proceedings: string;
  nextDate?: string;
  /** The case just before and just after this outcome was recorded, so deleting it can put the case back. Older entries have none. */
  undo?: { before: HearingState; after: HearingState };
}
/** The parts of a case that recording a hearing changes. */
export type HearingState = Pick<Case, 'status' | 'stage' | 'nextHearing' | 'result'>;
/** Time spent on a case: who, which day, how long, what was done. */
export interface WorkEntry {
  id: string;
  date: string;
  minutes: number;
  note: string;
  by: string;
}
export interface Case {
  id: string;
  chamberId: string;
  caseNo: string;
  /** The chamber's own file number, e.g. 2027/014: one series per year of filing. */
  fileNo?: string;
  title: string;
  category: CaseCategory;
  courtId: string;
  judge: string;
  stage: string;
  status: CaseStatus;
  filedOn: string;
  /** The filing date was not given when the case was added: `filedOn` is only the day it was added. */
  filedOnUnknown?: boolean;
  nextHearing?: string;
  clientId: string;
  assignedTo: string[];
  hearings: Hearing[];
  result?: string;
  /** Day key of the hearing the client was last reminded about (WhatsApp). */
  remindedFor?: string;
  /** Time and work log, newest last. */
  work?: WorkEntry[];
  /** Only the person who added the case can see it, with its hearings, fees, deadlines, notes, tasks and files: kept in their private store, never in the chamber's shared data. */
  private?: boolean;
}
export interface CauseListEntry {
  date: string;
  courtId: string;
  bench: string;
  courtRoom: string;
  srNo: number;
  caseId: string;
  /** When the automatic list it came from was fetched. */
  fetchedAt?: string;
}
export interface Section {
  no: string;
  heading: string;
  text: string;
}
export interface Statute {
  id: string;
  title: string;
  year: number;
  jurisdiction: Jurisdiction;
  category: string;
  sourceUrl: string;
  sections: Section[];
}
export interface Judgment {
  id: string;
  courtId: string;
  title: string;
  caseNo: string;
  date: string;
  judges: string[];
  summary: string;
  tags: string[];
  statutesCited: string[];
}
export interface TemplateField {
  key: string;
  label: string;
  type: 'text' | 'date' | 'textarea';
}
export interface DraftTemplate {
  id: string;
  title: string;
  category: CaseCategory;
  court: string;
  fields: TemplateField[];
  body: string;
  /** A template a member made from their own draft (Drafting → Upload): who made it. Built-in templates have none. */
  ownerId?: string;
  /** When a member's own template was last saved (ISO). */
  updatedAt?: string;
  /** Only the person who made it can see it: kept in their private store, never in the chamber's shared data. */
  private?: boolean;
}
export interface DiaryEntry {
  id: string;
  date: string;
  caseId?: string;
  authorId: string;
  text: string;
  /** Only the person who added it can see it: kept in their private store, never in the chamber's shared data. */
  private?: boolean;
}
export interface NewsItem {
  id: string;
  date: string;
  title: string;
  source: string;
  summary: string;
}
export interface AppNotification {
  id: string;
  date: string;
  kind: 'hearing' | 'judgment' | 'news' | 'system';
  title: string;
  read: boolean;
  href?: string;
}
export type Accent = 'bronze' | 'emerald' | 'navy' | 'burgundy' | 'teal';

/** The senior advocate's choices for the whole chamber: colour scheme and what each role may do. */
export interface ChamberProfile {
  tagline?: string;
  address?: string;
  phone?: string;
  email?: string;
  /** The chamber's logo as a small PNG or JPEG data URL, printed on PDFs. */
  logo?: string;
  /** Printed on invoices. */
  ntn?: string;
  /** Sales tax registration number, for a chamber registered for sales tax on services. */
  strn?: string;
  /** Sales tax on services, percent (e.g. 16 in Punjab); none when not registered. */
  taxRate?: number;
  /** e.g. Punjab Sales Tax on Services. */
  taxName?: string;
  /** Bank account or other payment details printed on invoices. */
  payTo?: string;
  /** The next invoice number in this year's series. */
  nextInvoice?: number;
  /** Year of the invoice series, so numbering restarts each January. */
  invoiceYear?: number;
}

export interface ChamberSettings {
  id: string;
  accent: Accent;
  /** Rights per role, replacing the defaults. Absent = defaults. */
  access?: Partial<Record<Role, import('./lib/permissions').Action[]>>;
  /** Rights for one named person (by member id), replacing their role's rights. Absent = follow the role. */
  memberAccess?: Record<string, import('./lib/permissions').Action[]>;
  /** Morning hearing emails to every member (sent by the server). */
  emailReminders?: boolean;
  /** Letterhead details printed on receipts and case reports. */
  profile?: ChamberProfile;
  updatedOn: string;
}

export interface Book {
  id: string;
  /** The uploaded PDF in Documents storage, when this book has a file. */
  docId?: string;
  title: string;
  author: string;
  ownerId: string;
  pages: number;
  addedOn: string;
  /** Only the person who added it can see it: kept in their private store, never in the chamber's shared data. */
  private?: boolean;
}
export interface DocFile {
  id: string;
  name: string;
  folder: string;
  caseId?: string;
  sizeKb: number;
  uploadedOn: string;
  uploadedBy: string;
  /** Key of the file bytes in on-device storage (IndexedDB), when the user uploaded a real file. */
  blobKey?: string;
  mime?: string;
  /** Exact size in bytes (recorded for uploads since shared storage arrived; older rows only have sizeKb). */
  size?: number;
  /** Path in the chamber's Supabase Storage bucket ("<chamberId>/<docId>-<name>"), set once the upload finished. */
  storagePath?: string;
  /** Only the person who added it can see it: kept in their private store, never in the chamber's shared data. */
  private?: boolean;
}
export interface CaseStats {
  total: number;
  byStatus: Record<CaseStatus, number>;
  byCategory: Partial<Record<CaseCategory, number>>;
  byCourt: Record<string, number>;
}

export interface Db {
  chamber: Chamber;
  me: Member;
  courts: Court[];
  clients: Client[];
  cases: Case[];
  causeList: CauseListEntry[];
  statutes: Statute[];
  /** The reference templates that ship with the app (read-only). */
  templates: DraftTemplate[];
  /** Templates the chamber's members made from their own drafts (editable; private ones only for their maker). */
  userTemplates?: DraftTemplate[];
  diary: DiaryEntry[];
  notifications: AppNotification[];
  books: Book[];
  docs: DocFile[];
  fees: FeeLedger[];
  tasks: Task[];
  deadlines: Deadline[];
  precedents: Precedent[];
  expenses: Expense[];
  settings?: ChamberSettings[];
}

export interface FeePayment {
  /** Tells it apart from the others once lists are merged. Older ones have none. */
  id?: string;
  /** Receipt number within the case, given once and never used again. Older ones have none: theirs is their place in the list. */
  no?: number;
  date: string;
  amount: number;
  mode: 'Cash' | 'Cheque' | 'Bank transfer' | 'Online';
  note?: string;
}
/** A client's promise to pay `amount` by `dueOn` (day key). `keptOn` is set once later payments cover it. */
export interface FeePromise {
  id: string;
  amount: number;
  dueOn: string;
  note?: string;
  madeOn: string;
  keptOn?: string;
}
/** Professional fee agreed for a case and what the client has paid so far (PKR). */
export interface FeeLedger {
  caseId: string;
  agreed: number;
  payments: FeePayment[];
  /** Highest receipt number ever given on this case. */
  lastReceipt?: number;
  promises?: FeePromise[];
}
export interface ActivityItem {
  date: string;
  kind: 'hearing' | 'diary' | 'document' | 'payment';
  title: string;
  detail: string;
  href?: string;
}

/** A to-do for someone in the chamber (e.g. "collect certified copy"), optionally tied to a case. */
export interface Task {
  id: string;
  title: string;
  caseId?: string;
  assigneeId: string;
  due?: string; // day key
  done: boolean;
  createdAt: string;
  /** Only the person who added it can see it: kept in their private store, never in the chamber's shared data. */
  private?: boolean;
}
/** A limitation countdown started when an order/judgment is passed. Copy dates extend it (s.12 Limitation Act). */
export interface Deadline {
  id: string;
  caseId: string;
  remedyId: string;
  orderDate: string; // day key
  copyAppliedOn?: string;
  copyReadyOn?: string;
  filedOn?: string;
  note?: string;
}
/** A citation the lawyer relies on, tagged by legal issue — her own notes, not reporter text. */
export interface Precedent {
  id: string;
  citation: string;
  title: string;
  court?: string;
  year?: number;
  tags: string[];
  note: string;
  caseIds: string[];
}
/** Money spent on a case (court fee, stamp paper, photocopies, munshi) — reimbursable from the client. */
export interface Expense {
  id: string;
  caseId: string;
  date: string;
  amount: number;
  kind: 'Court fee' | 'Stamp paper' | 'Photocopies' | 'Certified copy' | 'Travel' | 'Munshi' | 'Other';
  note?: string;
  reimbursed: boolean;
}
