import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Deck } from '../../src/data/deck/deck';
import { FIXTURE_DECKS } from '../../src/data/deck/deck.fixture';
import { MAX_PDF_BYTES } from '../../src/data/deck-entry/deck-entry';
import { purgeDecksCache, registerDeck, updateDeck, type AdminDeps } from './admin';
import type { CachePurger } from '../headers/cache-policy';
import { deckStore, type DeckStore } from '../storage/deck-store';
import { refuseWrites, storedObjects, useTestStorage } from '../storage/test-storage';

const ORIGIN = 'https://decks.example';
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const PDF = new TextEncoder().encode('%PDF-1.7\nbody');
// A deck of the seeded rows (migrations/0002_seed_decks.sql).
const EXISTING = FIXTURE_DECKS[0];

const storage = useTestStorage();
let store: DeckStore;
let seeded: Deck[];

beforeEach(async () => {
  store = deckStore(storage);
  seeded = await store.readAll();
});

/** The decks registered by the test. */
async function addedDecks(): Promise<Deck[]> {
  const decks = await store.readAll();
  return decks.filter((deck) => !seeded.some((seed) => seed.id === deck.id));
}

async function storedDeck(id: string): Promise<Deck | undefined> {
  return (await store.readAll()).find((deck) => deck.id === id);
}

/** Asserts that neither D1 nor R2 holds anything the test registered. */
async function expectNothingStored(): Promise<void> {
  expect(await addedDecks()).toEqual([]);
  expect(await storedObjects(storage.FILES)).toEqual([]);
}

const slidesForm = (overrides: Record<string, string> = {}) => {
  const form = new FormData();
  for (const [name, value] of Object.entries({
    title: 'A new deck',
    slug: 'a-new-deck',
    publishedDate: '2026-12-01',
    kind: 'google-slides',
    slidesUrl: 'https://docs.google.com/presentation/d/newpresentation1/edit',
    ...overrides,
  })) {
    form.set(name, value);
  }
  return form;
};

const pdfForm = (
  files: { pdf?: Uint8Array; thumbnail?: Uint8Array } = { pdf: PDF, thumbnail: PNG },
) => {
  const form = slidesForm({ kind: 'pdf', slidesUrl: '' });
  if (files.pdf) {
    form.set(
      'pdf',
      new File([files.pdf as BlobPart], 'client-name.pdf', { type: 'application/pdf' }),
    );
  }
  if (files.thumbnail) {
    form.set('thumbnail', new File([files.thumbnail as BlobPart], 'x.png', { type: 'image/png' }));
  }
  return form;
};

const post = (body: BodyInit, headers: Record<string, string> = {}) =>
  new Request(`${ORIGIN}/admin/api/decks`, {
    method: 'POST',
    body,
    headers: { Origin: ORIGIN, ...headers },
  });

/** Answers the embed page with an `og:image` and the image with a PNG. */
function googleFetch(ogImage = 'https://lh7-us.googleusercontent.com/docs/abc=w1200-h630-p') {
  return vi.fn((input: string | URL) => {
    const url = String(input);
    if (url.startsWith('https://docs.google.com/presentation/d/')) {
      return Promise.resolve(
        new Response(`<html><meta property="og:image" content="${ogImage}"></html>`),
      );
    }
    return Promise.resolve(new Response(PNG, { headers: { 'Content-Type': 'image/png' } }));
  });
}

/** A Workers Cache purge that reports `result`. */
function purger(result: CachePurgeResult = { success: true, errors: [] }) {
  return vi.fn<CachePurger>(() => Promise.resolve(result));
}

const deps = (fetch: AdminDeps['fetch'], purgeCache = purger()): AdminDeps => ({
  fetch,
  purgeCache,
});

async function errorsOf(response: Response) {
  return (await response.json<{ errors: { field: string; message: string }[] }>()).errors;
}

describe('registerDeck request checks', () => {
  it('answers 405 for GET', async () => {
    const response = await registerDeck(
      new Request(`${ORIGIN}/admin/api/decks`),
      store,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(405);
  });

  it('answers 403 for a request from another origin', async () => {
    const response = await registerDeck(
      post(slidesForm(), { Origin: 'https://evil.example' }),
      store,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(403);
    await expectNothingStored();
  });

  it('refuses a body that is not a form', async () => {
    const response = await registerDeck(
      post('{}', { 'Content-Type': 'application/json' }),
      store,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(400);
  });

  it('refuses a request that declares too much', async () => {
    const response = await registerDeck(
      post(slidesForm(), { 'Content-Length': String(MAX_PDF_BYTES * 2) }),
      store,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(413);
  });

  it('refuses a body that grows past the limit whatever it declares', async () => {
    const response = await registerDeck(
      post(new Uint8Array(MAX_PDF_BYTES + 3 * 1024 * 1024), {
        'Content-Type': 'multipart/form-data; boundary=x',
      }),
      store,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(413);
    await expectNothingStored();
  });
});

describe('registerDeck validation', () => {
  it('reports every invalid field and stores nothing', async () => {
    const fetcher = googleFetch();
    const response = await registerDeck(
      post(
        slidesForm({ title: ' ', slug: 'Bad Slug', publishedDate: '2026-02-30', slidesUrl: 'x' }),
      ),
      store,
      ORIGIN,
      deps(fetcher),
    );
    expect(response.status).toBe(400);
    expect((await errorsOf(response)).map((error) => error.field).sort()).toEqual([
      'publishedDate',
      'slidesUrl',
      'slug',
      'title',
    ]);
    expect(fetcher).not.toHaveBeenCalled();
    await expectNothingStored();
  });

  it('refuses an unknown source kind', async () => {
    const response = await registerDeck(
      post(slidesForm({ kind: 'url' })),
      store,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(400);
    expect((await errorsOf(response))[0].field).toBe('form');
  });

  it('refuses a presentation that is already listed', async () => {
    const response = await registerDeck(
      post(
        slidesForm({
          slidesUrl: `https://docs.google.com/presentation/d/${(EXISTING.source as { presentationId: string }).presentationId}/edit`,
        }),
      ),
      store,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(409);
    expect((await errorsOf(response))[0].field).toBe('slidesUrl');
    await expectNothingStored();
  });
});

describe('registerDeck Google Slides', () => {
  it('stores the thumbnail of the embed page and inserts the row', async () => {
    const fetcher = googleFetch();
    const response = await registerDeck(post(slidesForm()), store, ORIGIN, deps(fetcher));
    expect(response.status).toBe(201);
    const { id, path } = await response.json<{ id: string; path: string }>();
    const urlId = id.slice(-8).toLowerCase();
    expect(path).toBe(`/a-new-deck-${urlId}`);
    expect(String(fetcher.mock.calls[1][0])).toBe(
      'https://lh7-us.googleusercontent.com/docs/abc=w960',
    );
    expect(await storedObjects(storage.FILES)).toEqual([
      { key: `thumbnails/${urlId}.png`, size: PNG.byteLength, contentType: 'image/png' },
    ]);
    expect(await addedDecks()).toEqual([
      {
        id,
        slug: 'a-new-deck',
        title: 'A new deck',
        publishedAt: '2026-12-01T00:00:00+09:00',
        source: { kind: 'google-slides', presentationId: 'newpresentation1' },
      },
    ]);
  });

  it('refuses a preview image that Google does not host', async () => {
    const response = await registerDeck(
      post(slidesForm()),
      store,
      ORIGIN,
      deps(googleFetch('https://evil.example/image=w1200-h630-p')),
    );
    expect(response.status).toBe(502);
    expect((await errorsOf(response))[0].field).toBe('slidesUrl');
    await expectNothingStored();
  });

  it('does not follow a redirect of the preview image', async () => {
    // Like the platform: a redirect is followed to its target unless the caller asked for `manual`.
    const fetcher = vi.fn((input: string | URL, init?: RequestInit) => {
      if (String(input).startsWith('https://docs.google.com/')) {
        return googleFetch()(input);
      }
      return Promise.resolve(
        init?.redirect === 'manual'
          ? new Response(null, { status: 302, headers: { Location: 'http://169.254.169.254/' } })
          : new Response(PNG, { headers: { 'Content-Type': 'image/png' } }),
      );
    });
    const response = await registerDeck(post(slidesForm()), store, ORIGIN, deps(fetcher));
    expect(response.status).toBe(502);
    expect((await errorsOf(response))[0].field).toBe('slidesUrl');
    await expectNothingStored();
  });

  it('reports a presentation without a preview image', async () => {
    const response = await registerDeck(
      post(slidesForm()),
      store,
      ORIGIN,
      deps(vi.fn(() => Promise.resolve(new Response('<html></html>')))),
    );
    expect(response.status).toBe(502);
    await expectNothingStored();
  });

  it('reports an unreachable Google', async () => {
    const response = await registerDeck(
      post(slidesForm()),
      store,
      ORIGIN,
      deps(vi.fn(() => Promise.reject(new Error('offline')))),
    );
    expect(response.status).toBe(502);
  });

  it('removes the thumbnail when the insert fails', async () => {
    await refuseWrites(storage.DB, 'INSERT');
    const response = await registerDeck(post(slidesForm()), store, ORIGIN, deps(googleFetch()));
    expect(response.status).toBe(500);
    expect((await errorsOf(response))[0].field).toBe('form');
    await expectNothingStored();
  });
});

describe('registerDeck PDF', () => {
  it('stores the PDF and the thumbnail under names derived from the slug and the id', async () => {
    const fetcher = googleFetch();
    const response = await registerDeck(post(pdfForm()), store, ORIGIN, deps(fetcher));
    expect(response.status).toBe(201);
    const { id } = await response.json<{ id: string }>();
    const stem = `a-new-deck-${id.slice(-8).toLowerCase()}`;
    expect(await storedObjects(storage.FILES)).toEqual([
      { key: `pdf/${stem}.pdf`, size: PDF.byteLength, contentType: 'application/pdf' },
      { key: `pdf/${stem}.png`, size: PNG.byteLength, contentType: 'image/png' },
    ]);
    expect((await storedDeck(id))?.source).toEqual({ kind: 'pdf', file: `${stem}.pdf` });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('refuses a file that is not a PDF', async () => {
    const response = await registerDeck(
      post(pdfForm({ pdf: new TextEncoder().encode('<html>'), thumbnail: PNG })),
      store,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(400);
    expect((await errorsOf(response))[0]).toMatchObject({
      field: 'pdf',
      message: 'The file is not a PDF.',
    });
    await expectNothingStored();
  });

  it('refuses a request without a PDF', async () => {
    const response = await registerDeck(
      post(pdfForm({ thumbnail: PNG })),
      store,
      ORIGIN,
      deps(googleFetch()),
    );
    expect((await errorsOf(response))[0].field).toBe('pdf');
  });

  it('refuses a thumbnail that is not a PNG', async () => {
    const response = await registerDeck(
      post(pdfForm({ pdf: PDF, thumbnail: new TextEncoder().encode('GIF89a') })),
      store,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(400);
    await expectNothingStored();
  });

  it('removes both files when the insert fails', async () => {
    await refuseWrites(storage.DB, 'INSERT');
    const response = await registerDeck(post(pdfForm()), store, ORIGIN, deps(googleFetch()));
    expect(response.status).toBe(500);
    await expectNothingStored();
  });
});

describe('registerDeck cache purge', () => {
  it.each([
    ['a Google Slides deck', slidesForm],
    ['a PDF deck', pdfForm],
  ])('purges the decks tag once after saving %s', async (_label, form) => {
    const purgeCache = purger();
    const response = await registerDeck(
      post(form()),
      store,
      ORIGIN,
      deps(googleFetch(), purgeCache),
    );
    expect(response.status).toBe(201);
    expect(await addedDecks()).toHaveLength(1);
    expect(purgeCache.mock.calls).toEqual([[['decks']]]);
    expect(await response.json()).toMatchObject({ cachePurged: true });
  });

  it.each([
    ['the insert fails', true, slidesForm()],
    ['a field is invalid', false, slidesForm({ slug: 'Bad Slug' })],
  ])('does not purge when %s', async (_label, failInsert, form) => {
    if (failInsert) {
      await refuseWrites(storage.DB, 'INSERT');
    }
    const purgeCache = purger();
    const response = await registerDeck(post(form), store, ORIGIN, deps(googleFetch(), purgeCache));
    expect(response.status).not.toBe(201);
    expect(purgeCache).not.toHaveBeenCalled();
  });

  it('keeps the deck and reports a failed purge', async () => {
    const errors = [{ code: 1015, message: 'rate limited' }];
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await registerDeck(
      post(slidesForm()),
      store,
      ORIGIN,
      deps(googleFetch(), purger({ success: false, errors })),
    );
    expect(response.status).toBe(201);
    expect(await addedDecks()).toHaveLength(1);
    const body = await response.json<{ path: string; cachePurged: boolean }>();
    expect(body.cachePurged).toBe(false);
    expect(body.path).toMatch(/^\/a-new-deck-[0-9a-z]{8}$/);
    expect(logged).toHaveBeenCalledWith(expect.any(String), errors);
    logged.mockRestore();
  });
});

describe('purgeDecksCache', () => {
  const purgeRequest = (init: RequestInit = { method: 'POST', headers: { Origin: ORIGIN } }) =>
    new Request(`${ORIGIN}/admin/api/cache/purge`, init);

  it('purges the decks tag and answers 200', async () => {
    const purgeCache = purger();
    const response = await purgeDecksCache(purgeRequest(), ORIGIN, purgeCache);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ purged: true });
    expect(purgeCache.mock.calls).toEqual([[['decks']]]);
  });

  it('answers 502 with the errors of a failed purge', async () => {
    const errors = [{ code: 1015, message: 'rate limited' }];
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await purgeDecksCache(
      purgeRequest(),
      ORIGIN,
      purger({ success: false, errors }),
    );
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ purged: false, errors });
    logged.mockRestore();
  });

  it.each([
    [
      'a request from another origin',
      { method: 'POST', headers: { Origin: 'https://evil.example' } },
      403,
    ],
    ['a request without an origin', { method: 'POST' }, 403],
    ['GET', { method: 'GET', headers: { Origin: ORIGIN } }, 405],
  ])('refuses %s without purging', async (_label, init, status) => {
    const purgeCache = purger();
    const response = await purgeDecksCache(purgeRequest(init), ORIGIN, purgeCache);
    expect(response.status).toBe(status);
    expect(purgeCache).not.toHaveBeenCalled();
  });
});

describe('updateDeck', () => {
  const validPayload = (overrides: Record<string, unknown> = {}) => ({
    title: ' Updated title ',
    slug: 'renamed-deck',
    publishedDate: '2026-10-01',
    description: ' Line one\nLine two ',
    links: [{ title: ' Repository ', url: ' https://github.com/lacolaco ' }],
    recording: ' https://www.youtube.com/watch?v=abc&t=20 ',
    ...overrides,
  });

  const put = (
    body: BodyInit,
    {
      id = EXISTING.id,
      method = 'PUT',
      headers = {},
    }: { id?: string; method?: string; headers?: Record<string, string> } = {},
  ) =>
    new Request(`${ORIGIN}/admin/api/decks/${id}`, {
      method,
      body,
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers },
    });

  it('answers 405 for methods other than PUT', async () => {
    const purgeCache = purger();
    const response = await updateDeck(
      new Request(`${ORIGIN}/admin/api/decks/${EXISTING.id}`, {
        method: 'POST',
        headers: { Origin: ORIGIN },
      }),
      store,
      ORIGIN,
      EXISTING.id,
      { purgeCache },
    );
    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('PUT');
    expect(await store.readAll()).toEqual(seeded);
    expect(purgeCache).not.toHaveBeenCalled();
  });

  it('answers 403 for a request from another origin or without an origin', async () => {
    const purgeCache = purger();
    for (const headers of [{ Origin: 'https://evil.example' }, {}] as Record<string, string>[]) {
      const response = await updateDeck(
        new Request(`${ORIGIN}/admin/api/decks/${EXISTING.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify(validPayload()),
        }),
        store,
        ORIGIN,
        EXISTING.id,
        { purgeCache },
      );
      expect(response.status).toBe(403);
    }
    expect(await store.readAll()).toEqual(seeded);
    expect(purgeCache).not.toHaveBeenCalled();
  });

  it('refuses a non-JSON body or invalid JSON', async () => {
    const purgeCache = purger();
    const nonJson = await updateDeck(
      put('title=x', { headers: { 'Content-Type': 'text/plain' } }),
      store,
      ORIGIN,
      EXISTING.id,
      { purgeCache },
    );
    expect(nonJson.status).toBe(400);

    const malformed = await updateDeck(put('{not-json'), store, ORIGIN, EXISTING.id, {
      purgeCache,
    });
    expect(malformed.status).toBe(400);
    expect(purgeCache).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown deck id without updating or purging', async () => {
    const purgeCache = purger();
    const response = await updateDeck(
      put(JSON.stringify(validPayload()), { id: '01M28FQ3C0TXES7SP9ZZZZZZZZ' }),
      store,
      ORIGIN,
      '01M28FQ3C0TXES7SP9ZZZZZZZZ',
      { purgeCache },
    );
    expect(response.status).toBe(404);
    expect(await store.readAll()).toEqual(seeded);
    expect(purgeCache).not.toHaveBeenCalled();
  });

  it('reports validation errors for title, date and links (https only, no empty strings) and updates nothing', async () => {
    const purgeCache = purger();
    const response = await updateDeck(
      put(
        JSON.stringify(
          validPayload({
            title: ' ',
            slug: 'Bad Slug',
            publishedDate: '2026-02-30',
            links: [
              { title: ' ', url: 'http://example.com/' },
              { title: 'OK', url: 'not-a-url' },
            ],
          }),
        ),
      ),
      store,
      ORIGIN,
      EXISTING.id,
      { purgeCache },
    );
    expect(response.status).toBe(400);
    const errors = await errorsOf(response);
    expect(errors.map((error) => error.field)).toEqual([
      'title',
      'slug',
      'publishedDate',
      'links.0.title',
      'links.0.url',
      'links.1.url',
    ]);
    expect(await store.readAll()).toEqual(seeded);
    expect(purgeCache).not.toHaveBeenCalled();
  });

  it('updates D1 with trimmed values and JSON links, keeps immutable fields, purges the decks tag and answers the stored deck', async () => {
    const purgeCache = purger();
    const response = await updateDeck(
      put(JSON.stringify(validPayload())),
      store,
      ORIGIN,
      EXISTING.id,
      { purgeCache },
    );
    expect(response.status).toBe(200);
    const stored = await storedDeck(EXISTING.id);
    expect(await response.json()).toEqual({
      id: EXISTING.id,
      path: '/renamed-deck-mh6w7ey1',
      deck: stored,
      cachePurged: true,
    });
    expect(stored).toEqual({
      id: EXISTING.id,
      slug: 'renamed-deck',
      title: 'Updated title',
      publishedAt: '2026-10-01T00:00:00+09:00',
      source: EXISTING.source,
      description: 'Line one\nLine two',
      links: [{ title: 'Repository', url: 'https://github.com/lacolaco' }],
      recording: 'https://www.youtube.com/watch?v=abc&t=20',
    });
    expect(purgeCache.mock.calls).toEqual([[['decks']]]);
  });

  it('stores NULL when description, links and recording are empty', async () => {
    const purgeCache = purger();
    const response = await updateDeck(
      put(JSON.stringify(validPayload({ description: '  \n ', links: [], recording: ' ' }))),
      store,
      ORIGIN,
      EXISTING.id,
      { purgeCache },
    );
    expect(response.status).toBe(200);
    const stored = await storedDeck(EXISTING.id);
    expect(stored).toEqual({
      id: EXISTING.id,
      slug: 'renamed-deck',
      title: 'Updated title',
      publishedAt: '2026-10-01T00:00:00+09:00',
      source: EXISTING.source,
    });
    expect((await response.json<{ deck: Deck }>()).deck).toEqual(stored);
  });

  it('refuses a recording that is not a YouTube URL and updates nothing', async () => {
    const response = await updateDeck(
      put(JSON.stringify(validPayload({ recording: 'https://vimeo.com/1' }))),
      store,
      ORIGIN,
      EXISTING.id,
      { purgeCache: purger() },
    );
    expect(response.status).toBe(400);
    expect((await errorsOf(response)).map((error) => error.field)).toEqual(['recording']);
    expect(await store.readAll()).toEqual(seeded);
  });

  it('reports cachePurged false when the purge fails after saving', async () => {
    const errors = [{ code: 1015, message: 'rate limited' }];
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await updateDeck(
      put(JSON.stringify(validPayload())),
      store,
      ORIGIN,
      EXISTING.id,
      { purgeCache: purger({ success: false, errors }) },
    );
    expect(response.status).toBe(200);
    expect((await storedDeck(EXISTING.id))?.slug).toBe('renamed-deck');
    expect(await response.json()).toMatchObject({ cachePurged: false });
    expect(logged).toHaveBeenCalledWith(expect.any(String), errors);
    logged.mockRestore();
  });

  it('answers 500 and does not purge when D1 update fails', async () => {
    await refuseWrites(storage.DB, 'UPDATE');
    const purgeCache = purger();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await updateDeck(
      put(JSON.stringify(validPayload())),
      store,
      ORIGIN,
      EXISTING.id,
      { purgeCache },
    );
    expect(response.status).toBe(500);
    expect(purgeCache).not.toHaveBeenCalled();
    logged.mockRestore();
  });
});
