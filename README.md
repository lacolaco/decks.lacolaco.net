# deck.lacolaco.net

Source of <https://deck.lacolaco.net>, the list of lacolaco's slide decks. Each deck has its own page that shows a Google Slides embed or a PDF viewer.

The site is an Angular application prerendered to static files and served by Cloudflare Workers static assets. A small Worker (`worker/`) answers only when no static file matches: it redirects other spellings of a deck URL to the canonical one and answers the rest with the prerendered not-found page (`404/index.html`) and status 404.

## Requirements

- Node.js in the version of `.node-version`
- pnpm in the version of `packageManager` in `package.json`
- Google Chrome at its default macOS location (`/Applications/Google Chrome.app`) or at `CHROME_PATH`, only to render the thumbnail of a new PDF deck

Cloudflare is operated with the `cf` CLI, which `pnpm install` provides. This repository does not use wrangler.

## Development

```sh
pnpm install --frozen-lockfile
pnpm start            # Angular dev server on http://localhost:4200
```

The dev server does not run the Worker and does not apply `public/_headers`. To see the site as it is served, build it and run `pnpm exec vite preview`. `pnpm run preview` (`cf dev`) runs the Worker but does not apply `public/_headers` either.

## Checks

```sh
pnpm run check        # lint, type-check and format check
pnpm test             # unit tests of the application, the Worker and the scripts
```

Run both before opening a pull request.

## Build

```sh
pnpm run build
```

The build validates `src/data/decks.ts`, fetches the Google Slides thumbnails (it needs network access), prerenders every page and bundles the Worker.

## Adding a deck

On GitHub (web or mobile app), run the `Add deck` workflow (Actions → Add deck → Run workflow) with the title, slug, talk date and source. The source is a Google Slides URL, or the file name of a PDF uploaded to `incoming/` beforehand. The workflow adds the entry, runs the checks and tests, and commits to `main`, which deploys the site. A rejected input fails the run and leaves `main` unchanged.

The workflow runs this script, which also works from a local clone:

```sh
node scripts/add-deck.mts --title <title> --slug <ascii-slug> --published <ISO date-time> --source <Google Slides URL | PDF path>
```

`.claude/skills/add-deck/SKILL.md` describes the inputs and the steps after the script.

A deck may also have a `description` (plain text, used as the page's meta description) and `links` (`{ title, url }[]`), both optional and edited by hand in `src/data/decks.ts`.

## Deploy

Cloudflare Workers Builds deploys every push to `main` after `pnpm run check`, `pnpm test` and `pnpm run build` pass. No manual step is needed.

Every other pushed branch gets a preview at `https://<branch>-deck-lacolaco-net.lacolaco.workers.dev`, where `<branch>` is the branch name turned into a URL slug. Previews sit behind Cloudflare Access and are removed when the branch is deleted.

## Verification

`.claude/skills/verify-deck/SKILL.md` describes how to drive a local build or the live site and capture evidence:

```sh
node .claude/skills/verify-deck/control.mjs launch
node .claude/skills/verify-deck/control.mjs http
node .claude/skills/verify-deck/control.mjs stop
node .claude/skills/verify-deck/control.mjs http --base https://deck.lacolaco.net
```
