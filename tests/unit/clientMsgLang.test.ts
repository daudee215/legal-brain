import { describe, expect, it } from 'vitest';
import { reminderMessage } from '../../src/lib/reminders';
import { outcomeMessage } from '../../src/lib/whatsapp';
import { addClient, updateClient } from '../../src/lib/mutations';
import { getDb } from '../../src/lib/store';

const rem = {
  clientName: 'Rashid Mehmood',
  caseTitle: 'Rashid v. Punjab',
  caseNo: 'W.P. 1/2026',
  court: 'Lahore High Court',
  dayKey: '2026-12-14',
  time: '09:00 AM',
  timeIso: '2026-12-14T09:00:00+05:00',
  courtRoom: '7',
  srNo: 12,
  attend: true,
};
const out = { clientName: 'Rashid Mehmood', caseTitle: 'Rashid v. Punjab', caseNo: 'W.P. 1/2026', court: 'LHC', happened: 'Adjourned', nextDate: '2026-12-21' };
const hasUrdu = /[؀-ۿ]/;

describe('client messages in the client’s language', () => {
  it('Urdu only: a full Urdu reminder with Urdu day, date and time, and no English sentence', () => {
    const m = reminderMessage({ ...rem, lang: 'ur' });
    expect(m).toContain('السلام علیکم Rashid');
    expect(m).toContain('پیر، 14 دسمبر 2026 کو صبح 9:00');
    expect(m).toContain('کمرہ عدالت 7، سیریل نمبر 12');
    expect(m).toContain('براہ کرم وقت پر عدالت میں حاضر ہوں۔');
    expect(m).not.toMatch(/Reminder|Please|Assalam/);
  });

  it('English only has no Urdu; the default has both, the Urdu part with Urdu dates', () => {
    expect(reminderMessage({ ...rem, lang: 'en' })).not.toMatch(hasUrdu);
    const both = reminderMessage(rem);
    expect(both).toContain('Mon, 14 Dec 2026 at 09:00 AM');
    expect(both).toContain('14 دسمبر 2026');
    expect(both.match(/Assalam|السلام/g)).toHaveLength(1); // one greeting, not two
  });

  it('the hearing update says what happened in Urdu', () => {
    const m = outcomeMessage({ ...out, lang: 'ur' });
    expect(m).toContain('سماعت ملتوی ہو گئی۔');
    expect(m).toContain('اگلی تاریخ: 21 دسمبر 2026');
    expect(m).not.toMatch(/Update|Today|Next date/);
    expect(outcomeMessage({ ...out, lang: 'en' })).not.toMatch(hasUrdu);
    const both = outcomeMessage(out);
    expect(both).toContain('Today: Adjourned.');
    expect(both).toContain('سماعت ملتوی ہو گئی۔');
  });

  it('keeps what the lawyer typed when it is not one of the standard outcomes', () => {
    expect(outcomeMessage({ caseTitle: 'A v. B', happened: 'Compromise filed', lang: 'ur' })).toContain('Compromise filed۔');
  });

  it('saves the choice on the client; English and Urdu is the default and is not stored', () => {
    const cl = addClient({ name: 'Ali Raza', phone: '0300-1234567' });
    updateClient(cl.id, { msgLang: 'ur' });
    expect(getDb().clients.find((c) => c.id === cl.id)?.msgLang).toBe('ur');
    updateClient(cl.id, { msgLang: 'both' });
    expect(getDb().clients.find((c) => c.id === cl.id)?.msgLang).toBeUndefined();
  });
});
