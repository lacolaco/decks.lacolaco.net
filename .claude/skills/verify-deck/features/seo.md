# Search engine discovery (canonical, meta description, sitemap, robots.txt)

Every page exposes its canonical URL, `/sitemap.xml` lists the root and every deck URL, and `/robots.txt` allows crawling and points to the sitemap.

## Sub-features

- `seo-canonical` the list page (`/`) and each deck page (`/<slug>-<id>`) have exactly one `<link rel="canonical">` pointing to `https://deck.lacolaco.net/...`, and client-side navigation updates it in place without duplicates.
- `seo-title` the list page `<title>` is `laco²decks`, and each deck page `<title>` equals that deck's card title on the list page, with no site name or separator.
- `seo-description` the list page has exactly one `<meta name="description">` with `lacolacoの発表資料置き場`; a deck page has one only when its deck has a `description` (whitespace collapsed to single spaces), otherwise none. Client-side navigation updates the one tag in place.
- `seo-sitemap` `/sitemap.xml` responds 200 with a sitemaps.org `<urlset>` containing the root URL and every deck's canonical URL.
- `seo-robots` `/robots.txt` responds 200 with `User-agent: *`, `Content-Signal: search=yes, ai-input=yes, ai-train=no`, `Allow: /`, a `Disallow: /` group for AI training crawlers, and `Sitemap: https://deck.lacolaco.net/sitemap.xml`.

## How to get to it (user POV)

- Fetch `/`, `/<slug>-<id>`, `/sitemap.xml`, and `/robots.txt`.

## Driving it with control.mjs

- **All HTTP sub-features.** Run `C http --feature seo`. It checks the `<title>` of `/` and of every deck page against its card, the canonical link on `/` and the first deck page, checks the meta description of `/` and that every deck page has at most one non-empty meta description, checks `/sitemap.xml` for 200 and every deck URL, and checks `/robots.txt` for the content signal, the training-crawler group and the `Sitemap:` line.
- **Proof.** The evidence file holds each status, title and expected title, canonical link list, missing sitemap URLs, and `robots.txt` lines.

## Gotchas

- Production data may have no deck with a `description`. Then the journey proves only the list page string and that no deck page has an empty or duplicate tag; it cannot prove that a deck's description reaches its `<meta>` or that its text is escaped. Unit tests (`src/app/app.routes.spec.ts`) cover that with fixture decks. To prove it end to end, add a `description` to one deck in `src/data/decks.ts` (for example with `"`, `<` and `&` in it), rebuild, relaunch, and read the page's `<meta name="description">`: the value is HTML-escaped in the source and equals the description with whitespace collapsed. Do not commit that data.
- The fallback for a deck without `description` is not decided: no tag is emitted.
