# Social cards (Open Graph and Twitter card tags)

Pasting a deck URL into a social network or chat shows a card with the deck title and the image of its first slide. Pasting the list URL shows a card with the site name. Crawlers read the prerendered HTML, so the tags are checked in the served source.

## Sub-features

- `social-deck` a deck page has exactly one each of `og:type` (`article`), `og:title` (the card title), `og:url` (equals the canonical link), `og:site_name` (`lacolaco://decks`), `og:image`, `og:image:alt`, `og:description` (equal to the meta description, which is generated for a deck without a `description`), `article:published_time` and `twitter:card` (`summary_large_image`).
- `social-list` the list page has exactly one each of `og:type` (`website`), `og:title` (`lacolaco://decks`), `og:url` (`https://decks.lacolaco.net/`), `og:site_name`, `og:description` (equal to the meta description) and `twitter:card` (`summary`), and no `og:image*` tag: the list page image is not decided.
- `social-image` `og:image` is an absolute `https://decks.lacolaco.net/...` URL (the deck's thumbnail from `getDeckThumbnailPath`) that answers 200 with an `image/*` content type on the target.

## How to get to it (user POV)

- Paste a deck URL or `/` into a chat or a card validator; or fetch the page and read the `<meta>` tags.

## Driving it with control.mjs

- **HTTP.** Run `C http --feature social`. It checks `/` and every deck card's page. Origins in the tags are `https://decks.lacolaco.net`; the image path is fetched from `--base`.
- **Unit tests.** `src/app/core/social-tags/social-tags.spec.ts` (the pure tag set) and `src/app/app.routes.spec.ts` (one set after list, deck, deck, list, unknown deck).

## Gotchas

- Tags come from `socialTags` in `src/app/core/social-tags/social-tags.ts` and are applied by a route resolver, like the canonical link and description.
- Thumbnails are 800 px wide but not all 16:9 (800x450, 800x600, 800x583, 800x584), and the data holds no dimensions, so `og:image:width` and `og:image:height` are omitted.
- `robots.txt` blocks only AI-training crawlers (`meta-externalagent` is the AI-training crawler of Meta, not `facebookexternalhit`); the preview fetchers fall under `User-agent: *` with `Allow: /`.
