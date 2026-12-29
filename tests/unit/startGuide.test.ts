import { describe, expect, it } from 'vitest';
import { DICT } from '../../src/lib/i18n-dict';
import { START_GUIDE } from '../../src/lib/startGuide';

const say = (key: string, lang: 'en' | 'ur') => (DICT as Record<string, { en: string; ur: string }>)[key][lang];

describe('start guide', () => {
  it('has the same steps in English and Urdu', () => {
    expect(START_GUIDE.ur.steps).toHaveLength(START_GUIDE.en.steps.length);
    expect(START_GUIDE.ur.tips).toHaveLength(START_GUIDE.en.tips.length);
    START_GUIDE.en.steps.forEach((s, i) => expect(START_GUIDE.ur.steps[i].link?.href).toBe(s.link?.href));
  });

  it('names menus and buttons the way the app labels them', () => {
    const text = (l: 'en' | 'ur') => JSON.stringify(START_GUIDE[l]);
    for (const l of ['en', 'ur'] as const) {
      for (const key of ['nav./app/cases/', 'cases.add', 'case.recordOutcome', 'out.tellClient', 'nav./app/cause-list/', 'acct.menu', 'push.title', 'chamber.sendInvite', 'fb.menu', 'studio.tab.profile', 'studio.tab.look']) {
        expect(text(l), `${key} (${l})`).toContain(say(key, l));
      }
    }
  });
});
