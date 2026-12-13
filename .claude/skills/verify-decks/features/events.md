# Site events

The browser reports what a visitor did to `POST /api/events`; the Worker stores each report as a data point in the Analytics Engine dataset `decks_lacolaco_net_events` (binding `EVENTS`). No cookie and no visitor identifier is involved.

## Sub-features

- `events-page-view` a `page_view` is reported for the first page and after every client navigation that changes the page path, with that path (no query, no fragment).
- `events-pdf-download` a `pdf_download` is reported when the `Download PDF` link of a PDF deck page is activated, with the deck page path.
- `events-guard` the Worker stores a report only when it comes from a page of the site (`Origin` equals the site origin) and names a known event with a site path; it answers 403, 400 or 405 otherwise. A body over 1024 bytes is refused without being read to the end.

## How to get to it (user POV)

- Open `/`, choose a PDF deck card, choose `Download PDF`.

## Driving it with control.mjs and a browser

- **HTTP.** Run `C http --feature events`. Against `localhost` it also posts one accepted `page_view` (204); against the live site it posts only refused reports, so the live dataset holds visitors' events alone.
- **Browser.** With request logging on, load `/`, click a PDF deck card and click `Download PDF`. Three `POST /api/events` requests answer 204 with the bodies `{"name":"page_view","path":"/"}`, `{"name":"page_view","path":"/<deck>"}` and `{"name":"pdf_download","path":"/<deck>"}`; the console has no CSP violation.
- **Stored data.** Query the dataset with the Analytics Engine SQL API: `blob1` is the event name, `blob2` the path, `index1` the event name; count with `SUM(_sample_interval)`.

## Gotchas

- A browser check against the live site writes real events; keep such runs to the minimum and note them.
- Requests that match a static asset never reach the Worker; `/api/events` has no asset, so it does.
- Crawlers that do not run JavaScript report nothing.
- A visit to an unknown URL reports a `page_view` with that path on purpose (it shows which missing URLs are requested); a forged request can add made-up paths too. Aggregations that want deck pages only filter by the known paths.
- The shape of a report is `SiteEvent` in `src/data/site-event/site-event.ts`, shared by the browser and the Worker; a new event name is added there.
