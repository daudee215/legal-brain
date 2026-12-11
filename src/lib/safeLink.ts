/** A link inside the app ("/app/..."), or undefined. Rejects other sites, including //other-site and /\\other-site. */
export function internalHref(href: string | undefined): string | undefined {
  if (!href || !href.startsWith('/') || href.startsWith('//') || href.startsWith('/\\')) return undefined;
  try {
    return new URL(href, 'https://x.invalid').origin === 'https://x.invalid' ? href : undefined;
  } catch {
    return undefined;
  }
}
