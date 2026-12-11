import { describe, expect, it } from 'vitest';
import { courtGroup, courts, PUNJAB_DISTRICT_CMS } from '../../src/data/courts';
import { matchCourt } from '../../src/lib/importCases';
import { exportBackup, getDb, importBackup } from '../../src/lib/store';

const punjab = courts.filter((c) => c.id.startsWith('pb-'));

describe('Punjab district courts', () => {
  it('has all 36 sessions divisions, each once, linked to the District Judiciary case system', () => {
    expect(punjab).toHaveLength(36);
    expect(new Set(courts.map((c) => c.id)).size).toBe(courts.length);
    for (const c of punjab) {
      expect(c.level).toBe('District');
      expect(c.statusUrl).toBe(PUNJAB_DISTRICT_CMS);
      expect(courtGroup(c)).toBe('punjab');
    }
    expect(punjab.map((c) => c.city)).toEqual(expect.arrayContaining(['Dera Ghazi Khan', 'Mandi Bahauddin', 'Rahim Yar Khan', 'Toba Tek Singh']));
  });

  it('groups every court under a heading', () => {
    expect(courts.filter((c) => courtGroup(c) === 'other')).toEqual([]);
    expect(courtGroup({ id: 'lhc', level: 'HC' })).toBe('hc');
    expect(courtGroup({ id: 'cjl', level: 'District' })).toBe('punjab');
  });

  it('spreadsheet import finds a district by name, and still prefers the High Court for "Lahore High Court"', () => {
    expect(matchCourt('Faisalabad', courts)?.id).toBe('pb-faisalabad');
    expect(matchCourt('Sessions Court Rawalpindi', courts)?.id).toBe('pb-rawalpindi');
    expect(matchCourt('Lahore High Court', courts)?.id).toBe('lhc');
    expect(matchCourt('', courts)?.id).toBe('cjl'); // the old fallback is unchanged
  });

  it('an old save gets the corrected link for a court it already had, and the new courts', () => {
    const saved = JSON.parse(exportBackup());
    saved.db.courts = [{ ...courts.find((c) => c.id === 'cjl')!, statusUrl: 'https://www.lhc.gov.pk' }];
    importBackup(JSON.stringify(saved));
    const db = getDb();
    expect(db.courts.find((c) => c.id === 'cjl')?.statusUrl).toBe(PUNJAB_DISTRICT_CMS);
    expect(db.courts.filter((c) => c.id.startsWith('pb-'))).toHaveLength(36);
  });
});

describe('district court by city', () => {
  it('picks sessions or civil in Lahore as the text says', () => {
    expect(matchCourt('Sessions Court Lahore', courts)?.id).toBe('pb-lahore');
    expect(matchCourt('Civil Judge Lahore', courts)?.id).toBe('cjl');
    expect(matchCourt('Civil Court Multan', courts)?.id).toBe('pb-multan');
  });
});
