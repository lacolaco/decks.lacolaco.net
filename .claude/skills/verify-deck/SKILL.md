---
name: verify-deck
description: Drive decks.lacolaco.net (the slide-collection web site, Angular SSR on Cloudflare Workers with D1 and R2) the way a visitor does and capture proof. Use after changing pages, deck data, the Worker redirect, or build scripts, and after a deploy to check the live site.
---

# Verify decks.lacolaco.net

The surface is a public web site: a list of decks, one page per deck (Google Slides embed or PDF viewer), and a Worker that redirects other spellings of a deck URL. There is no login and no stored state.

All commands run from the repository root. `C` below stands for `node .claude/skills/verify-deck/control.mjs`. Define it as a shell function first (a variable does not work in zsh):

```sh
C() { node .claude/skills/verify-deck/control.mjs "$@"; }
```

## Launch

```sh
pnpm install --frozen-lockfile
pnpm run build        # needs no network and no Cloudflare data
C launch              # seeds a local D1 and R2, then starts `vite preview` detached; prints {"ready":true,"pid":…,"url":"http://localhost:<port>","adminUrl":"http://localhost:<port>/admin"}
```

- The decks live in D1 and the files in R2. `launch` applies `migrations/` to the local D1 (`.cloudflare/state`, git-ignored) and puts the objects of `.cache/r2/` into the local R2 with `assets.mjs seed`. If `.cache/r2/manifest.json` is missing, it first runs `assets.mjs fetch`, which downloads the remote bucket read-only with `cf r2 objects list/get` (needs a `cf` login once; later launches need none). Run `node .claude/skills/verify-deck/assets.mjs fetch` again to refresh the cache.
- Ready means the list page answers 200 and contains deck cards, not that the port is open. `launch` waits for that, up to 60 seconds.
- The port is whatever Vite picked (4173, or the next free one). Read it from the output; `C` remembers it in `.verify/instance.json`.
- `/admin` on `url` answers 403, as it does without Cloudflare Access. `adminUrl` is the same instance behind `admin-proxy.mjs`, which adds a token from the test issuer to every request: the screen opens and registers decks there in any browser. Whenever a person is to look at the local `/admin`, give them `adminUrl` (`C doctor` prints it again); never report that it needs a sign-in.
- One instance per checkout. Use a second worktree for a second instance.
- The live site needs no launch: pass `--base https://decks.lacolaco.net` to `doctor` and `http`.
- `https://deck-lacolaco-net.lacolaco.workers.dev` sits behind Cloudflare Access and answers 302 to a login; do not verify there.

## Doctor

```sh
C doctor                                   # the instance this checkout launched
C doctor --base https://decks.lacolaco.net  # the live site
```

Read-only. Exit 0 and `"healthy": true` mean: the process this checkout started is alive (local only), the list answers 200 with the site title, and it has deck cards. Run it first whenever a drive step looks wrong. A local instance serves a copy of the build output taken when `launch` ran: after a rebuild or any change under `dist/`, run `stop` and `launch` again. An unreachable target reports `"healthy": false` with the fetch error.

## Drive

HTTP journeys (list, redirects, PDF files, SEO, cache and security headers, feed, site name and icons, footer, not-found page, theme, site events):

```sh
C http                       # all journeys
C http --feature redirect    # one of: list, redirect, pdf, seo, cache, security, feed, brand, footer, social, notfound, theme, events, admin
C http --base https://decks.lacolaco.net
```

Scripted browser journey (search box; Playwright `playwright-core` driving the Chrome channel, installed Google Chrome required):

```sh
node .claude/skills/verify-deck/browser-search.mjs                 # the instance from `launch`
node .claude/skills/verify-deck/browser-search.mjs --width 375 --shots <dir>
node .claude/skills/verify-deck/browser-search.mjs --base https://decks.lacolaco.net
```

It types queries, asserts the visible cards, the announced count and the empty-result message, clears the box, and fails on any console error, warning or CSP violation. Evidence JSON goes to `.verify/evidence/` like `http`; `--shots` also saves full-page screenshots. Exit code is 0 only when every check passed.

Theme in a real browser (dark/light emulation, first paint, toggle, storage, console and CSP violations; needs Google Chrome):

```sh
node .claude/skills/verify-deck/browser-theme.mjs                  # the instance from `launch`
node .claude/skills/verify-deck/browser-theme.mjs --base https://decks.lacolaco.net
```

Exit 0 only when every check passed; evidence goes to `.verify/evidence/<stamp>-browser-theme.json`.

Share button (server render without it; its menu with a stubbed `navigator.share`, 5 items whose first passes `{ title, text, url }`, and without it, 4 items: links, every way to close it, keys, menu edge and overflow, glyph alignment to the viewer edge and unchanged layout in both; needs Google Chrome; local instances only):

```sh
node .claude/skills/verify-deck/browser-share.mjs
node .claude/skills/verify-deck/browser-share.mjs --shots <dir>   # also saves the open 4- and 5-item menus at 1280 and 375, light and dark
```

Exit 0 only when every check passed; evidence goes to `.verify/evidence/<stamp>-browser-share.json`.

Accessibility (axe-core on the list, a Google Slides deck, a PDF deck and the not-found page at 1280px light and 375px dark; on deck pages also with the theme menu and the share menu open, with and without `navigator.share`; needs Google Chrome; site events are blocked, so it stores nothing):

```sh
node .claude/skills/verify-deck/browser-axe.mjs                  # the instance from `launch`
node .claude/skills/verify-deck/browser-axe.mjs --base https://decks.lacolaco.net
```

Exit 0 only when no run has a violation; evidence goes to `.verify/evidence/<stamp>-browser-axe.json`. The Google Slides iframe's own content is not audited.

Motion (thumbnail and viewer morph in both directions, scroll restoration, press feedback, menu animation, reduced motion; needs Google Chrome; local instances only, a visit stores `page_view` events):

```sh
node .claude/skills/verify-deck/browser-motion.mjs
```

Style equivalence for a styling refactor (computed style of every element on the list, both deck kinds and the not-found page, in light and dark, desktop and mobile, at rest and in hover, focus and open-menu states; needs Google Chrome):

```sh
node .claude/skills/verify-deck/browser-styles.mjs --out <file>               # on the build before the change
node .claude/skills/verify-deck/browser-styles.mjs --compare <baseline file>  # on the build after the change
```

`--compare` exits 0 only when no computed value differs. Elements are matched by DOM position, so a class rename passes and an added or removed element fails. Custom properties are not compared; the standard properties they feed are.

Admin form in a real browser (the real `/admin` form for a PDF deck at 375px and 1280px, light and dark; needs Google Chrome; local instances only, it adds and removes decks):

```sh
node .claude/skills/verify-deck/browser-admin.mjs --shots <dir>
```

Other browser journeys (embed, PDF viewer, layout) use the Chrome DevTools MCP tools against the URL from `launch`. Handles:

| Element             | Handle                                                                                                                                                                                                                            |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deck card           | link inside the list; its accessible name contains the deck title                                                                                                                                                                 |
| Deck title, date    | `h1.deck-title`, `time.deck-date`                                                                                                                                                                                                 |
| Google Slides embed | `iframe` whose `src` starts with `https://docs.google.com/presentation/`                                                                                                                                                          |
| PDF slide           | `canvas` with role `img`, name `<title> — Slide <n> of <N>` once loaded                                                                                                                                                           |
| PDF controls        | buttons `Previous slide`, `Next slide`; link `Download PDF`; page indicator `<n> / <N>` with `aria-live="polite"`. The toolbar (`<title> slide controls`) does not appear in the accessibility snapshot; find the buttons by name |

Recipes per feature are in `features/`. Read `features/README.md` first.

## Evidence

- `C http` writes one JSON file per journey to `.verify/evidence/` with every check, its observed status, headers and result, and prints the path. Exit code is 0 only when every check passed.
- Browser proof: an accessibility snapshot and a screenshot before the action and after it, saved under `.verify/evidence/` with the feature ID in the file name, plus the console messages. If the browser tool refuses to write a screenshot there (the checkout is outside its workspace roots), save it to a path the tool accepts and move the file into `.verify/evidence/`.
- Standards: drive real URLs and real controls, never component methods. A stub stands only where the browser or another service takes over (`navigator.share`, the four share services, the Google Slides embed in `browser-motion.mjs`); name every stub in the proof and report what it left unproven (the OS share sheet, a browser other than Chrome). A side effect is proven where it lands (the `Location` header, the stored event, the D1 row and R2 object after an admin registration), not by the screen alone. Record the action and the resulting state. A redirect proof includes the status and the `Location` header, not only the final page. A PDF proof shows the page indicator changing, not only a rendered canvas.

## Cleanup

```sh
C stop    # kills only the process groups `launch` started (preview, test issuer, admin proxy), waits until they are gone, removes instance.json and the logs
```

`.verify/evidence/` survives `stop`. `.verify/` is git-ignored. Run `stop` after a failed attempt as well.

## Helpers

- `assets.mjs`: `fetch` fills `.cache/r2/` from the remote bucket (read-only); `seed` applies the migrations and the cached objects to the local D1 and R2. `launch` calls both as needed.
- `access-issuer.mjs`: the test Access issuer `launch` starts for local runs (signing keys and test tokens); `admin-fixtures.mjs`: a minimal PDF and PNG.
- `admin-proxy.mjs`: the proxy `launch` starts in front of the local instance (`adminUrl`); it refuses a target that is not local.
- `assets.mjs remove-deck <url id>`: removes a locally registered deck (row and R2 files).
- `browser-admin.mjs`: the browser check of the `admin` feature.
- `browser-search.mjs`: the scripted `search` browser journey above.
- `control.mjs`: `launch`, `doctor`, `http`, `stop` as shown above. Journeys live in its `journeys` object; add a journey there and a file in `features/` together.
- `browser-theme.mjs`: the browser check of the `theme` feature (playwright-core, Chrome channel).
- `browser-styles.mjs`: the style-equivalence snapshot and comparison above.
- `browser-motion.mjs`: the browser check of the `motion` feature.
- `browser-share.mjs`: the browser check of the `share` feature.
- `browser-axe.mjs`: the axe-core run above (`axe-core` is a dev dependency).

Every script above except `admin-fixtures.mjs` (imported data) is executable and can also be run as `.claude/skills/verify-deck/<name>.mjs`.
