'use client';

import { Languages, Printer } from 'lucide-react';
import Link from 'next/link';
import { LanguageProvider, useLang } from '../../lib/i18n';
import { SUPPORT_EMAIL } from '../../lib/legal';
import { START_GUIDE } from '../../lib/startGuide';
import { Logo } from '../shell/Logo';

function View() {
  const { lang, setLang, dir } = useLang();
  const ur = lang === 'ur';
  const g = START_GUIDE[ur ? 'ur' : 'en'];

  return (
    <div dir={dir} className="min-h-dvh bg-cream text-ink print:bg-white">
      <header className="border-b border-line bg-paper/60 print:border-0 print:bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-4">
          <Link href="/" aria-label="Wakeel Pro home">
            <Logo />
          </Link>
          <div className="flex gap-2 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden min-h-11 sm:inline-flex items-center gap-2 rounded-full border border-line bg-paper px-4 text-sm font-medium transition hover:border-bronze/40"
            >
              <Printer className="h-4 w-4" aria-hidden />
              {g.print}
            </button>
            <button
              type="button"
              onClick={() => setLang(ur ? 'en' : 'ur')}
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-paper px-4 text-sm font-medium transition hover:border-bronze/40"
              aria-label={ur ? 'Switch to English' : 'اردو میں پڑھیں'}
            >
              <Languages className="h-4 w-4" aria-hidden />
              {ur ? 'English' : <span className="urdu">اردو</span>}
            </button>
          </div>
        </div>
      </header>

      <main className={`print-area mx-auto max-w-3xl px-4 py-10 sm:py-14 print:py-4 ${ur ? 'urdu' : ''}`}>
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">{g.title}</h1>
        <p className="mt-4 leading-relaxed text-ink-soft">{g.intro}</p>

        <ol className="mt-8 space-y-4 print:space-y-2">
          {g.steps.map((s, i) => (
            <li key={s.h} className="flex gap-4 rounded-2xl border border-line bg-paper p-5 print:break-inside-avoid print:p-3">
              <span
                aria-hidden
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-bronze font-semibold text-white print:h-7 print:w-7 print:border print:border-ink print:bg-white print:text-ink"
              >
                {(i + 1).toLocaleString(ur ? 'ur-PK' : 'en-PK')}
              </span>
              <div>
                <h2 className="font-display text-lg font-semibold">{s.h}</h2>
                <p className="mt-1 leading-relaxed">{s.p}</p>
                {s.link && (
                  <Link href={s.link.href} className="mt-2 inline-block font-medium text-bronze hover:underline print:hidden">
                    {s.link.label} {ur ? '←' : '→'}
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ol>

        <section className="mt-10 print:mt-5 print:break-inside-avoid">
          <h2 className="font-display text-xl font-semibold">{g.tipsTitle}</h2>
          <ul className="mt-3 list-disc space-y-1 ps-5 leading-relaxed">
            {g.tips.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>

        <p className="mt-8 rounded-2xl border border-bronze/30 bg-paper p-5 leading-relaxed print:break-inside-avoid">{g.help}</p>

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6 text-sm text-ink-soft">
          <span dir="ltr">wakeelpropk.com</span>
          <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-bronze" dir="ltr">
            {SUPPORT_EMAIL}
          </a>
        </footer>
      </main>
    </div>
  );
}

/** The one-page start guide for new lawyers, in English or Urdu, printable. Text lives in src/lib/startGuide.ts. */
export function StartView() {
  return (
    <LanguageProvider>
      <View />
    </LanguageProvider>
  );
}
