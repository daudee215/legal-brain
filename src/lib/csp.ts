/**
 * The page's Content Security Policy, sent as a <meta> tag because GitHub Pages cannot send headers.
 *
 * It limits where the page may load code from and talk to: this site, and the chamber's Supabase project.
 * Next.js puts small inline scripts in every page, so inline scripts stay allowed; WebAssembly is allowed
 * for smart search and OCR, which run in the browser.
 * Framing by other sites cannot be refused from a meta tag, so the layout also leaves any frame it finds itself in.
 */
export function contentSecurityPolicy(supabaseUrl: string): string {
  let sb: string[] = [];
  try {
    const u = new URL(supabaseUrl);
    if (u.protocol === 'https:') sb = [u.origin, `wss://${u.host}`];
  } catch {
    /* no cloud configured: this site only */
  }
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",
    "worker-src 'self' blob:",
    ["connect-src 'self'", ...sb, 'data:', 'blob:'].join(' '),
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "media-src 'self' blob:",
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "manifest-src 'self'",
    'upgrade-insecure-requests',
  ].join('; ');
}

/** Runs first on every page: if another site has put this page in a frame, show nothing and break out. */
export const FRAME_BUSTER = `if (window.top !== window.self) { document.documentElement.style.display = 'none'; try { window.top.location.replace(window.self.location.href); } catch (e) {} }`;
