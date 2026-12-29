import { webcrypto } from 'node:crypto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { act, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppLock } from '../../src/components/shell/AppLock';
import { clearLock, isLockEnabled, lockNow, LOCKED_EVENT, setCryptoProvider, setPin } from '../../src/lib/appLock';
import { LanguageProvider } from '../../src/lib/i18n';

function mount() {
  return render(
    <LanguageProvider>
      <AppLock>
        <p>client files</p>
      </AppLock>
    </LanguageProvider>,
  );
}

const tap = (digits: string) => {
  for (const d of digits) fireEvent.click(screen.getByRole('button', { name: d }));
};

beforeEach(() => {
  setCryptoProvider(webcrypto as unknown as Crypto);
  window.localStorage.clear();
});

describe('AppLock', () => {
  it('does nothing when no PIN was set', () => {
    mount();
    expect(screen.getByText('client files')).toBeInTheDocument();
    expect(screen.queryByText('Enter your PIN')).toBeNull();
  });

  it('shows the unlock screen without rendering the children, rejects a wrong PIN, accepts the right one', async () => {
    await setPin('2468');
    mount();
    expect(screen.getByRole('dialog', { name: 'App locked' })).toBeInTheDocument();
    expect(screen.getByText('Enter your PIN')).toBeInTheDocument();
    expect(screen.queryByText('client files')).toBeNull();

    tap('1111');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Wrong PIN'));
    expect(screen.queryByText('client files')).toBeNull();

    tap('2468');
    await waitFor(() => expect(screen.getByText('client files')).toBeInTheDocument());
    expect(screen.queryByText('Enter your PIN')).toBeNull();
  });

  it('accepts digits typed on the keyboard', async () => {
    await setPin('1357');
    mount();
    for (const k of '1357') fireEvent.keyDown(window, { key: k });
    await waitFor(() => expect(screen.getByText('client files')).toBeInTheDocument());
  });

  it('"Forgot PIN" removes the lock after a confirm in demo mode', async () => {
    await setPin('1357');
    mount();
    fireEvent.click(screen.getByRole('button', { name: /forgot pin/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove lock' }));
    await waitFor(() => expect(screen.getByText('client files')).toBeInTheDocument());
    expect(isLockEnabled()).toBe(false);
    clearLock();
  });

  describe('when it engages while the app is in use', () => {
    const escape = vi.fn();
    function Form() {
      const [note, setNote] = useState('');
      useEffect(() => {
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && escape();
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, []);
      return (
        <>
          <textarea aria-label="Order" value={note} onChange={(e) => setNote(e.target.value)} />
          {createPortal(<div data-testid="dialog">a dialog outside the app</div>, document.body)}
        </>
      );
    }
    const open = async () => {
      await setPin('2468');
      render(
        <LanguageProvider>
          <AppLock>
            <Form />
          </AppLock>
        </LanguageProvider>,
      );
      tap('2468');
      const box = await screen.findByRole('textbox', { name: 'Order' });
      box.focus();
      fireEvent.change(box, { target: { value: 'Adjourned to 5 January' } });
      return box as HTMLTextAreaElement;
    };

    it('keeps what was being typed, hides it until the PIN, and puts the cursor back', async () => {
      const box = await open();
      const heard = vi.fn();
      window.addEventListener(LOCKED_EVENT, heard, { once: true });
      act(() => lockNow());
      expect(screen.getByRole('dialog', { name: 'App locked' })).toBeInTheDocument();
      expect(heard).toHaveBeenCalledTimes(1); // the microphone stops
      expect(box).not.toBeVisible();
      expect(box.closest('[inert]')).not.toBeNull();
      expect(screen.getByTestId('dialog')).not.toBeVisible();
      expect(screen.getByRole('dialog', { name: 'App locked' })).toBeVisible();

      tap('2468');
      await waitFor(() => expect(screen.queryByText('Enter your PIN')).toBeNull());
      expect(box).toBeVisible();
      expect(box.isConnected).toBe(true);
      expect(box.value).toBe('Adjourned to 5 January');
      expect(document.querySelector('[inert]')).toBeNull();
      expect(document.activeElement).toBe(box);
    });

    it('keys pressed on the unlock screen do not reach the form behind it', async () => {
      await open();
      act(() => lockNow());
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(escape).not.toHaveBeenCalled();
      tap('2468');
      await waitFor(() => expect(screen.queryByText('Enter your PIN')).toBeNull());
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(escape).toHaveBeenCalledTimes(1);
    });
  });
});
