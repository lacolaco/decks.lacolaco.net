# Footer

Every page ends with one `<footer>` that names the author and leads to the author's site and the feed. The list page also says what the site is in one line under the header.

## Sub-features

- `footer-landmark` the list, every deck page and the not-found page each contain exactly one `<footer>`, as the last child of `.page-shell`, so it sits at the bottom of the viewport on short pages.
- `footer-items` the footer holds exactly three items: the link `lacolaco` to `https://lacolaco.net` (same tab), the link `Feed` to `/feed.xml` (a plain `href`, not a router link) and the copyright `© lacolaco`. No blog, GitHub or X links.
- `footer-description` the list page shows `p.site-description` (the `LIST_DESCRIPTION` text, `lacolacoの発表資料置き場`) under the header and above the search box. It is a paragraph, not a heading.

## How to get to it (user POV)

- Scroll to the bottom of `/`, a deck page and an unknown URL; choose `lacolaco` or `Feed`.

## Driving it with control.mjs

- **HTTP.** Run `C http --feature footer`. It requires one footer per page with the author link, the feed link and the copyright, `/feed.xml` answering 200 with an XML content type (the site serves `application/xml`) and an Atom body, and the description in the list body.
- **Browser.** Screenshot the top and bottom of the list, the bottom of a deck page and the not-found page at 1280px and 375px in both schemes; run axe-core on each (0 violations). On the 404 page the footer touches the bottom of the viewport.

## Gotchas

- The copyright has no year on purpose: a build-time year goes stale in a static site.
- The footer uses `--text-muted` on `--bg`; links are underlined so they do not rely on colour.
- The description line pushes the first card down by one text line; the first four cards keep `priority`.
