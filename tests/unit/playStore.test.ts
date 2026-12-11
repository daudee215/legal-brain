import { afterEach, describe, expect, it, vi } from 'vitest';
import { inPlayApp, PLAY_PACKAGE } from '../../src/lib/playStore';

afterEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
  vi.restoreAllMocks();
});

describe('inPlayApp', () => {
  it('is false in an ordinary browser', () => {
    expect(inPlayApp()).toBe(false);
  });

  it('is true when the Play app opened /app/?src=play, and stays true for the visit', () => {
    window.history.replaceState(null, '', '/app/?src=play');
    expect(inPlayApp()).toBe(true);
    window.history.replaceState(null, '', '/app/chamber/');
    expect(inPlayApp()).toBe(true);
  });

  it('is true when Android says the Play app opened the page', () => {
    vi.spyOn(document, 'referrer', 'get').mockReturnValue(`android-app://${PLAY_PACKAGE}/`);
    expect(inPlayApp()).toBe(true);
  });

  it('is not fooled by another app', () => {
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('android-app://com.example.other/');
    expect(inPlayApp()).toBe(false);
  });
});
