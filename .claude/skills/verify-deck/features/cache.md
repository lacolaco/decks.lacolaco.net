# Cache headers

Fingerprinted files are cached by the browser without revalidation; pages revalidate. Rules for static files live in `public/_headers`; the Worker's responses get the headers of their class in `worker/cache-policy.ts`.

## Sub-features

- `cache-immutable` every JS and CSS file reachable from the list page (`main-<hash>.js`, `chunk-<hash>.js`, `styles-<hash>.css`) responds with `Cache-Control: public, max-age=31536000, immutable`.
- `cache-daily` a thumbnail (`/thumbnails/<id>.png`) and a PDF (`/pdf/<stem>.pdf`) respond with `Cache-Control: public, max-age=86400`.
- `cache-edge` a repeated request for the same thumbnail or PDF is answered from the Worker's edge cache (`caches.default`): its `Server-Timing` names `cache` and not `r2`. The first request of a file in a data centre reads R2 and stores it (`worker/files.ts`).
- `cache-revalidate` HTML keeps `Cache-Control: public, max-age=0, must-revalidate`.
- `cache-decks` every response built from the decks (the list, a deck page, the 404 page, the 308 to a deck's canonical path, `/sitemap.xml`, `/feed.xml`) carries `Cache-Control: public, max-age=0, must-revalidate`, plus `Cloudflare-CDN-Cache-Control: max-age=86400` and `Cache-Tag: decks` for Workers Cache (`cache: { enabled: true }` in `cloudflare.config.ts`). The edge strips both of those headers, so they show only locally; remotely their absence is the check. A registration purges the tag (`features/admin.md`).
- `cache-unstored` `/admin`, `/admin/api/*` and `/api/events` (every method) answer with `no-store` in `Cache-Control`.

## How to get to it (user POV)

- Load `/` and read the response headers of the page and of the files it references.

## Driving it with control.mjs

- **All HTTP sub-features.** Run `C http --feature cache`. It reads the JS and CSS URLs from the served list page (never hard-coded hashes), follows the chunk references inside each JS file and checks the header of each, of the list page, of the first thumbnail and of the first PDF deck.
- **Proof.** The evidence file holds each path, status and observed `cache-control`, and the `Server-Timing`, `cf-cache-status` and `age` of each repeated file request.

## Gotchas

- The list page references its assets by relative URL (`main-<hash>.js`); the journey resolves them against the base.
- `/pdfjs/pdf.worker.min.mjs` carries no hash and keeps the default revalidating header.
- Workers Cache answers a hit before the Worker runs and replays the stored headers, `Server-Timing` included: on a hit (`cf-cache-status: HIT`, an `age`) the timing describes the request that filled the cache. The repeated-file check accepts such a hit as well as a `Server-Timing` naming `cache`.
- Workers Cache keys on the path, the query and the Worker version, so each deploy starts cold. The local `vite preview` has no Workers Cache: nothing is stored and a purge reports success.
- The `/index.html` 307, a 405 and every site event answer `no-store`.
- The edge cache is per data centre and lives across deploys. Locally, Miniflare emulates it in `.cloudflare/state`, so the files stay cached across `stop` and `launch`; a fresh key needs a new query string (`?x=1`). A hit adds `cf-cache-status: HIT` and `age`.
- `cf dev` ignores `_headers` and answers `cache-control: no-cache` for static files such as JS; `C launch` starts `vite preview`, which applies them.
