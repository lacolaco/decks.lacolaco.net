// Source of truth for the security headers. `public/_headers` repeats them for static assets
// (scripts/security-headers.spec.ts keeps both in sync) because it does not apply to Worker responses.

// SHA-256 of every inline script the prerendered pages carry: the Angular event-dispatch contract,
// the `jsaction` bootstrap (five variants, one per set of template events; `/admin` adds `change`, `blur` and `submit`, and `/admin/decks/:urlId` uses `submit` and `blur`), the stylesheet media swap and the theme script of `src/index.html`. Angular upgrades can change them;
// the `security` journey of the verify-decks skill fails when a page has an unlisted inline script.
const INLINE_SCRIPT_HASHES = [
  'q9BUCwDbGFln96DRpvy0yIpJGa488/VRUbSWkIQInZg=',
  'LMY6wYoFV9I4wWzxaq1N/dTpl4iurQktw706UCHK3vM=',
  'VM2mZqyEQZoLzoTrp5EigFvzQ0+f1wSeBuoOn95WHCg=',
  'e7po0Vpf9YP82wGpY40uDeHRTyVauhy5vomFS5aIW+o=',
  'IFcosJCtpguVPaSJqNa6niqhHzlq0RlD615ZyetX0ck=',
  'n8CEZ8twB3FhNsxXMph8ac4YDqQQdvAgYH2LOJxlVW0=',
  'AKZETEuyTOXa/scZXPmDbNofayDfclfj6KvZe339rFs=',
  'OlVDCqAf9HG+2cm2epJBGCZGCvMJ1qkYI8tPNmutZKU=',
];

const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  // Cloudflare injects the Web Analytics beacon into HTML at the edge; it loads from
  // static.cloudflareinsights.com and reports to the same-origin /cdn-cgi/rum.
  // cloudflareinsights.com in connect-src is the fallback Cloudflare's CSP reference lists.
  `script-src 'self' https://static.cloudflareinsights.com ${INLINE_SCRIPT_HASHES.map((hash) => `'sha256-${hash}'`).join(' ')}`,
  // Prerendered HTML has inline <style> blocks and style attributes, and Angular adds component styles at runtime.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self' https://cloudflareinsights.com",
  "manifest-src 'self'",
  "worker-src 'self'",
  'frame-src https://docs.google.com',
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
};
