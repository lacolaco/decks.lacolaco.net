# Search engine discovery (canonical, sitemap, robots.txt)

Every page exposes its canonical URL, `/sitemap.xml` lists the root and every deck URL, and `/robots.txt` allows crawling and points to the sitemap.

## Sub-features

- `seo-canonical` the list page (`/`) and each deck page (`/<slug>-<id>`) have exactly one `<link rel="canonical">` pointing to `https://deck.lacolaco.net/...`, and client-side navigation updates it in place without duplicates.
- `seo-title` the list page `<title>` is `laco²decks`, and each deck page `<title>` equals that deck's card title on the list page, with no site name or separator.
- `seo-sitemap` `/sitemap.xml` responds 200 with a sitemaps.org `<urlset>` containing the root URL and every deck's canonical URL.
- `seo-robots` `/robots.txt` responds 200 with `User-agent: *`, `Content-Signal: search=yes, ai-input=yes, ai-train=no`, `Allow: /`, a `Disallow: /` group for AI training crawlers, and `Sitemap: https://deck.lacolaco.net/sitemap.xml`.

## How to get to it (user POV)

- Fetch `/`, `/<slug>-<id>`, `/sitemap.xml`, and `/robots.txt`.

## Driving it with control.mjs

- **All HTTP sub-features.** Run `C http --feature seo`. It checks the `<title>` of `/` and of every deck page against its card, the canonical link on `/` and the first deck page, checks `/sitemap.xml` for 200 and every deck URL, and checks `/robots.txt` for the content signal, the training-crawler group and the `Sitemap:` line.
- **Proof.** The evidence file holds each status, title and expected title, canonical link list, missing sitemap URLs, and `robots.txt` lines.
