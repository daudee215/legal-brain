'use client';

import { Languages } from 'lucide-react';
import Link from 'next/link';
import { formatPk } from '../../lib/dates';
import { LanguageProvider, useLang } from '../../lib/i18n';
import { LEGAL, LEGAL_UPDATED, SUPPORT_EMAIL, type LegalKind } from '../../lib/legal';
import { Logo } from '../shell/Logo';

const OTHER: Record<LegalKind, { href: string; en: string; ur: string }> = {
  terms: { href: '/privacy/', en: 'Privacy Policy', ur: 'پرائیویسی پالیسی' },
  privacy: { href: '/terms/', en: 'Terms of Service', ur: 'شرائطِ استعمال' },
};

function View({ kind }: { kind: LegalKind }) {
  const { lang, setLang, dir } = useLang();
  const ur = lang === 'ur';
  const doc = LEGAL[kind][ur ? 'ur' : 'en'];
  const other = OTHER[kind];

  return (
    <div dir={dir} className="min-h-dvh bg-cream text-ink">
      <header className="border-b border-line bg-paper/60">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-4">
          <Link href="/" aria-label="Wakeel Pro home">
            <Logo />
          </Link>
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
      </header>

      <main className={`mx-auto max-w-3xl px-4 py-10 sm:py-14 ${ur ? 'urdu' : ''}`}>
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">{doc.title}</h1>
        <p className="mt-2 text-sm text-ink-soft">
          {ur ? 'آخری تبدیلی' : 'Last updated'}: {formatPk(LEGAL_UPDATED)}
        </p>
        <p className="mt-6 leading-relaxed">{doc.intro}</p>

        <nav aria-label={ur ? 'فہرست' : 'Contents'} className="mt-8 rounded-2xl border border-line bg-paper p-5">
          <ol className="list-decimal space-y-1 ps-5 text-sm">
            {doc.sections.map((s, i) => (
              <li key={s.h}>
                <a href={`#s${i + 1}`} className="hover:text-bronze hover:underline">
                  {s.h}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {doc.sections.map((s, i) => (
          <section key={s.h} id={`s${i + 1}`} className="mt-10 scroll-mt-6">
            <h2 className="font-display text-xl font-semibold">
              {i + 1}. {s.h}
            </h2>
            <div className="mt-3 space-y-3 leading-relaxed">
              {s.p.map((t) => (
                <p key={t}>{t}</p>
              ))}
            </div>
          </section>
        ))}

        {ur && <p className="mt-10 text-sm text-ink-soft">اگر انگریزی اور اردو متن میں فرق ہو تو انگریزی متن معتبر ہوگا۔</p>}

        <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6 text-sm text-ink-soft">
          <Link href={other.href} className="font-medium text-bronze hover:underline">
            {ur ? other.ur : other.en}
          </Link>
          <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-bronze" dir="ltr">
            {SUPPORT_EMAIL}
          </a>
        </footer>
      </main>
    </div>
  );
}

/** Terms of Service / Privacy Policy, readable in English or Urdu. Text lives in src/lib/legal.ts. */
export function LegalView({ kind }: { kind: LegalKind }) {
  return (
    <LanguageProvider>
      <View kind={kind} />
    </LanguageProvider>
  );
}
