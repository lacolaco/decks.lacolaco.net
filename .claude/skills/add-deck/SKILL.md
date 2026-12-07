---
name: add-deck
description: Add a new deck (Google Slides or PDF) to deck.lacolaco.net. Use when the user gives a slide URL or PDF and wants it listed on the site.
---

# Add a deck

The owner adds decks without an agent through the `Add deck` workflow (`.github/workflows/add-deck.yml`), which runs the same script. Use the steps below when asked to add one from a clone.

Run from the repository root, in a worktree:

```sh
node scripts/add-deck.mts --title <title> --slug <ascii-slug> --published <ISO date-time> --source <Google Slides URL | PDF path>
```

The script generates the ULID, inserts the entry in `src/data/decks.ts` in newest-first position, runs `validateDecks`, and prints the deck's URL path. On a validation error it prints the message and leaves `decks.ts` unchanged. For a PDF it copies the file into `public/pdf/` (rename the PDF first if the name is taken) and renders the page-1 thumbnail with `scripts/convert-pdfs.mjs` (needs Google Chrome; `CHROME_PATH` overrides its macOS default location).

## Inputs

- `--published`: the talk date as `YYYY-MM-DDTHH:mm:ss+09:00` (JST). Existing entries use `T00:00:00+09:00` when only the date is known.
- `--slug`: lowercase ASCII words joined by `-`, taken from the title like the existing entries (`whats-new-in-angular-2026`). Add the year when a title repeats.
- `--source`: pass the URL exactly as shared. Both `/presentation/d/<id>/...` and published `/presentation/d/e/<id>/pub...` URLs work.

## Description and links

- `description` (plain text, line breaks kept) and `links` (`{ title: string; url: string }[]`, absolute `https:` or `http:` URLs, at least one) are optional and edited by hand in `src/data/decks.ts`; the script has no flags for them.
- The description is shown on the deck page and used as its `<meta name="description">`; omit either field instead of leaving it empty.

## Resource key (old Google Slides files)

Files created before Google's 2021 link-security update are not viewable in the embed without `resourcekey`. The script keeps it only if the URL has `?resourcekey=...`. To get it, open the file in Google Slides while signed in, choose Share, and copy the link: the key is in that link. Without it the deck page shows an unavailable embed, so check the embed in the verification step below.

## After the script

1. `pnpm run check` and `pnpm test`.
2. `pnpm run build`, then verify the new page with the `verify-deck` skill (`C http`, and the embed or PDF viewer in the browser).
3. Open a PR with only the changed files (`src/data/decks.ts`, plus `public/pdf/<name>.pdf` and `.png` for a PDF).
