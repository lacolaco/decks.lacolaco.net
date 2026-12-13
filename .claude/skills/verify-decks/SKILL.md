---
name: verify-decks
description: Drive decks.lacolaco.net (the slide-collection web site, Angular SSR on Cloudflare Workers with D1 and R2) the way a visitor does and capture proof. Use after changing pages, deck data, the Worker redirect, or build scripts, and after a deploy to check the live site.
---

# Verify decks.lacolaco.net

The surface is a public web site: a list of decks, one page per deck (Google Slides embed or PDF viewer), and a Worker that redirects other spellings of a deck URL. There is no login and no stored state.

All commands run from the repository root. Every script below prints what it does and checks with `--help`; read that before running one. `C` stands for `node .claude/skills/verify-decks/control.mjs`. Define it as a shell function first (a variable does not work in zsh):

```sh
C() { node .claude/skills/verify-decks/control.mjs "$@"; }
```

## Launch

```sh
pnpm install --frozen-lockfile
pnpm run build        # needs no network and no Cloudflare data
C launch
C doctor              # run it first whenever a drive step looks wrong
```

- The first `launch` downloads the remote bucket read-only and needs a `cf` login once. Refresh the cache with `node .claude/skills/verify-decks/assets.mjs fetch`.
- `launch` serves a copy of `dist/` taken when it ran: after a rebuild, run `C stop` and `C launch` again.
- Whenever a person is to look at the local `/admin`, give them `adminUrl` (`C doctor` prints it again); never report that it needs a sign-in.
- Use a second worktree for a second instance.
- The live site needs no launch: pass `--base https://decks.lacolaco.net`. `https://decks-lacolaco-net.lacolaco.workers.dev` sits behind Cloudflare Access and answers 302 to a login; do not verify there.

## Drive

The browser scripts drive the installed Google Chrome with `playwright-core`.

```sh
C http [--feature <id>] [--base <url>]                                   # HTTP journeys
node .claude/skills/verify-decks/browser-search.mjs [--base <url>]       # search box
node .claude/skills/verify-decks/browser-theme.mjs [--base <url>]        # colour theme
node .claude/skills/verify-decks/browser-axe.mjs [--base <url>]          # axe-core; stores no site events
node .claude/skills/verify-decks/browser-share.mjs                       # share menu; local instances only
node .claude/skills/verify-decks/browser-motion.mjs                      # motion; local only, visits store page_view
node .claude/skills/verify-decks/browser-admin.mjs --shots <dir>         # admin form; local only, adds and removes decks
node .claude/skills/verify-decks/browser-styles.mjs --out <file>         # before a styling refactor
node .claude/skills/verify-decks/browser-styles.mjs --compare <file>     # after it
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

- Browser proof: an accessibility snapshot and a screenshot before the action and after it, saved under `.verify/evidence/` with the feature ID in the file name, plus the console messages. If the browser tool refuses to write a screenshot there (the checkout is outside its workspace roots), save it to a path the tool accepts and move the file into `.verify/evidence/`.
- Standards: drive real URLs and real controls, never component methods. A stub stands only where the browser or another service takes over (`navigator.share`, the four share services, the Google Slides embed in `browser-motion.mjs`); name every stub in the proof and report what it left unproven (the OS share sheet, a browser other than Chrome). A side effect is proven where it lands (the `Location` header, the stored event, the D1 row and R2 object after an admin registration), not by the screen alone. Record the action and the resulting state. A redirect proof includes the status and the `Location` header, not only the final page. A PDF proof shows the page indicator changing, not only a rendered canvas.

## Cleanup

Run `C stop` after every attempt, a failed one included.
