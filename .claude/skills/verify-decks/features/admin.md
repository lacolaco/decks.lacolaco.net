# Deck registration (admin)

The owner adds a deck from `/admin` with no agent session and no redeploy. Cloudflare Access is the first gate; the Worker verifies the Access token (`Cf-Access-Jwt-Assertion`: RS256 signature against the team's `/cdn-cgi/access/certs` keys, `aud`, `iss`, `exp`) for everything under `/admin` and answers 403 without a valid one.

## Sub-features

- `admin-guard` `/admin` and `/admin/api/*` answer 403 (`Cache-Control: private, no-store`) without a valid token: missing, malformed, wrong audience, expired, signed with an unlisted key.
- `admin-page` with a valid token `/admin` is the form (title, slug, published date, Google Slides URL or PDF file), `noindex` in the header and the page, not in the sitemap, not linked from any page.
- `admin-register` `POST /admin/api/decks` (multipart) checks the origin (403), the body size (413), every field (400 with `{errors:[{field,message}]}`) and duplicates (409), stores the files in R2, then inserts the row and purges the `decks` tag from Workers Cache (201 `{id, path, cachePurged}`). A failed insert deletes the stored files and purges nothing. A failed purge still answers 201, with `cachePurged: false`, and the page then says the deck is saved but public pages may show the old list until the cache is purged.
- `admin-purge` `POST /admin/api/cache/purge` (same token and origin checks; 405 for another method) purges the `decks` tag and answers 200 `{purged: true}`, or 502 `{purged: false, errors}`. It has no UI.
- `admin-visible` the new deck is on the list, has its page, redirect, sitemap and feed entry and its thumbnail and PDF immediately, with no restart.

## How to get to it (user POV)

- Open `/admin` (Access asks the owner to sign in), fill the form, choose `Add deck`; the result shows a link to the new deck.

- Locally: open the `adminUrl` that `launch` and `doctor` print. The proxy behind it stands in for Access, so the form works there as it does for the signed-in owner; a deck added this way stays in the local D1 until `assets.mjs remove-deck <url id>`.

- To purge by hand (after a failed purge, or after removing a deck from D1): open `/admin` signed in, then run in the devtools console `fetch('/admin/api/cache/purge', { method: 'POST' }).then((r) => r.json())`. The browser sends the Access cookie and the page's origin. Purges share the account's rate limit (Free plan: about 5 per minute).

## Driving it with control.mjs and a browser

- **HTTP.** `C http --feature admin`. Against a local instance it gets tokens from the test issuer that `launch` starts (`.verify/instance.json` holds its URL), checks the 403 cases, registers a Google Slides deck and a PDF deck, checks `cachePurged: true` and list/page/sitemap/feed/redirect/thumbnail/PDF, removes both with `assets.mjs remove-deck`, and calls the purge API (403 from another origin, 405 for GET, 200). Against any other base it checks only that a visitor without a session gets 302 or 403 on `/admin`, the decks API and the purge API, and sees nothing of the page; it registers and purges nothing.
- **Browser.** `node .claude/skills/verify-decks/browser-admin.mjs [--shots <dir>]` fills the real form for a PDF deck at 375px and 1280px, light and dark: empty-submit errors with `aria-invalid`/`aria-describedby` and focus on the first invalid field, the result link, the reset, no horizontal scroll, no console error or CSP violation. It removes the decks it adds.

## Gotchas

- The Google Slides case fetches the embed page's `og:image` from Google over the real network (not stubbed), so it needs network access. The journey reuses an existing deck's presentation id with a synthetic `resourcekey` so the source is not a duplicate.
- The issuer override is `DECKS_LOCAL_ACCESS_ISSUER`, read by `cloudflare.config.ts`; production never sets it, and the Worker has no bypass.
- Never run the journey or the browser script against the live site: they write.
- Locally there is no Workers Cache, so `cachePurged` is always `true` and a stale page cannot be reproduced; the purge itself shows only on a deployed Worker.
- The PDF limit is 20 MiB, the thumbnail 2 MiB; the stored file names derive from the slug and the url id, never from the uploaded name.
