# decks.lacolaco.net verification map

The maintained source for verifying what a visitor can do. Read this, then the matching feature file. `C` is the shell function defined in `SKILL.md`.

## Baseline preconditions

- A local instance from `C launch`, or the live site through `--base https://decks.lacolaco.net`.
- `C doctor` reports `"healthy": true`.
- Decks come from the local D1 and R2 that `C launch` seeds (`migrations/` and `.cache/r2/`; see `SKILL.md`). To add a deck to a running local instance, insert a row with `pnpm exec cf d1 raw --local --persist-to .cloudflare/state ...` and put its files with `pnpm exec cf r2 objects put --local --persist-to .cloudflare/state ...`; no rebuild or restart.

## Features

| ID         | File                                           | Driven by                                                 |
| ---------- | ---------------------------------------------- | --------------------------------------------------------- |
| `list`     | [deck-list.md](deck-list.md)                   | `C http --feature list`, browser for layout               |
| `search`   | [search.md](search.md)                         | `browser-search.mjs`, `C http --feature list`             |
| `redirect` | [deck-url.md](deck-url.md)                     | `C http --feature redirect`                               |
| `embed`    | [google-slides-deck.md](google-slides-deck.md) | browser                                                   |
| `pdf`      | [pdf-deck.md](pdf-deck.md)                     | `C http --feature pdf`, browser for the viewer            |
| `seo`      | [seo.md](seo.md)                               | `C http --feature seo`                                    |
| `cache`    | [cache.md](cache.md)                           | `C http --feature cache`                                  |
| `security` | [security.md](security.md)                     | `C http --feature security`, browser for embeds           |
| `feed`     | [feed.md](feed.md)                             | `C http --feature feed`                                   |
| `brand`    | [brand.md](brand.md)                           | `C http --feature brand`, browser for the icon            |
| `footer`   | [footer.md](footer.md)                         | `C http --feature footer`, browser for layout             |
| `social`   | [social.md](social.md)                         | `C http --feature social`                                 |
| `notfound` | [notfound.md](notfound.md)                     | `C http --feature notfound`, browser for the client route |
| `theme`    | [theme.md](theme.md)                           | `C http --feature theme`, `browser-theme.mjs`             |
| `events`   | [events.md](events.md)                         | `C http --feature events`, browser for the reports        |
| `share`    | [share.md](share.md)                           | `browser-share.mjs`, `browser-axe.mjs`                    |
| `motion`   | [motion.md](motion.md)                         | `browser-motion.mjs`                                      |
| `admin`    | [admin.md](admin.md)                           | `C http --feature admin`, `browser-admin.mjs`             |

## Proof and skip reporting

- Record the feature ID and the base URL with every artifact.
- A proof of one feature that has both an HTTP and a browser part is incomplete with only one of them.
- Report a step that could not run with the command tried and the unmet precondition.
- Each feature file has an H1, the behaviour a visitor sees (and where its state lives, when that matters for driving it), then exactly four H2 sections: `Sub-features`, `How to get to it (user POV)`, `Driving it with <harness>`, `Gotchas`.
- A feature whose page has controls or menus is not proven without `browser-axe.mjs` (0 violations).
