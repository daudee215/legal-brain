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

/**
 * On a weak signal a page can arrive without one of its scripts, and would stay a page of grey boxes for ever: say so, and
 * offer to load it again. Only while the page first loads; after that the app shows its own message.
 */
export const LOAD_GUARD = `(function () {
  function failed(e) {
    var s = e.target;
    if (!s || s.tagName !== 'SCRIPT' || String(s.src).indexOf('/_next/static/') < 0) return;
    if (document.body) show();
    else document.addEventListener('DOMContentLoaded', show);
  }
  function show() {
    if (document.getElementById('load-failed')) return;
    var bar = document.createElement('div');
    bar.id = 'load-failed';
    bar.setAttribute('role', 'alert');
    bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:200;padding:16px;text-align:center;background:#3a2a1d;color:#f4eee4;font:15px/1.6 system-ui,sans-serif';
    bar.innerHTML = '<div>This page did not load fully. Check the internet and try again.</div><div dir="rtl" lang="ur">یہ صفحہ پورا نہیں کھلا۔ انٹرنیٹ دیکھ کر دوبارہ کوشش کریں۔</div>';
    var again = document.createElement('button');
    again.type = 'button';
    again.textContent = 'Try again · دوبارہ کوشش کریں';
    again.style.cssText = 'margin-top:10px;min-height:44px;padding:8px 20px;border:0;border-radius:8px;background:#f4eee4;color:#3a2a1d;font:inherit';
    again.onclick = function () { location.reload(); };
    bar.appendChild(again);
    document.body.appendChild(bar);
  }
  window.addEventListener('error', failed, true);
  window.addEventListener('load', function () { window.removeEventListener('error', failed, true); });
})();`;

/** Runs first on every page: if another site has put this page in a frame, show nothing and break out. */
export const FRAME_BUSTER = `if (window.top !== window.self) { document.documentElement.style.display = 'none'; try { window.top.location.replace(window.self.location.href); } catch (e) {} }`;
