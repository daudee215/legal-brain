/** A page left open overnight shows the new day, also without signal or without an account. */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { todayKey } from '../../src/lib/dates';
import { useData } from '../../src/lib/useData';

function Page() {
  return <p>{useData(async () => `Today is ${todayKey()}`) ?? 'loading'}</p>;
}
beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-28T20:00:00+05:00') });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it.each(['visibilitychange', 'focus', 'left in front'])('moves to the new day (%s)', async (how) => {
  render(<Page />);
  await act(async () => {});
  expect(screen.getByText('Today is 2026-12-28')).toBeTruthy();
  vi.setSystemTime(Date.parse('2026-12-29T08:00:00+05:00'));
  await act(async () => {
    if (how === 'visibilitychange') document.dispatchEvent(new Event(how));
    else if (how === 'focus') window.dispatchEvent(new Event(how));
    else await vi.advanceTimersByTimeAsync(61_000);
  });
  expect(screen.getByText('Today is 2026-12-29')).toBeTruthy();
});
