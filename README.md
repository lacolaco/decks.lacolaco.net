# decks.lacolaco.net

Source of <https://decks.lacolaco.net>, the list of lacolaco's slide decks. Each deck has its own page that shows a Google Slides embed or a PDF viewer.

The site is an Angular application rendered per request on a Cloudflare Worker (`worker/`). The decks live in a Cloudflare D1 database and the PDFs and thumbnails in a Cloudflare R2 bucket, so adding a deck needs neither a build nor a deploy. The Worker serves the built JS, CSS and icons from static assets and answers every other request itself.

The repository is public as an example of an Angular application. Pull requests are not accepted.

## Reading the code

- Server rendering on a Cloudflare Worker: `worker/index.ts` passes each request to `AngularAppEngine` (`src/server.ts`) with the decks as the request context. `src/app/app.routes.server.ts` renders the list, the deck pages, the admin pages and the not-found page per request.
- Handing data from the server render to the browser: `DECKS` (`src/app/core/decks/decks.ts`) reads `REQUEST_CONTEXT` on the server and `TransferState` in the browser.
- Signal Forms: the admin forms under `src/app/feature/admin/` use `@angular/forms/signals`.
- View transitions between the list and a deck page: `withViewTransitions` in `src/app/core/view-transition/view-transition.ts`.
- A PDF viewer on pdf.js: `src/app/shared/pdf-viewer/`. The rest of the application imports it only through `index.ts`, which the lint enforces.
- Lint rules: `eslint.config.cjs`, with angular-eslint and `eslint-plugin-stoic-angular`.

## Requirements

- Node.js in the version of `.node-version`
- pnpm in the version of `packageManager` in `package.json`
- Google Chrome (the `chrome` channel of Playwright), only for the browser journeys of the `verify-decks` skill

Cloudflare is operated with the `cf` CLI, which `pnpm install` provides. This repository does not use wrangler.

## Data flow

- D1 database `decks-lacolaco-net`, binding `DB`: table `decks`, one row per deck (`migrations/0001_create_decks.sql`). `source` is the JSON of `DeckSource` and `links` the JSON of `DeckLink[]` (`src/data/deck/deck.ts`); `url_id` is the last 8 characters of `id`, lowercased.
- R2 bucket `decks-lacolaco-net-assets`, binding `FILES`: `pdf/<file>` holds a PDF deck's file and its `<stem>.png` thumbnail, `thumbnails/<url_id>.png` the thumbnail of a Google Slides deck.
- `worker/storage/deck-store.ts` is the only module that reads and writes the table and the files registration stores; it parses the rows into `Deck` and leaves out an invalid one.
- On every request the Worker reads the decks once, then answers:
  - `/api/events`: records a site event (unchanged).
  - `/pdf/*` and `/thumbnails/*`: the R2 object, with its `ETag`, conditional requests (304) and byte ranges (206). A missing object gets the not-found page.
  - `/sitemap.xml` and `/feed.xml`: built from the rows (`worker/xml/sitemap.ts`, `worker/xml/feed.ts`).
  - another spelling of a deck URL: a 308 redirect to the canonical path. `resolveDeckPath` (`src/data/deck-path/deck-path.ts`) decides what a path means among the decks, a deck page, an admin deck page, a redirect or none, for both the Worker and the Angular router.
  - `/`, a deck page and the not-found page (status 404): rendered by the Angular server application (`src/server.ts`) with the decks as the request context. The server render copies them into `TransferState`, so the browser takes them from the page it hydrates and never fetches them (`DECKS` in `src/app/core/decks/decks.ts`).
- Cloudflare Workers Builds needs no data access: `pnpm run check`, `pnpm test` and `pnpm run build` touch neither the remote D1 nor R2. The Worker specs run on a local, in-memory D1 and R2 (Miniflare) with `migrations/` applied (`worker/storage/test-storage.ts`).

## Development

```sh
pnpm install --frozen-lockfile
pnpm run build
node .claude/skills/verify-decks/control.mjs launch   # http://localhost:4173, with a local D1 and R2
```

`launch` serves the build with `vite preview` and `public/_headers` applied, on a local D1 filled from `migrations/` and a local R2 filled from `.cache/r2/`, a git-ignored copy of the remote bucket (`.claude/skills/verify-decks/SKILL.md` describes both). `pnpm start` (the Angular dev server) has no Worker and therefore no decks. `pnpm run preview` (`cf dev`) runs the Worker but does not apply `public/_headers`.

## Checks

```sh
pnpm run check        # lint, type-check, format check and at most 7 files per directory
pnpm test             # unit tests of the application and the Worker
```

Both run in Cloudflare Workers Builds before every deploy.

## Build

```sh
pnpm run build
```

The build bundles the Angular application for the browser and the server, then the Worker. It needs no network access.

## Adding a deck

Open `https://decks.lacolaco.net/admin` and fill the form: title, slug, published date, and either a Google Slides URL or a PDF file. The site shows the new deck on the next request; the result of the form links to it.

- Cloudflare Access protects `/admin` and every path under it (application `decks.lacolaco.net admin`). The Worker also verifies the `Cf-Access-Jwt-Assertion` token itself (RS256 signature, `aud`, `iss`, `exp`; `worker/access/access.ts`) and answers 403 without a valid one. The team domain and the audience tag are the `ACCESS_ISSUER` and `ACCESS_AUD` variables in `cloudflare.config.ts`.
- A Google Slides deck: the Worker fetches the thumbnail from the embed page and stores it as `thumbnails/<url_id>.png`.
- A PDF deck: the browser renders page 1 to a PNG and uploads it with the PDF (up to 20 MiB); the Worker stores them as `pdf/<slug>-<url_id>.pdf` and `pdf/<slug>-<url_id>.png`. The stored names never come from the uploaded file name.
- The Worker validates every field again, refuses a request from another origin, and deletes the stored files if the D1 insert fails.
- Local runs: `launch` of the `verify-decks` skill starts a test Access issuer and passes its URL as `DECKS_LOCAL_ACCESS_ISSUER`, which only `cloudflare.config.ts` reads. Production never sets it.

## Deploy

Cloudflare Workers Builds deploys every push to `main` after `pnpm run check`, `pnpm test` and `pnpm run build` pass. No manual step is needed. A deck is not a deploy: it is data in D1 and R2.

Every other pushed branch gets a preview at `https://<branch>-decks-lacolaco-net.lacolaco.workers.dev`, where `<branch>` is the branch name turned into a URL slug. Previews sit behind Cloudflare Access and are removed when the branch is deleted.

## Verification

`.claude/skills/verify-decks/SKILL.md` describes how to drive a local build or the live site and capture evidence:

```sh
node .claude/skills/verify-decks/control.mjs launch
node .claude/skills/verify-decks/control.mjs http
node .claude/skills/verify-decks/control.mjs stop
node .claude/skills/verify-decks/control.mjs http --base https://decks.lacolaco.net
```

## License

The source code is under the MIT License (`LICENSE`). The images in `public/` (the site icons and the profile illustration) are not covered by it; all rights to them are reserved.
