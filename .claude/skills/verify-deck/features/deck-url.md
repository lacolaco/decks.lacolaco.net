# Deck URL and redirects

A deck page lives at `/<slug>-<id>`, where `<id>` is the last 8 characters of the deck's ULID in lower case. The page is identified by `<id>` alone.

## Sub-features

- `url-canonical` the canonical path answers 200 from a static asset.
- `url-wrong-slug` a different slug with the right ID redirects with 308 to the canonical path.
- `url-id-only` the ID alone redirects with 308.
- `url-uppercase` an upper-case ID redirects with 308.
- `url-unknown` an unknown ID, and a slug without an ID, answer 404.

## How to get to it (user POV)

- Follow an old or hand-typed link to a deck.

## Driving it with control.mjs

- **All sub-features.** Run `C http --feature redirect`. It takes the first card's path as canonical and requests `/wrong-slug-<id>`, `/<id>`, `/WRONG-SLUG-<ID>`, `/no-such-deck-zzzzzzzz` and the slug without its ID, without following redirects.
- **Proof.** The evidence file holds each status and `Location` header.

## Gotchas

- Locally on macOS the asset lookup ignores case, so `/<slug>-<ID in upper case>` with the correct slug answers 200 instead of 308. The live site answers 308. The journey uses a wrong slug with the upper-case ID, which behaves the same in both.
- A full 26-character ULID as the path answers 404 by design.
- Changing a deck's slug keeps old links working only through this redirect; rerun the journey after any slug change.
