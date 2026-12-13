# Not found

A URL that matches no page answers 404 with a page in the site's look: the site header, a link back to the deck list, `noindex`, no canonical link, and the same security headers as every other response.

## Sub-features

- `notfound-page` `/no-such-page`, a nested path (`/a/b/c`), a deck-like slug (`/no-such-deck-zzzzzzzz`) and a path with a query string answer 404 `text/html`. The page has the site name in a header link to `/`, a link to `/` in `main`, a title that is neither the site name nor a deck title, one `robots` meta with `noindex`, and no `link rel="canonical"`.
- `notfound-security` the 404 page carries the list page's five security headers, and the CSP lists every inline script of the page.
- `notfound-cache` the 404 response carries the list page's `Cache-Control` (`public, max-age=0, must-revalidate`) and is tagged `decks` for Workers Cache like the list (`features/cache.md`), set by the Worker; the page has no `og:` tag.
- `notfound-methods` `HEAD` answers 404 without a body; `POST` still answers 405; a real deck still answers 200; an old-style deck URL still redirects 308.
- `notfound-client` in the browser, client-side navigation to an unknown path or to an unknown deck slug shows the same page, and leaving it removes `noindex`. Arriving from a deck page leaves no `og:*`, `article:*` or `twitter:*` tag.

## How to get to it (user POV)

- Type an unknown path into the address bar, or follow a broken link.

## Driving it with control.mjs and Chrome DevTools MCP

- **HTTP.** Run `C http --feature notfound`.
- **Browser.** Open `/a/b/c` directly and list the console messages: only the document's own 404 status appears, no `Content Security Policy` message. Click the header link and the list link (both go to `/`). From a deck page, navigate client-side to an unknown path (for example `history.pushState` plus a `popstate` event) and check the heading and that `meta[name=robots]` disappears after going back to `/`. Screenshot at 1280 px and 375 px.

## Gotchas

- `src/app/routes/app.routes.ts` has a `404` route and a `**` route (client-side only) for the same component. The Worker renders `/404` through Angular with the decks (server render, not prerender, because the page needs the `DECKS` transfer state to hydrate) and returns it with status 404. A request for `/404` itself reaches the same render; the page carries `noindex` and is not in the sitemap.
- An unknown `:deckSlugId` does not match the deck route (`canMatch` in `app.routes.ts`), so the client router shows the not-found page for it too.
- Rebuild (`pnpm run build`), `stop` and `launch` after changing the page or the Worker: the Worker bundle and the page are build outputs.
