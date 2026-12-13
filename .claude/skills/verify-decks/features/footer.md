# Footer

Every page ends with one `<footer>` holding the copyright, and the header of every page has an icon link to the feed and says what the site is in one line.

## Sub-features

- `footer-landmark` the list, every deck page and the not-found page each contain exactly one `<footer>`, as the last child of `.page-shell`, so it sits at the bottom of the viewport on short pages.
- `footer-items` the footer holds only the copyright `© lacolaco` and no links.
- `footer-feed` the header has one icon link to `/feed.xml` (`aria-label="Feed"`, a plain `href`, not a router link) at the right, left of the theme toggle.
- `footer-description` the header of the list, every deck page and the not-found page shows `span.site-tagline` (the `SITE_DESCRIPTION` text, `lacolacoの発表資料置き場`) right of the site title, 16px apart on their baselines, in the muted 13px text. At 640px and narrower it is hidden. The list body no longer repeats it, and the deck grid is the first thing in it.

## How to get to it (user POV)

- Choose the feed icon in the header of `/`, a deck page and an unknown URL; scroll to the bottom for the footer.

## Driving it with control.mjs

- **HTTP.** Run `C http --feature footer`. It requires one footer per page with the copyright and no links, one header link to `/feed.xml` labelled `Feed`, `/feed.xml` answering 200 with an XML content type (the site serves `application/xml`) and an Atom body, and the description in the header of each page, not in the list body.
- **Browser.** Screenshot the header and the top and bottom of the list, the bottom of a deck page and the not-found page at 1280px and 375px in both schemes; run `node .claude/skills/verify-decks/browser-axe.mjs` (axe-core on the list, both deck kinds and the not-found page; 0 violations). On the 404 page the footer touches the bottom of the viewport.

## Gotchas

- The copyright has no year on purpose: a year fixed at build time goes stale.
- The feed link and the theme toggle share one box style (36px, no border); `.header-actions` carries the negative margin that keeps the header height.
- Header icons are Lucide SVGs (ISC) copied into `src/app/shared/site-header/site-header.ts`; take a new icon from the same set.
- The description line pushes the first card down by one text line; the first four cards keep `priority`.
