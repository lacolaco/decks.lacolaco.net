# Share

A visitor of a deck page in a browser with the Web Share API sees an icon-only Share button on the title row and, on pressing it, shares the deck's title and canonical URL through the OS share sheet. Browsers without the API never see the button.

## State

`ShareButton` (`src/app/pages/deck-detail/share-button.ts`, `deck-share-button`) has one signal, `supported`: false on the server and until the first browser render, then `typeof navigator.share === 'function'`. The host is out of the flow (`position: absolute` in `.deck-header`), so showing the button after hydration moves nothing. The right edge of the icon's drawn stroke (not of its SVG box, which keeps a 2.5px blank margin) is the viewer's right edge, and at 640px or less (full-bleed viewer) the page content's right edge.

## Sub-features

- `share-hidden` without `navigator.share` there is no button, and the server-rendered page has none.
- `share-button` with it, `button[aria-label="Share"]` (Lucide `share` icon) is on the title row; Tab reaches it, it shows a focus ring, and keys pressed on it do not turn PDF slides.
- `share-action` a click calls `navigator.share({ title, url })` with the deck title and `origin + pathname`; closing the sheet (`AbortError`) is ignored.
- `share-layout` the title, the date, the viewer and the footer are where they are without the button; the title stops 36px short of the page's right edge so it never runs under the button.

## How to get to it (user POV)

- Open a deck page on a phone or in a browser that supports sharing and press the icon at the right end of the title row.

## Driving it with control.mjs and Chrome

- **Browser.** `node .claude/skills/verify-deck/browser-share.mjs` (needs a local instance or `--base`, and Google Chrome). It removes `navigator.share` for the reference layout and stubs it for the run, at 1280x800 and 375x740 on a Google Slides deck and a PDF deck. Evidence: `.verify/evidence/<stamp>-browser-share.json`.

## Gotchas

- Desktop Chrome has `navigator.share`; the journey removes it from `Navigator.prototype` for the reference run.
- The stub resolves at once, so the real OS share sheet is not covered.
