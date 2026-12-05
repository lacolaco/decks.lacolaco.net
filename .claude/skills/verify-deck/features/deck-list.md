# Deck list

The front page shows every deck as a card with thumbnail, title and publish date, newest first.

## Sub-features

- `list-cards` every deck in `src/data/decks.ts` has a card that opens its page.
- `list-thumbnails` every card shows an image.
- `list-order` cards are ordered by publish date, newest first.

## How to get to it (user POV)

- Open `/`.
- Choose the site title link on a deck page.

## Driving it with control.mjs

- **Cards and thumbnails.** Run `C http --feature list`. It requires 200 for the list, one distinct thumbnail per card, 200 for every card's page and an `image/*` response for every thumbnail.
- **Count.** Compare the `decks` number from `C doctor` with the number of entries in `src/data/decks.ts`.
- **Order.** In the browser, read the `datetime` attribute of each `time.card-date` in document order. The values never increase.
- **Layout proof.** Take a screenshot at 1280px and at 390px width. No card image is cropped: 4:3 thumbnails sit inside the 16:9 frame.

## Gotchas

- Google Slides thumbnails are fetched during `pnpm run build`. A build without network fails; it does not ship a card without an image.
- Two decks share no thumbnail file. Fewer distinct thumbnails than cards means a collision or a missing file.
