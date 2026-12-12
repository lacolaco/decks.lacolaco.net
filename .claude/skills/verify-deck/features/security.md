# Security headers

Every response carries the same five security headers: `Content-Security-Policy`, `Strict-Transport-Security` (`max-age=31536000`, nothing else), `X-Content-Type-Options: nosniff`, `Referrer-Policy` and `Permissions-Policy`. Static files get them from the `/*` rule in `public/_headers`; the Worker's redirects, 404s and 405s set them itself. Both read from one list, `worker/headers/security-headers.ts`, and `scripts/security-headers.spec.ts` checks that `_headers` agrees.

## Sub-features

- `security-headers` the list page, a deck page, a JS file, a PDF, a thumbnail, `robots.txt`, a Worker redirect, a Worker 404 (the server-rendered not-found page) and a Worker 405 (a `POST`) each carry the five headers, with the same CSP as the list page.
- `security-csp-hashes` every inline script of every server-rendered page has its SHA-256 in the CSP.
- `security-embeds` the CSP blocks nothing the site needs: the Google Slides embed renders and the PDF viewer loads, with no CSP violation in the console.

## How to get to it (user POV)

- Open any page and read the response headers; open a Google Slides deck and a PDF deck.

## Driving it with control.mjs and Chrome DevTools MCP

- **Headers and hashes.** Run `C http --feature security`. The evidence file holds the observed header values per path.
- **Embeds.** Run the `embed` and `pdf` browser recipes ([google-slides-deck.md](google-slides-deck.md), [pdf-deck.md](pdf-deck.md)) and list the console messages: none mentions `Content Security Policy`.

## Gotchas

- An Angular upgrade can change the inline scripts of the server-rendered pages. The hash check then fails; copy the reported hashes into `INLINE_SCRIPT_HASHES` in `worker/headers/security-headers.ts` and into `public/_headers`.
- Cloudflare adds the Web Analytics beacon (`static.cloudflareinsights.com`) to HTML at the edge, for browsers only: a local build and `C http` never see it. After a deploy that changes the CSP, open the live site in a browser and collect `securitypolicyviolation` events; a CSP without those two origins blocked the beacon on 2026-12-06.
- `style-src 'unsafe-inline'` stays because the server-rendered HTML has style attributes and inline `<style>` blocks.
