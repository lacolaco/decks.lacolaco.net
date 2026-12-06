# Theme

A visitor sees the dark colour scheme when the OS prefers it, can switch between light and dark with the button in the site header, and finds the choice kept on the next visit.

## State

A stored preference `'light' | 'dark'` in `localStorage` key `theme`, or none. The effective theme is the stored preference if present, else `prefers-color-scheme`, tracked live while nothing is stored. The colour tokens in `src/styles.css` are `light-dark()` pairs; `color-scheme: light dark` on `:root` follows the OS and `:root[data-theme='light'|'dark']` overrides it. `ThemeService` (`src/app/shared/theme.ts`) owns the signal, the storage write and the attribute.

## Sub-features

- `theme-css` the built CSS has dark values for the colour tokens, declares `color-scheme`, and honours `data-theme`.
- `theme-no-flash` an inline script in `<head>` of `src/index.html` sets `data-theme` from the stored choice before first paint; its SHA-256 is in the CSP (`worker/security-headers.ts`, `public/_headers`).
- `theme-toggle` every page has `button.theme-toggle` (`aria-label="Dark mode"`, `aria-pressed` = dark is effective) in the prerendered HTML.
- `theme-behaviour` with a dark OS and empty storage the first paint is dark, with a light OS it is light; a click switches, stores the key, and a reload keeps it whatever the OS says; the same holds on an unknown URL (the prerendered 404 page, which has the inline script and the toggle); no console error, hydration message or CSP violation.

## How to get to it (user POV)

- Open any page and press the half-filled circle button at the right of the header.

## Driving it with control.mjs and Chrome

- **HTTP.** `C http --feature theme`.
- **Browser.** `node .claude/skills/verify-deck/browser-theme.mjs` (needs a running instance or `--base`, and Google Chrome). It emulates `colorScheme`, reads the body background at first paint, checks that the toggle shows only the moon in light and only the sun in dark, clicks the toggle on the list, a Google Slides deck page, a PDF deck page and an unknown URL (404 page), and records console messages, page errors and `securitypolicyviolation` events of the site's own origin. Evidence: `.verify/evidence/<stamp>-browser-theme.json`.

## Gotchas

- The hash covers the exact text of the script in `src/index.html`, whitespace included; prettier formatting is part of it. After editing the script, rebuild and copy the hash that the `security` journey reports into both CSP lists.
- The prerendered page cannot know the theme, so the toggle is server-rendered as `aria-pressed="false"` with both icons (moon and sun) and a constant label; hydration only updates the attribute, and CSS in `src/styles.css` shows the moon in the light theme and the sun in the dark theme. Do not render different elements per theme, or hydration will mismatch.
- The Google Slides embed is third-party and keeps its own light chrome in a dark page; PDF slides are rendered white. Both are left as they are.
- `light-dark()` needs a browser from 2024 or later; older ones drop the declaration and show no colours.
- jsdom has no `matchMedia`; `src/test-setup.ts` stubs a light OS for every spec, and specs that need a dark OS stub their own.
