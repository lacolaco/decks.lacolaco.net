# Share

A visitor of a deck page sees an icon-only Share button on the title row in every browser. Pressing it opens a menu right under the button in every browser. Where the Web Share API exists, the first item opens the OS share sheet with the deck's title and canonical URL; the other items, the only ones where it does not (desktop Firefox), open the post screen of X, Bluesky, Misskey or Mastodon in a new tab.

`ShareButton` (`src/app/feature/deck-detail/share-button/share-button.ts`, `decks-share-button`) has two signals. `canShare` is null on the server and until the first browser render (no button), then whether `typeof navigator.share === 'function'`. `menu` holds the open menu's links, or null while it is closed. The host is out of the flow (`position: absolute` in `.deck-header`), so showing the button or the menu moves nothing. The right edge of the icon's drawn stroke (not of its SVG box, which keeps a 2.5px blank margin) is the viewer's right edge, and at 640px or less (full-bleed viewer) the page content's right edge. The menu's right edge is on the same edge: `.share-edge` in `deck-detail.ts` sets `--share-overhang`, how far the host reaches past it.

## Sub-features

- `share-server` the server-rendered page has no button.
- `share-button` `button[aria-label="Share"]` (Lucide `share` icon) is on the title row with and without `navigator.share`, in the same place; Tab reaches it, it shows a focus ring, and keys pressed on it do not turn PDF slides.
- `share-action` with `navigator.share`, the menu's first item is `<button role="menuitem">` "Share via…" with the Lucide `share` icon; choosing it closes the menu and calls `navigator.share({ title, text: title, url })` with the deck title and `origin + pathname`, synchronously in the click handler so the user activation holds. `text` repeats the title because many share targets ignore `title`; a share never carries the URL alone. Closing the sheet (`AbortError`) is ignored. Pressing the button alone never calls `navigator.share`.
- `share-menu` the button always has `aria-haspopup="menu"` and `aria-expanded`; a click opens a `role="menu"` named Share and focuses its first item. After the Web Share item (if any), the items are `<a role="menuitem" target="_blank" rel="noopener">` with a Simple Icons glyph in the text colour and the service name: X `https://twitter.com/intent/tweet?text=<title>&url=<url>`, Bluesky `https://bsky.app/intent/compose?text=<title url>`, Misskey `https://misskey-hub.net/share/?text=<title>&url=<url>&visibility=public&localOnly=0`, Mastodon `https://donshare.net/share.html?text=<title>&url=<url>`, every value passed through `encodeURIComponent`. Arrow keys, Home and End move between all the items and wrap; keys in the menu do not turn PDF slides. Escape (focus back to the button), Tab (focus moves past the button), a click outside, focus moving outside, `window` blur (a click in the slide iframe) and choosing an item close it. It fades in, and does not under reduced motion.
- `share-layout` the title, the date, the viewer and the footer are where they are on the server-rendered page, with the button and with the menu open; the title stops 36px short of the page's right edge so it never runs under the button; the open menu stays inside the window at 375px with no sideways overflow.

## How to get to it (user POV)

- Open a deck page and press the icon at the right end of the title row; the menu opens. Choose "Share via…" for the OS share sheet (not in desktop Firefox), or a service.

## Driving it with control.mjs and Chrome

- **Browser.** `node .claude/skills/verify-decks/browser-share.mjs [--shots <dir>]` (needs a local instance and Google Chrome). At 1280x800 and 375x740 on a Google Slides deck and a PDF deck it loads the page with JavaScript off for the reference layout, then drives the menu twice: with `navigator.share` removed (4 items) and stubbed (5 items, choosing the first records the payload). Both runs check the button, the glyph and menu edges, the layout and every way to close the menu; one more run checks the menu under reduced motion. Requests to the four services are answered locally, so choosing an item proves the URL of the new tab without reaching the service. `--shots` saves the open 4- and 5-item menus of the Google Slides deck at both widths in light and dark (`share-menu-<items>-items-<width>-<scheme>.png`). Evidence: `.verify/evidence/<stamp>-browser-share.json`.
- **Accessibility.** `node .claude/skills/verify-decks/browser-axe.mjs` runs axe-core with the 4- and 5-item menus open on both deck kinds at 1280 light and 375 dark (0 violations).

## Gotchas

- Desktop Chrome has `navigator.share`; the journey removes it from `Navigator.prototype` for the 4-item run.
- The stub resolves at once, so the real OS share sheet is not covered; neither is a real Firefox.
- The menu repeats the header theme menu's guards: it closes on `document:focusin` and `window:blur` (a click in the cross-origin slide iframe reaches the page as neither click nor focus), sets itself `inert` before refocusing the button on Tab (otherwise Tab lands on an item about to vanish and falls to `body`), and stops `keydown` propagation (the PDF viewer turns pages on `window:keydown`).
