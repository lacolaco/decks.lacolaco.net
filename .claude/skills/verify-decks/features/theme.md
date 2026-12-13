# Theme

A visitor sees the dark colour scheme when the OS prefers it, can choose System, Light or Dark from the menu of the palette button in the site header, and finds the choice kept on the next visit.

The setting is `system`, `light` or `dark`. `light` and `dark` are stored in `localStorage` key `theme`; `system` is the absence of the key, and CSS then follows `prefers-color-scheme` live. The colour tokens in `src/styles.css` are `light-dark()` pairs; `color-scheme: light dark` on `:root` follows the OS and `:root[data-theme='light'|'dark']` overrides it. `ThemeService` (`src/app/shared/theme/theme.ts`) owns the setting signal, the storage write and the attribute.

## Sub-features

- `theme-css` the built CSS has dark values for the colour tokens, declares `color-scheme`, and honours `data-theme`.
- `theme-no-flash` an inline script in `<head>` of `src/index.html` sets `data-theme` from the stored choice before first paint; its SHA-256 is in the CSP (`worker/headers/security-headers.ts`, `public/_headers`).
- `theme-menu` every page has `button.theme-button` (`aria-label="Theme"`, `aria-haspopup="menu"`) in the server-rendered HTML; the menu (`role="menu"`, three `menuitemradio`) exists only while open.
- `theme-behaviour` with a dark OS and empty storage the first paint is dark, with a light OS it is light, and the menu checks System; Light or Dark switches, stores the key, and a reload keeps it whatever the OS says; System removes the key and follows the OS again; the menu opens with the checked setting focused, moves with the arrow keys, and closes on Escape and on a selection (focus returns to the button), on Tab (focus moves to what follows the menu) and Shift+Tab (to the Feed link); arrow keys in the menu do not turn a PDF slide, on a click or focus outside, and when the window loses focus (a click inside the slide iframe); the same holds on an unknown URL (the server-rendered 404 page); no console error, hydration message or CSP violation.

## How to get to it (user POV)

- Open any page, press the palette button at the right of the header and choose a setting.

## Driving it with control.mjs and Chrome

- **HTTP.** `C http --feature theme`.
- **Browser.** `node .claude/skills/verify-decks/browser-theme.mjs` (needs a running instance or `--base`, and Google Chrome). It emulates `colorScheme`, reads the body background at first paint, reads the menu (settings, checked and focused one), chooses settings on the list, a Google Slides deck page, a PDF deck page and an unknown URL (404 page), drives the menu with the keyboard, a click outside and a click inside the slide iframe, checks the menu at width 375, and records console messages, page errors and `securitypolicyviolation` events of the site's own origin. Evidence: `.verify/evidence/<stamp>-browser-theme.json`.

## Gotchas

- The hash covers the exact text of the script in `src/index.html`, whitespace included; the formatter (oxfmt) is part of it. After editing the script, rebuild and copy the hash that the `security` journey reports into both CSP lists.
- The server-rendered page cannot know the setting, so the header prerenders only the palette button; the menu and its checked state are rendered in the browser when it opens.
- The menu's `keydown` listener sits on the menu element, which is not server-rendered, so it does not enter Angular's inline event-replay script and its CSP hash.
- The Google Slides embed is third-party and keeps its own light chrome in a dark page; PDF slides are rendered white. Both are left as they are.
- `light-dark()` needs a browser from 2024 or later; older ones drop the declaration and show no colours.
