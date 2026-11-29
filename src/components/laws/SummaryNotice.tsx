import type { Jurisdiction } from '../../types';
import { Notice } from '../ui';

const PAKISTAN_CODE = { href: 'https://pakistancode.gov.pk', label: 'the Pakistan Code' };
const PUNJAB_CODE = { href: 'https://punjabcode.punjab.gov.pk', label: 'the Punjab Code' };

const linkCls = 'font-medium text-bronze underline-offset-2 hover:underline';
const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;

/**
 * Our statute pages hold short plain-English summaries, not the official text.
 * Without a jurisdiction (the Laws list) it names both official sources.
 */
export function SummaryNotice({ jurisdiction }: { jurisdiction?: Jurisdiction }) {
  const official =
    jurisdiction === undefined ? null : jurisdiction === 'Federal' || jurisdiction === 'ICT' ? PAKISTAN_CODE : jurisdiction === 'Punjab' ? PUNJAB_CODE : undefined;
  return (
    <Notice>
      Section texts here are short summaries to help you find the right provision — read the official text before relying on it
      {official === null ? (
        <>
          : federal laws on{' '}
          <a href={PAKISTAN_CODE.href} {...ext} className={linkCls}>
            {PAKISTAN_CODE.label}
          </a>
          , Punjab laws on{' '}
          <a href={PUNJAB_CODE.href} {...ext} className={linkCls}>
            {PUNJAB_CODE.label}
          </a>
          , and other provincial laws on that province’s official code website.
        </>
      ) : official ? (
        <>
          {' '}
          on{' '}
          <a href={official.href} {...ext} className={linkCls}>
            {official.label}
          </a>
          .
        </>
      ) : (
        <> on the {jurisdiction} government’s official code website.</>
      )}
    </Notice>
  );
}
