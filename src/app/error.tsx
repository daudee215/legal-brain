'use client';

import { useEffect } from 'react';
import { reportError } from '../lib/errorReport';

/** Shown when a page crashes. The error is reported to the operator; the person can try again. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    void reportError(error);
  }, [error]);
  return (
    <main className="grid min-h-dvh place-items-center bg-cream px-4 text-ink">
      <div className="max-w-md rounded-2xl border border-line bg-paper p-6 text-center shadow-sm">
        <h1 className="font-display text-2xl font-semibold">Something went wrong</h1>
        <p className="mt-2 text-sm text-ink-soft">
          We have been told about it. Your saved work is safe. Try again, or reload the page.
        </p>
        <p className="urdu mt-2 text-sm text-ink-soft" dir="rtl">
          کچھ خراب ہو گیا۔ ہمیں اطلاع مل گئی ہے اور آپ کا محفوظ کام محفوظ ہے۔ دوبارہ کوشش کریں یا صفحہ ری لوڈ کریں۔
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <button type="button" onClick={reset} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-cream">
            Try again
          </button>
          <button type="button" onClick={() => window.location.reload()} className="rounded-lg border border-line px-4 py-2 text-sm font-medium">
            Reload
          </button>
        </div>
      </div>
    </main>
  );
}
