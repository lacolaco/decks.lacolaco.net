# Search

A search button in the header of the list page opens a search field inside the header row; typing filters decks by title. Nothing about the search sits between the header and the cards.

## Sub-features

- `search-open` the closed search is one header button (`Search decks`). It turns into the field and a `Close search` button in place and focuses the field. At 640px or less the field takes the whole header row at 16px so iOS does not zoom, and the header hides the site title, Feed and Theme meanwhile (out of the tab order and the accessibility tree); wider, it sits where the button was. Opening changes neither the header's height nor the cards' position.
- `search-close` Escape or `Close search` clears the query, shows every deck and returns the focus to the button. The focus leaving an empty field and its close button closes it (Tab from the field to the button does not); a field with a query stays open.
- `search-filter` typing narrows the cards; matching ignores case and full-width/half-width differences, accepts every whitespace-separated term, and tolerates a small typo in terms of 4 or more characters.
- `search-order` decks whose title contains every term come before decks matched only approximately; each group keeps newest-first order.
- `search-status` a visually hidden polite live region announces `<n> decks` (`1 deck`), and the text settles 250ms after the last keystroke so a screen reader speaks it once while the cards still filter at once; with no match the cards are replaced by `No decks match your search.`
- `search-prerender` the server-rendered HTML lists every deck and contains the header button, not the field; the button works only after the app bootstraps in the browser.

## How to get to it (user POV)

- Open `/` and press the `Search decks` button in the header (Tab reaches it after the site title). The field is labelled `Search decks by title`.
- The query is not in the URL and is not kept across navigation.

## Driving it with control.mjs

- **Prerender.** `C http --feature list` checks that the served list page has the `Search decks` button inside `<header>` and no `input[type=search]`.
- **Typing.** Run `node .claude/skills/verify-decks/browser-search.mjs` (add `--width 375 --shots <dir>` for a phone-width screenshot set). It checks the closed state, opening (focus, no layout movement, the narrow-screen field), an exact lower-case query, a typo (`anguler`), the order for `signals` (every title containing it before the approximate match `Signalと…`, which is newer than the exact ones, so a plain newest-first sort fails), a query without a match, clearing, the announced count, the empty message, the focus outline, the ways to close (Escape, `Close search`, leaving an empty field), a field with a query staying open, and a clean console.
- **Waiting.** The count check waits for the settled text (up to 2s) instead of sleeping.
- **Handles.** Opener: button `Search decks`. Close: button `Close search`. Input: label `Search decks by title`. Count: `role=status`. Empty message: text `No decks match your search.`
- **Screenshots.** The script saves `search-open|empty|match|typo|order|no-match-<width>.png` into `--shots`.

## Gotchas

- The server-rendered button ignores a click until the app bootstraps. The script clicks again until the field shows; those retried clicks can scroll the page, so the script compares layout only after closing, scrolling to the top and opening once more.
- Digit-only terms match by substring only: `2024` does not find titles with `2023`.
- Terms under 4 characters match by substring only, so `ngu` finds titles containing it and nothing else.
- Chrome must be installed at its default location for Playwright's `chrome` channel.
