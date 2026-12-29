import type { LangCtx } from '../../lib/i18n';

/**
 * Why something was not saved, in the screen language. The code in src/lib throws English sentences; those a lawyer can
 * meet have their Urdu under `err.<sentence>` in src/lib/i18n-safety.ts. Anything else is shown as it came.
 */
export function errorText(e: unknown, t: LangCtx['t']): string {
  const { key, message = String(e) } = (typeof e === 'object' && e ? e : {}) as { key?: string; message?: string };
  if (key) return t(key, undefined, message);
  const used = /^That file number is already used by (.+)$/.exec(message);
  if (used) return t('err.fileNoUsed', { title: used[1] });
  return t(`err.${message}`, undefined, message);
}
