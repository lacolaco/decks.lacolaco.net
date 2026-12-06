# Cache headers

Fingerprinted files are cached by the browser without revalidation; pages revalidate. Rules live in `public/_headers`.

## Sub-features

- `cache-immutable` every JS and CSS file the list page references (`main-<hash>.js`, `chunk-<hash>.js`, `styles-<hash>.css`) responds with `Cache-Control: public, max-age=31536000, immutable`.
- `cache-daily` a thumbnail (`/thumbnails/<id>.png`) and a PDF (`/pdf/<stem>.pdf`) respond with `Cache-Control: public, max-age=86400`.
- `cache-revalidate` HTML keeps `Cache-Control: public, max-age=0, must-revalidate`.

## How to get to it (user POV)

- Load `/` and read the response headers of the page and of the files it references.

## Driving it with control.mjs

- **All HTTP sub-features.** Run `C http --feature cache`. It reads the JS and CSS URLs from the served list page (never hard-coded hashes) and checks the header of each, of the list page, of the first thumbnail and of the first PDF deck.
- **Proof.** The evidence file holds each path, status and observed `cache-control`.

## Gotchas

- The list page references its assets by relative URL (`main-<hash>.js`); the journey resolves them against the base.
- `/pdfjs/pdf.worker.min.mjs` carries no hash and keeps the default revalidating header.
- `_headers` does not apply to responses the Worker generates (redirects, 404s).
- `cf dev` ignores `_headers` and answers `cache-control: no-cache`; `C launch` starts `vite preview`, which applies them.
