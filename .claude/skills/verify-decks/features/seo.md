# Search engine discovery (canonical, meta description, sitemap, robots.txt)

Every page exposes its canonical URL, `/sitemap.xml` lists the root and every deck URL, and `/robots.txt` allows crawling and points to the sitemap.

## Sub-features

- `seo-canonical` the list page (`/`) and each deck page (`/<slug>-<id>`) have exactly one `<link rel="canonical">` pointing to `https://decks.lacolaco.net/...`, and client-side navigation updates it in place without duplicates.
- `seo-title` the list page `<title>` is `lacolaco://decks`, and each deck page `<title>` equals that deck's card title on the list page, with no site name or separator.
- `seo-description` the list page has exactly one `<meta name="description">` with `lacolacoの発表資料置き場`; every deck page has exactly one, from `deckDescription` (`src/data/deck/deck.ts`): the deck's own `description` with whitespace collapsed, or `<title> — lacolacoの発表資料 (<YYYY-MM-DD>)` for a deck without one. Client-side navigation updates the one tag in place.
- `seo-jsonld` every deck page has exactly one `<script type="application/ld+json">` in `<head>`: a schema.org `PresentationDigitalDocument` with `name` (the card title), `datePublished` (the deck's ISO `publishedAt`), `author` (`Person` `lacolaco`, `https://lacolaco.net`), `url` (the canonical link), `image` (equal to `og:image`) and `description` only when the deck has its own. The list page and the not-found page have none. The block is data, so the CSP needs no hash for it.
- `seo-sitemap` `/sitemap.xml` responds 200 with a sitemaps.org `<urlset>` containing the root URL and every deck's canonical URL.
- `seo-robots` `/robots.txt` responds 200 with `User-agent: *`, `Content-Signal: search=yes, ai-input=yes, ai-train=no`, `Allow: /`, a `Disallow: /` group for AI training crawlers, and `Sitemap: https://decks.lacolaco.net/sitemap.xml`.

## How to get to it (user POV)

- Fetch `/`, `/<slug>-<id>`, `/sitemap.xml`, and `/robots.txt`.

## Driving it with control.mjs

- **All HTTP sub-features.** Run `C http --feature seo`. It checks the `<title>` of `/` and of every deck page against its card, the canonical link on `/` and the first deck page, checks the meta description of `/`, that every deck page has exactly one non-empty meta description and one JSON-LD block that parses and matches the card, the canonical link and `og:image`, and that `/` and an unknown URL have no JSON-LD block, checks `/sitemap.xml` for 200 and every deck URL, and checks `/robots.txt` for the content signal, the training-crawler group and the `Sitemap:` line.
- **Proof.** The evidence file holds each status, title and expected title, canonical link list, missing sitemap URLs, and `robots.txt` lines.

## Gotchas

- Production data may have no deck with a `description`. Then the journey cannot prove that a deck's own description reaches its `<meta>` or the JSON-LD `description`, or that its text is escaped. Unit tests (`src/app/routes/app.routes.spec.ts`, `src/data/deck/deck.spec.ts`) cover that with fixture decks, including a title with `</script>` and quotes. To prove it end to end, set a `description` on one row of the local D1 (no rebuild needed), reload, and read the page's `<meta name="description">` and JSON-LD block. Do not commit that data.
- The generated description wording is provisional; the owner decides it.
- JSON-LD is serialised with `JSON.stringify` and `<` escaped as `\u003c`, so a title cannot close the script element. The `security` and `notfound` journeys skip `application/ld+json` blocks when they hash inline scripts, as they skip `application/json`.
