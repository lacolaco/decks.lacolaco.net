# Cache headers

Fingerprinted files are cached by the browser without revalidation; pages revalidate. Rules live in `public/_headers`.

## Sub-features

- `cache-immutable` every JS and CSS file reachable from the list page (`main-<hash>.js`, `chunk-<hash>.js`, `styles-<hash>.css`) responds with `Cache-Control: public, max-age=31536000, immutable`.
- `cache-daily` a thumbnail (`/thumbnails/<id>.png`) and a PDF (`/pdf/<stem>.pdf`) respond with `Cache-Control: public, max-age=86400`.
- `cache-edge` a repeated request for the same thumbnail or PDF is answered from the Worker's edge cache (`caches.default`): its `Server-Timing` names `cache` and not `r2`. The first request of a file in a data centre reads R2 and stores it (`worker/files.ts`).
- `cache-revalidate` HTML keeps `Cache-Control: public, max-age=0, must-revalidate`.

## How to get to it (user POV)

- Load `/` and read the response headers of the page and of the files it references.

## Driving it with control.mjs

- **All HTTP sub-features.** Run `C http --feature cache`. It reads the JS and CSS URLs from the served list page (never hard-coded hashes), follows the chunk references inside each JS file and checks the header of each, of the list page, of the first thumbnail and of the first PDF deck.
- **Proof.** The evidence file holds each path, status and observed `cache-control`, and the `Server-Timing` of each repeated file request.

## Gotchas

- The list page references its assets by relative URL (`main-<hash>.js`); the journey resolves them against the base.
- `/pdfjs/pdf.worker.min.mjs` carries no hash and keeps the default revalidating header.
- The Worker's own responses (redirects, 404s) carry no `cache-control`.
- The edge cache is per data centre and lives across deploys. Locally, Miniflare emulates it in `.cloudflare/state`, so the files stay cached across `stop` and `launch`; a fresh key needs a new query string (`?x=1`). A hit adds `cf-cache-status: HIT` and `age`.
- `cf dev` ignores `_headers` and answers `cache-control: no-cache` for static files such as JS; `C launch` starts `vite preview`, which applies them.
