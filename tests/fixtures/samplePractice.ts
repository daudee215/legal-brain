/**
 * TEST-ONLY sample practice. Every person, case, fee and note here is invented.
 * Nothing under src/ may import this file (tests/unit/architecture.test.ts checks).
 *
 * Unit tests import `samplePractice` or call `loadSamplePractice()`; the Playwright fixture
 * (tests/e2e/fixtures.ts) writes `savedSamplePractice()` into localStorage before each page loads.
 * Dates are relative to `today` (PKT) so the dashboard always has hearings today and tomorrow.
 */
import { courts, statutes, templates } from '../../src/data/library';
import { addDays, pktIso, todayKey } from '../../src/lib/dates';
import type { Case, Db, FeePayment, Hearing } from '../../src/types';

/** localStorage key and saved format used by src/lib/store.ts. */
export const PRACTICE_KEY = 'lb.db.v1';

export function buildSamplePractice(today: string = todayKey()): Db {
  const T = today;
  const d = (n: number, hhmm = '09:00') => pktIso(addDays(T, n), hhmm);
  const k = (n: number) => addDays(T, n);

  const members: Db['chamber']['members'] = [
    { id: 'm1', name: 'Ayesha Khan', email: 'ayesha@example.pk', role: 'senior' },
    { id: 'm2', name: 'Bilal Ahmed', email: 'bilal@example.pk', role: 'junior' },
    { id: 'm3', name: 'Rashid Mehmood', email: 'rashid@example.pk', role: 'clerk' },
  ];

  const clients: Db['clients'] = [
    { id: 'c1', name: 'Muhammad Usman', phone: '0300-1234567', cnicMasked: '35202-*****-1', city: 'Lahore', caseIds: ['k1', 'k9'] },
    { id: 'c2', name: 'Fatima Bibi', phone: '0321-7654321', cnicMasked: '35201-*****-4', city: 'Lahore', caseIds: ['k2'] },
    { id: 'c3', name: 'Zahid Traders (Pvt) Ltd', phone: '042-35761234', cnicMasked: 'NTN 1234567-8', city: 'Lahore', caseIds: ['k3', 'k10'] },
    { id: 'c4', name: 'Sana Iqbal', phone: '0333-2223344', cnicMasked: '61101-*****-2', city: 'Islamabad', caseIds: ['k4', 'k11'] },
    { id: 'c5', name: 'Haji Abdul Ghafoor', phone: '0345-9988776', cnicMasked: '42101-*****-7', city: 'Karachi', caseIds: ['k5'] },
    { id: 'c6', name: 'Imran Siddiqui', phone: '0312-4455667', cnicMasked: '35202-*****-9', city: 'Lahore', caseIds: ['k6', 'k12'] },
    { id: 'c7', name: 'Nadia Hussain', phone: '0301-5566778', cnicMasked: '61101-*****-6', city: 'Islamabad', caseIds: ['k7', 'k13'] },
    { id: 'c8', name: 'Pak Agro Industries', phone: '021-34567890', cnicMasked: 'NTN 7654321-0', city: 'Karachi', caseIds: ['k8', 'k14'] },
  ];

  function h(n: number, proceedings: string, next?: number): Hearing {
    return { date: d(n), proceedings, nextDate: next === undefined ? undefined : d(next) };
  }

  const cases: Case[] = [
    {
      id: 'k1', chamberId: 'ch1', caseNo: 'Crl. Misc. 4521-B/2026', title: 'Muhammad Usman v. The State', category: 'Criminal',
      courtId: 'lhc', judge: 'Hon. Judge (Single Bench-IV)', stage: 'Arguments on bail', status: 'pending', filedOn: k(-40),
      nextHearing: d(0, '09:00'), clientId: 'c1', assignedTo: ['m1', 'm2'], fileNo: '2026/014',
      work: [
        { id: 'w1', date: k(-36), minutes: 90, note: 'Drafted bail petition and grounds', by: 'm2' },
        { id: 'w2', date: k(-21), minutes: 45, note: 'Conference with client on police report', by: 'm1' },
        { id: 'w3', date: k(-8), minutes: 150, note: 'Research on bail in non-prohibitory offences; case law brief', by: 'm2' },
        { id: 'w4', date: k(-7), minutes: 120, note: 'Arguments before the court (part heard)', by: 'm1' },
      ],
      hearings: [h(-35, 'Notice issued to the State; record requisitioned.', -20), h(-20, 'Report of police not received; adjourned.', -7), h(-7, 'Partial arguments heard; adjourned for remaining arguments.', 0)],
    },
    {
      id: 'k2', chamberId: 'ch1', caseNo: 'Family Suit 812/2026', title: 'Fatima Bibi v. Kamran Ali (Maintenance)', category: 'Family',
      courtId: 'cjl', judge: 'Judge Family Court-III', stage: 'Evidence of plaintiff', status: 'pending', filedOn: k(-120),
      nextHearing: d(0, '10:30'), clientId: 'c2', assignedTo: ['m2'],
      hearings: [h(-100, 'Pre-trial reconciliation failed.', -60), h(-60, 'Issues framed.', -14), h(-14, 'PW-1 examined in chief.', 0)],
    },
    {
      id: 'k3', chamberId: 'ch1', caseNo: 'W.P. 30112/2026', title: 'Zahid Traders v. Federation of Pakistan', category: 'Tax',
      courtId: 'lhc', judge: 'Hon. Judge (Single Bench-IX)', stage: 'Reply awaited', status: 'adjourned', filedOn: k(-60),
      nextHearing: d(0, '11:00'), clientId: 'c3', assignedTo: ['m1'],
      hearings: [h(-55, 'Notice; interim relief granted till next date.', -21), h(-21, 'Respondents sought time for para-wise comments.', 0)],
    },
    {
      id: 'k4', chamberId: 'ch1', caseNo: 'W.P. 2210/2026', title: 'Sana Iqbal v. Capital Development Authority', category: 'Service',
      courtId: 'ihc', judge: 'Hon. Judge (Single Bench-II)', stage: 'Final arguments', status: 'pending', filedOn: k(-90),
      nextHearing: d(1, '09:30'), clientId: 'c4', assignedTo: ['m1', 'm2'],
      hearings: [h(-80, 'Comments filed by CDA.', -30), h(-30, 'Rejoinder filed; fixed for arguments.', 1)],
    },
    {
      id: 'k5', chamberId: 'ch1', caseNo: 'Suit 1145/2025', title: 'Haji Abdul Ghafoor v. Karachi Development Authority', category: 'Civil',
      courtId: 'shc', judge: 'Hon. Judge (Original Side)', stage: 'Evidence of defendants', status: 'pending', filedOn: k(-400),
      nextHearing: d(1, '11:00'), clientId: 'c5', assignedTo: ['m1'],
      hearings: [h(-200, 'Issues settled; commissioner appointed for evidence.', -90), h(-90, 'Plaintiff evidence closed.', 1)],
    },
    {
      id: 'k6', chamberId: 'ch1', caseNo: 'Rent Petition 77/2026', title: 'Imran Siddiqui v. Shahbaz Ahmed (Ejectment)', category: 'Rent',
      courtId: 'cjl', judge: 'Rent Controller-II', stage: 'Leave to contest', status: 'pending', filedOn: k(-30),
      nextHearing: d(3, '10:00'), clientId: 'c6', assignedTo: ['m2'],
      hearings: [h(-25, 'Notice issued to respondent.', -5), h(-5, 'Respondent filed application for leave to contest.', 3)],
    },
    {
      id: 'k7', chamberId: 'ch1', caseNo: 'Const. P. 18/2026', title: 'Nadia Hussain v. Federation (Right to Information)', category: 'Constitutional',
      courtId: 'fcc', judge: 'Bench of three Hon’ble Judges', stage: 'Pre-admission notice', status: 'pending', filedOn: k(-20),
      nextHearing: d(4, '10:00'), clientId: 'c7', assignedTo: ['m1'],
      hearings: [h(-15, 'Office objections removed; fixed for hearing.', 4)],
    },
    {
      id: 'k8', chamberId: 'ch1', caseNo: 'C.P.L.A. 902-K/2026', title: 'Pak Agro Industries v. Federal Board of Revenue', category: 'Tax',
      courtId: 'sc', judge: 'Bench of two Hon’ble Judges', stage: 'Leave hearing', status: 'reserved', filedOn: k(-150),
      nextHearing: d(6, '09:00'), clientId: 'c8', assignedTo: ['m1'],
      hearings: [h(-110, 'Notice to respondents.', -40), h(-40, 'Arguments heard; judgment reserved, to be announced.', 6)],
    },
    {
      id: 'k9', chamberId: 'ch1', caseNo: 'Crl. Appeal 330/2025', title: 'Muhammad Usman v. The State (Conviction u/s 489-F PPC)', category: 'Criminal',
      courtId: 'lhc', judge: 'Hon. Judge (Criminal Bench)', stage: 'Awaiting fixation', status: 'pending', filedOn: k(-300),
      clientId: 'c1', assignedTo: ['m2'],
      hearings: [h(-280, 'Admitted for regular hearing; sentence suspended.')],
    },
    {
      id: 'k10', chamberId: 'ch1', caseNo: 'Banking Suit 45/2026', title: 'Allied Bank Ltd v. Zahid Traders', category: 'Banking',
      courtId: 'lhc', judge: 'Hon. Judge (Banking Court)', stage: 'Leave to defend', status: 'adjourned', filedOn: k(-75),
      nextHearing: d(9, '11:30'), clientId: 'c3', assignedTo: ['m1'],
      hearings: [h(-60, 'PLA filed by defendant.', -10), h(-10, 'Arguments on PLA part-heard.', 9)],
    },
    {
      id: 'k11', chamberId: 'ch1', caseNo: 'Civil Revision 512/2024', title: 'Sana Iqbal v. Mst. Rukhsana', category: 'Civil',
      courtId: 'ihc', judge: 'Hon. Judge (Single Bench-I)', stage: 'Decided', status: 'decided', filedOn: k(-700),
      clientId: 'c4', assignedTo: ['m1'], result: 'Revision allowed; impugned judgments set aside and suit decreed in favour of petitioner.',
      hearings: [h(-400, 'Arguments heard.', -380), h(-380, 'Judgment announced: revision allowed.')],
    },
    {
      id: 'k12', chamberId: 'ch1', caseNo: 'Guardian Petition 210/2026', title: 'Imran Siddiqui v. Mst. Hina (Custody)', category: 'Family',
      courtId: 'cjl', judge: 'Guardian Judge-I', stage: 'Meeting schedule', status: 'pending', filedOn: k(-50),
      nextHearing: d(12, '10:00'), clientId: 'c6', assignedTo: ['m2'],
      hearings: [h(-45, 'Interim meeting schedule fixed.', -3), h(-3, 'Report of meeting submitted.', 12)],
    },
    {
      id: 'k13', chamberId: 'ch1', caseNo: 'I.C.A. 88/2026', title: 'Nadia Hussain v. NADRA', category: 'Service',
      courtId: 'ihc', judge: 'Division Bench', stage: 'Disposed of', status: 'disposed', filedOn: k(-200),
      clientId: 'c7', assignedTo: ['m1'], result: 'Disposed of with direction to respondents to decide representation within 30 days.',
      hearings: [h(-150, 'Disposed of with directions.')],
    },
    {
      id: 'k14', chamberId: 'ch1', caseNo: 'J.M. 14/2026', title: 'Pak Agro Industries v. Registrar of Companies', category: 'Corporate',
      courtId: 'shc', judge: 'Hon. Judge (Company Bench)', stage: 'Notice', status: 'pending', filedOn: k(-10),
      nextHearing: d(16, '09:30'), clientId: 'c8', assignedTo: ['m1', 'm2'],
      hearings: [h(-8, 'Notice issued to SECP and Registrar.', 16)],
    },
  ];

  const causeList: Db['causeList'] = [
    { date: k(0), courtId: 'lhc', bench: 'Single Bench-IV', courtRoom: '12', srNo: 7, caseId: 'k1' },
    { date: k(0), courtId: 'lhc', bench: 'Single Bench-IX', courtRoom: '21', srNo: 15, caseId: 'k3' },
    { date: k(0), courtId: 'cjl', bench: 'Family Court-III', courtRoom: 'Model Town', srNo: 22, caseId: 'k2' },
    { date: k(1), courtId: 'ihc', bench: 'Single Bench-II', courtRoom: '2', srNo: 4, caseId: 'k4' },
    { date: k(1), courtId: 'shc', bench: 'Original Side', courtRoom: '9', srNo: 31, caseId: 'k5' },
  ];

  const diary: Db['diary'] = [
    { id: 'd1', date: d(0, '08:00'), caseId: 'k1', authorId: 'm1', text: 'Carry certified copy of FIR and medical report. Cite the latest SC bail judgment on further inquiry.' },
    { id: 'd2', date: d(0, '08:15'), caseId: 'k2', authorId: 'm2', text: 'PW-2 (sister) confirmed attendance. Keep salary slips of defendant ready for cross.' },
    { id: 'd3', date: d(-1, '18:30'), authorId: 'm1', text: 'Bar Council election meeting at 4 pm Friday.' },
    { id: 'd4', date: d(-3, '17:00'), caseId: 'k3', authorId: 'm1', text: 'Client to send sales tax returns for last 3 years before next date.' },
    { id: 'd5', date: d(1, '07:45'), caseId: 'k4', authorId: 'm3', text: 'File brief to be collected from IHC photocopy shop; 3 sets.' },
    { id: 'd6', date: d(-7, '19:00'), caseId: 'k1', authorId: 'm2', text: 'Partial arguments went well; judge asked about recovery memo.' },
  ];


  const notifications: Db['notifications'] = [
    { id: 'n1', date: d(0, '07:00'), kind: 'hearing', title: '3 of your cases are fixed today', read: false, href: '/app/cause-list/' },
    { id: 'n2', date: d(0, '06:30'), kind: 'hearing', title: 'Sana Iqbal v. CDA fixed tomorrow at IHC, Court 2', read: false, href: '/app/case/?id=k4' },
    { id: 'n3', date: d(-1, '16:00'), kind: 'judgment', title: 'New SC judgment on bail u/s 497 CrPC relevant to 1 case', read: false, href: '/app/case-law/' },
    { id: 'n4', date: d(-2, '12:00'), kind: 'news', title: 'High Courts to expand e-filing', read: true, href: '/app/news/' },
    { id: 'n5', date: d(-3, '10:00'), kind: 'system', title: 'Bilal Ahmed joined your chamber', read: true, href: '/app/chamber/' },
    { id: 'n6', date: d(-5, '09:00'), kind: 'hearing', title: 'Judgment reserved in Pak Agro v. FBR', read: true, href: '/app/case/?id=k8' },
    { id: 'n7', date: d(-8, '09:00'), kind: 'system', title: 'Welcome to Wakeel Pro', read: true },
    { id: 'n8', date: d(-9, '15:00'), kind: 'judgment', title: 'Limitation: SC on condonation of delay', read: true, href: '/app/case-law/' },
  ];

  const books: Db['books'] = [
    { id: 'b1', title: 'Commentary on the Code of Criminal Procedure (my copy)', author: 'Uploaded by owner', ownerId: 'm1', pages: 1840, addedOn: k(-200) },
    { id: 'b2', title: 'Law of Evidence — Qanun-e-Shahadat (my copy)', author: 'Uploaded by owner', ownerId: 'm1', pages: 1120, addedOn: k(-150) },
    { id: 'b3', title: 'Family Laws of Pakistan (my copy)', author: 'Uploaded by owner', ownerId: 'm1', pages: 760, addedOn: k(-90) },
    { id: 'b4', title: 'Civil Procedure Code with Rules (my copy)', author: 'Uploaded by owner', ownerId: 'm1', pages: 2010, addedOn: k(-30) },
  ];

  const docs: Db['docs'] = [
    { id: 'f1', name: 'Bail petition - Usman.pdf', folder: 'Pleadings', caseId: 'k1', sizeKb: 412, uploadedOn: k(-40), uploadedBy: 'm2' },
    { id: 'f2', name: 'FIR 512-26 certified copy.pdf', folder: 'Evidence', caseId: 'k1', sizeKb: 220, uploadedOn: k(-39), uploadedBy: 'm3' },
    { id: 'f3', name: 'Order sheet 07-day.pdf', folder: 'Orders', caseId: 'k1', sizeKb: 95, uploadedOn: k(-7), uploadedBy: 'm3' },
    { id: 'f4', name: 'Plaint - maintenance.docx', folder: 'Pleadings', caseId: 'k2', sizeKb: 88, uploadedOn: k(-120), uploadedBy: 'm2' },
    { id: 'f5', name: 'Nikahnama.jpg', folder: 'Evidence', caseId: 'k2', sizeKb: 1310, uploadedOn: k(-118), uploadedBy: 'm3' },
    { id: 'f6', name: 'Writ petition - Zahid Traders.pdf', folder: 'Pleadings', caseId: 'k3', sizeKb: 640, uploadedOn: k(-60), uploadedBy: 'm1' },
    { id: 'f7', name: 'Interim order.pdf', folder: 'Orders', caseId: 'k3', sizeKb: 120, uploadedOn: k(-55), uploadedBy: 'm3' },
    { id: 'f8', name: 'Appointment letter.pdf', folder: 'Evidence', caseId: 'k4', sizeKb: 300, uploadedOn: k(-90), uploadedBy: 'm3' },
    { id: 'f9', name: 'Letter to CDA.docx', folder: 'Correspondence', caseId: 'k4', sizeKb: 45, uploadedOn: k(-85), uploadedBy: 'm2' },
    { id: 'f10', name: 'Judgment - revision allowed.pdf', folder: 'Orders', caseId: 'k11', sizeKb: 880, uploadedOn: k(-380), uploadedBy: 'm1' },
    { id: 'f11', name: 'Bar license renewal.pdf', folder: 'Personal', sizeKb: 150, uploadedOn: k(-20), uploadedBy: 'm1' },
    { id: 'f12', name: 'CPLA paper book.pdf', folder: 'Pleadings', caseId: 'k8', sizeKb: 5400, uploadedOn: k(-150), uploadedBy: 'm1' },
  ];

  const P = (n: number, amount: number, mode: FeePayment['mode'], note?: string): FeePayment => ({ date: k(n), amount, mode, note });
  const fees: Db['fees'] = [
    { caseId: 'k1', agreed: 150000, payments: [P(-40, 75000, 'Cash', 'Retainer'), P(-8, 25000, 'Bank transfer')] },
    { caseId: 'k2', agreed: 80000, payments: [P(-60, 40000, 'Cash', 'Retainer'), P(-12, 20000, 'Online')] },
    { caseId: 'k3', agreed: 350000, payments: [P(-50, 200000, 'Cheque', 'Retainer'), P(-5, 150000, 'Cheque', 'Final instalment')] },
    { caseId: 'k4', agreed: 120000, payments: [P(-30, 60000, 'Bank transfer', 'Retainer')] },
    { caseId: 'k5', agreed: 500000, payments: [P(-300, 200000, 'Cheque', 'Retainer'), P(-120, 100000, 'Cheque'), P(-25, 50000, 'Bank transfer')] },
    { caseId: 'k6', agreed: 60000, payments: [P(-45, 30000, 'Cash', 'Retainer')] },
    { caseId: 'k7', agreed: 200000, payments: [P(-70, 100000, 'Bank transfer', 'Retainer'), P(-2, 50000, 'Online')] },
    { caseId: 'k8', agreed: 750000, payments: [P(-160, 400000, 'Cheque', 'Retainer'), P(-15, 150000, 'Cheque')] },
    { caseId: 'k9', agreed: 180000, payments: [P(-200, 180000, 'Cash', 'Paid in full')] },
    { caseId: 'k10', agreed: 300000, payments: [P(-35, 100000, 'Bank transfer', 'Retainer')] },
    { caseId: 'k11', agreed: 90000, payments: [P(-500, 90000, 'Cash', 'Paid in full')] },
    { caseId: 'k12', agreed: 70000, payments: [P(-20, 35000, 'Online', 'Retainer')] },
    { caseId: 'k13', agreed: 150000, payments: [P(-28, 50000, 'Bank transfer', 'Retainer')] },
    { caseId: 'k14', agreed: 250000, payments: [P(-55, 125000, 'Cheque', 'Retainer'), P(-1, 25000, 'Online')] },
  ];


  return {
    chamber: { id: 'ch1', name: 'Khan & Associates', members },
    me: members[0],
    courts,
    clients,
    cases,
    causeList,
    statutes,
    templates,
    diary,
    notifications,
    books,
    docs,
    fees,
    tasks: [
      { id: 't1', title: 'Apply for certified copy of order dated last week', caseId: 'k6', assigneeId: 'm3', due: k(1), done: false, createdAt: d(-2) },
      { id: 't2', title: 'Prepare written arguments', caseId: 'k3', assigneeId: 'm2', due: k(3), done: false, createdAt: d(-4) },
      { id: 't3', title: 'Collect brief from photocopy shop (3 sets)', caseId: 'k4', assigneeId: 'm3', due: k(0), done: false, createdAt: d(-1) },
      { id: 't4', title: 'Call client for salary slips', caseId: 'k2', assigneeId: 'm2', due: k(-1), done: true, createdAt: d(-5) },
    ],
    deadlines: [
      { id: 'dl1', caseId: 'k9', remedyId: 'crim-appeal-hc', orderDate: k(-40), copyAppliedOn: k(-38), copyReadyOn: k(-30), note: 'Appeal against conviction u/s 489-F' },
    ],
    precedents: [
      { id: 'p1', citation: 'Illustrative: SC bail principle', title: 'Bail in non-prohibitory offences is the rule', court: 'Supreme Court', year: 2026, tags: ['bail', '497 CrPC'], note: 'Use for post-arrest bail where offence is outside the prohibitory clause.', caseIds: ['k1'] },
      { id: 'p2', citation: 'Illustrative: LHC 489-F security cheque', title: 'Security cheque does not attract 489-F', court: 'Lahore High Court', year: 2026, tags: ['489-F', 'cheque'], note: 'Distinguish where cheque was given as guarantee.', caseIds: ['k9'] },
    ],
    expenses: [
      { id: 'e1', caseId: 'k5', date: k(-60), amount: 15000, kind: 'Court fee', reimbursed: true },
      { id: 'e2', caseId: 'k8', date: k(-20), amount: 4500, kind: 'Photocopies', note: 'Paper books, 6 sets', reimbursed: false },
      { id: 'e3', caseId: 'k1', date: k(-8), amount: 1200, kind: 'Certified copy', reimbursed: false },
    ],
  };
}

export const samplePractice: Db = buildSamplePractice();

/** The sample practice in the exact shape store.ts saves to localStorage. */
export function savedSamplePractice(db: Db = buildSamplePractice()): string {
  return JSON.stringify({ v: 1, mode: 'mine', savedAt: new Date().toISOString(), db });
}

/** The sample chamber and its three members with no cases, clients, fees or notes. */
export function emptySamplePractice(): Db {
  return {
    ...buildSamplePractice(),
    cases: [],
    clients: [],
    causeList: [],
    diary: [],
    notifications: [],
    books: [],
    docs: [],
    fees: [],
    tasks: [],
    deadlines: [],
    precedents: [],
    expenses: [],
  };
}

/** Unit tests: make the sample practice (or, with `empty`, just its chamber and members) this device's saved practice. */
export function loadSamplePractice({ empty = false }: { empty?: boolean } = {}) {
  window.localStorage.setItem(PRACTICE_KEY, savedSamplePractice(empty ? emptySamplePractice() : buildSamplePractice()));
}

/** Unit tests: forget the device practice, as on a fresh device. */
export function clearDevicePractice() {
  window.localStorage.removeItem(PRACTICE_KEY);
}
