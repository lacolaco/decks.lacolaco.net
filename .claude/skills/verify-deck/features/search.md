# Search

A search box above the cards on the list page filters decks by title as the visitor types.

## Sub-features

- `search-filter` typing narrows the cards; matching ignores case and full-width/half-width differences, accepts every whitespace-separated term, and tolerates a small typo in terms of 4 or more characters.
- `search-order` decks whose title contains every term come before decks matched only approximately; each group keeps newest-first order.
- `search-status` a polite live region announces `<n> decks` (`1 deck`), and the text settles 250ms after the last keystroke so a screen reader speaks it once while the cards still filter at once; with no match the cards are replaced by `No decks match your search.`
- `search-prerender` the prerendered HTML lists every deck and already contains the input and its label; filtering starts only after the app bootstraps in the browser.

## How to get to it (user POV)

- Open `/`; the input labelled `Search decks by title` is above the cards. Tab reaches it from the page start.
- The query is not in the URL and is not kept across navigation.

## Driving it with control.mjs

- **Prerender.** `C http --feature list` checks that the served list page has `input[type=search]#deck-search` and its label.
- **Typing.** Run `node .claude/skills/verify-deck/browser-search.mjs` (add `--width 375 --shots <dir>` for a phone-width screenshot set). It checks an exact lower-case query, a typo (`anguler`), the order for `signals` (every title containing it before the approximate match `Signalと…`, which is newer than the exact ones, so a plain newest-first sort fails), a query without a match, clearing, the announced count, the empty message, the focus outline and a clean console.
- **Waiting.** The count check waits for the settled text (up to 2s) instead of sleeping.
- **Handles.** Input: label `Search decks by title`. Count: `role=status`. Empty message: text `No decks match your search.`
- **Screenshots.** The script saves `search-empty|match|typo|order|no-match-<width>.png` into `--shots`.

## Gotchas

- The prerendered input appears before the app bootstraps and ignores typing until then. The script types again until the cards react; a manual check must wait for the first filter to work.
- Digit-only terms match by substring only: `2024` does not find titles with `2023`.
- Terms under 4 characters match by substring only, so `ngu` finds titles containing it and nothing else.
- Chrome must be installed at its default location for Playwright's `chrome` channel.
