# Google Slides deck page

A deck stored in Google Slides is embedded on its page, with the title and publish date below it.

## Sub-features

- `embed-loads` the embedded presentation shows its first slide without a sign-in prompt.
- `embed-meta` title and date match the deck data.
- `embed-extras` when the deck has `description` and `links` (both kinds of deck page show them the same way), the description is plain text under the title and date with line breaks kept, and the links are a list under a `Related links` heading. A deck without them shows neither text, list nor heading.
- `embed-fit` the embed fills its frame without black bars at desktop and phone widths.

## How to get to it (user POV)

- Choose a card on the list whose deck is a Google Slides deck.

## Driving it with Chrome DevTools MCP

Preconditions: `C doctor` is healthy.

- **Open.** Navigate to `/`, take a snapshot, click a deck card link. The URL becomes `/<slug>-<id>` and `h1.deck-title` shows the card's title.
- **Embed.** Read the `iframe` `src`. It starts with `https://docs.google.com/presentation/d/` and ends with `/embed` plus an optional `resourcekey` query. Screenshot the page: the first slide is visible, not a Google sign-in or "request access" screen.
- **Resource-key decks.** Repeat for the decks whose entry in `src/data/decks.ts` has `resourceKey`.
- **Description and links.** Needs a deck with `description` or `links` in `src/data/decks.ts`; if none exists, add them temporarily (see `seo.md` Gotchas), rebuild and relaunch. Snapshot the deck page: a paragraph with the description (`p.deck-description`; HTML typed in the data appears as text) and a `Related links` heading (`h2`) above a list of links whose names are the link titles and whose `href` are the URLs. On a deck without the fields there is no `h2` on the page.
- **Fit.** Screenshot at 1280px and 390px width.
- **Proof.** Snapshot and screenshot of the list before the click and of the deck page after it; console messages.

## Gotchas

- An embed that needs a resource key and lacks it still returns an iframe; only the screenshot shows the access screen. Never accept the iframe's presence as proof.
- The iframe content is cross-origin: its DOM is not readable, so the proof is visual.
