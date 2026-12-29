/** "Forgot PIN? Sign out" on a lock that engaged while something was being typed. */
import { webcrypto } from 'node:crypto';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';

const signOut = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../../src/components/shell/CloudProvider', () => ({ useCloud: () => ({ enabled: true, view: 'on', signOut }) }));

import { AppLock } from '../../src/components/shell/AppLock';
import { lockNow, setCryptoProvider, setPin } from '../../src/lib/appLock';

function Note() {
  const [text, setText] = useState('');
  return <textarea aria-label="Note" value={text} onChange={(e) => setText(e.target.value)} />;
}

it('does not show what the last person was typing to whoever comes next', async () => {
  setCryptoProvider(webcrypto as unknown as Crypto);
  await setPin('2468');
  render(
    <AppLock>
      <Note />
    </AppLock>,
  );
  for (const d of '2468') fireEvent.click(screen.getByRole('button', { name: d }));
  fireEvent.change(await screen.findByLabelText('Note'), { target: { value: 'private strategy' } });
  act(() => lockNow());
  fireEvent.click(screen.getByRole('button', { name: /forgot pin/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(signOut).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Note')).toHaveValue('');
});
