# Brand

The site is called `lacolaco://decks` wherever a name shows, and carries the owner's icon in the tab, bookmarks and home-screen shortcut. The hostname `decks.lacolaco.net` stays in URLs.

## Sub-features

- `brand-name` the list page `h1`, the header link of a deck page, the Atom feed `<title>` and the feed `<link title>` of both pages read `lacolaco://decks`. The constant is `SITE_NAME` in `src/data/deck/deck.ts`; `src/index.html` holds the literal for the feed link.
- `brand-links` the list page and a deck page link `/favicon.ico` (`rel="icon"`), `/apple-touch-icon.png` and `/manifest.webmanifest`.
- `brand-icons` `/favicon.ico` answers 200 with an icon content type and is not the Angular default (MD5 `05bcfe9a02b93e1c5a5da14bfda8c41f`); `/apple-touch-icon.png` and every icon the manifest lists answer 200 `image/png`; `/manifest.webmanifest` answers 200 with a manifest content type, names the site and lists 192 and 512 px icons.
- `brand-delivery` the icon files and the manifest respond with `Cache-Control: public, max-age=86400`, and the CSP carries `manifest-src 'self'`.

## How to get to it (user POV)

- Open `/` and read the tab title, the heading and the favicon; add the page to the home screen.

## Driving it with control.mjs and Chrome DevTools MCP

- **HTTP.** Run `C http --feature brand`.
- **Browser.** Open the list page, list the console messages (none mentions `Content Security Policy`) and the network requests (the manifest and icons answer 200). Screenshot the header.

## Gotchas

- The icon files in `public/` are generated from the owner's icon: crop the 836 px source to 816 px (removes its 10 px black frame), resize with `sips -z`, and wrap 32 and 48 px PNGs into `favicon.ico`. `apple-touch-icon.png` (180 px) is opaque, because iOS fills transparency with black.
- The CSP needs `manifest-src 'self'`: the manifest falls back to `default-src 'none'` otherwise.
- `public/_headers` gives the icon files and the manifest `Cache-Control: public, max-age=86400`, like thumbnails.
