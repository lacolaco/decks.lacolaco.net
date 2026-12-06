# Feed

`/feed.xml` is an Atom 1.0 feed of every deck, newest first, generated at build time by `scripts/feed.mts` (written by `scripts/prepare-build.mts` next to `sitemap.xml`). Every page's `<head>` carries `<link rel="alternate" type="application/atom+xml" href="/feed.xml">` from `src/index.html`.

## Sub-features

- `feed-discovery` the list page and a deck page link to `/feed.xml` with the Atom alternate link.
- `feed-document` `/feed.xml` answers 200 with an XML content type and is an Atom feed with `id`, `title` (`laco²decks`), `updated` and `author`; it links to itself (`rel="self"`) and its `updated` equals the newest entry's.
- `feed-entries` the entries equal the list page's deck cards in number and order, each entry's link is the card's canonical URL, and each link answers 200 on the target.

## How to get to it (user POV)

- Add `https://deck.lacolaco.net/feed.xml` (or the page URL) to a feed reader.

## Driving it with control.mjs

- Run `C http --feature feed`. The evidence file holds the entry links and the cards they were compared with.

## Gotchas

- Entry links carry the canonical origin `https://deck.lacolaco.net`; the journey maps it to `--base`.
- The checks are regex-level, as in the other journeys: a feed with a different layout of the same elements can fail them without being invalid.
