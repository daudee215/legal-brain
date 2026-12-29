/** A record that cannot be read: the page can say so instead of loading for ever, and the operator is told. */
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const reported = vi.hoisted(() => [] as unknown[]);
vi.mock('../../src/lib/errorReport', () => ({ reportError: async (e: unknown) => void reported.push(e) }));

import { updateDb } from '../../src/lib/store';
import { useData, useLoadFailed } from '../../src/lib/useData';
import { loadSamplePractice } from '../fixtures/samplePractice';

let read: () => Promise<string>;
function Page() {
  const data = useData(() => read());
  const failed = useLoadFailed();
  return <p>{data ?? (failed ? 'could not load' : 'loading')}</p>;
}
const change = () => act(async () => updateDb((db) => void (db.chamber.name += '.')));

beforeEach(() => {
  reported.length = 0;
  loadSamplePractice();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

it('says so, and shows the page once the record is put right', async () => {
  const bad = new TypeError('bad record');
  read = () => Promise.reject(bad);
  render(<Page />);
  expect(await screen.findByText('could not load')).toBeInTheDocument();
  expect(reported).toEqual([bad]);
  expect(console.error).toHaveBeenCalledWith(bad);
  read = async () => 'Cases';
  await change();
  expect(screen.getByText('Cases')).toBeInTheDocument();
});

it('keeps what is on screen when a later read fails, and forgets a page that was left', async () => {
  read = async () => 'Cases';
  const { unmount } = render(<Page />);
  expect(await screen.findByText('Cases')).toBeInTheDocument();
  read = () => Promise.reject(new Error('later'));
  await change();
  expect(reported).toHaveLength(1);
  expect(screen.getByText('Cases')).toBeInTheDocument();
  unmount();

  const left = render(<Page />);
  expect(await screen.findByText('could not load')).toBeInTheDocument();
  left.unmount();
  read = () => new Promise(() => {});
  render(<Page />);
  expect(screen.getByText('loading')).toBeInTheDocument();
});
