import { describe, expect, it, vi } from 'vitest';
import { FIXTURE_DECKS } from '../src/data/deck.fixture';
import { MAX_PDF_BYTES } from '../src/data/deck-entry';
import { purgeDecksCache, registerDeck, updateDeck, type AdminDeps, type AdminEnv } from './admin';
import type { CachePurger } from './cache-policy';
import type { DeckRow } from './decks';

const ORIGIN = 'https://deck.example';
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const PDF = new TextEncoder().encode('%PDF-1.7\nbody');
const EXISTING = FIXTURE_DECKS[0];

const ROWS: DeckRow[] = [
  {
    id: EXISTING.id,
    slug: EXISTING.slug,
    title: EXISTING.title,
    published_at: EXISTING.publishedAt,
    source: JSON.stringify(EXISTING.source),
    description: null,
    links: null,
    recording_url: null,
  },
];

function createEnv({ failInsert = false, failUpdate = false } = {}) {
  const inserts: unknown[][] = [];
  const updates: { sql: string; values: unknown[] }[] = [];
  const puts: { key: string; size: number; contentType: string | undefined }[] = [];
  const deletes: string[] = [];
  const DB = {
    prepare: (sql: string) => ({
      run: () => Promise.resolve({ results: ROWS }),
      bind: (...values: unknown[]) => ({
        run: () => {
          if (sql.startsWith('UPDATE')) {
            if (failUpdate) {
              return Promise.reject(new Error('D1 is down'));
            }
            updates.push({ sql, values });
            return Promise.resolve({});
          }
          if (failInsert) {
            return Promise.reject(new Error('D1 is down'));
          }
          inserts.push(values);
          return Promise.resolve({});
        },
      }),
    }),
  } as unknown as D1Database;
  const FILES = {
    put: (key: string, value: Uint8Array, options?: R2PutOptions) => {
      puts.push({
        key,
        size: value.byteLength,
        contentType: (options?.httpMetadata as R2HTTPMetadata | undefined)?.contentType,
      });
      return Promise.resolve({});
    },
    delete: (key: string) => {
      deletes.push(key);
      return Promise.resolve();
    },
  } as unknown as R2Bucket;
  return { env: { DB, FILES } satisfies AdminEnv, inserts, updates, puts, deletes };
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
    const { env } = createEnv();
    const response = await registerDeck(
      new Request(`${ORIGIN}/admin/api/decks`),
      env,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(405);
  });

  it('answers 403 for a request from another origin', async () => {
    const { env, inserts } = createEnv();
    const response = await registerDeck(
      post(slidesForm(), { Origin: 'https://evil.example' }),
      env,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(403);
    expect(inserts).toEqual([]);
  });

  it('refuses a body that is not a form', async () => {
    const { env } = createEnv();
    const response = await registerDeck(
      post('{}', { 'Content-Type': 'application/json' }),
      env,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(400);
  });

  it('refuses a request that declares too much', async () => {
    const { env } = createEnv();
    const response = await registerDeck(
      post(slidesForm(), { 'Content-Length': String(MAX_PDF_BYTES * 2) }),
      env,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(413);
  });

  it('refuses a body that grows past the limit whatever it declares', async () => {
    const { env, puts } = createEnv();
    const response = await registerDeck(
      post(new Uint8Array(MAX_PDF_BYTES + 3 * 1024 * 1024), {
        'Content-Type': 'multipart/form-data; boundary=x',
      }),
      env,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(413);
    expect(puts).toEqual([]);
  });
});

describe('registerDeck validation', () => {
  it('reports every invalid field and stores nothing', async () => {
    const { env, puts, inserts } = createEnv();
    const fetcher = googleFetch();
    const response = await registerDeck(
      post(
        slidesForm({ title: ' ', slug: 'Bad Slug', publishedDate: '2026-02-30', slidesUrl: 'x' }),
      ),
      env,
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
    expect([puts, inserts]).toEqual([[], []]);
  });

  it('refuses an unknown source kind', async () => {
    const { env } = createEnv();
    const response = await registerDeck(
      post(slidesForm({ kind: 'url' })),
      env,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(400);
    expect((await errorsOf(response))[0].field).toBe('form');
  });

  it('refuses a presentation that is already listed', async () => {
    const { env, puts } = createEnv();
    const response = await registerDeck(
      post(
        slidesForm({
          slidesUrl: `https://docs.google.com/presentation/d/${(EXISTING.source as { presentationId: string }).presentationId}/edit`,
        }),
      ),
      env,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(409);
    expect((await errorsOf(response))[0].field).toBe('slidesUrl');
    expect(puts).toEqual([]);
  });
});

describe('registerDeck Google Slides', () => {
  it('stores the thumbnail of the embed page and inserts the row', async () => {
    const { env, puts, inserts } = createEnv();
    const fetcher = googleFetch();
    const response = await registerDeck(post(slidesForm()), env, ORIGIN, deps(fetcher));
    expect(response.status).toBe(201);
    const { id, path } = await response.json<{ id: string; path: string }>();
    const urlId = id.slice(-8).toLowerCase();
    expect(path).toBe(`/a-new-deck-${urlId}`);
    expect(String(fetcher.mock.calls[1][0])).toBe(
      'https://lh7-us.googleusercontent.com/docs/abc=w960',
    );
    expect(puts).toEqual([
      { key: `thumbnails/${urlId}.png`, size: PNG.byteLength, contentType: 'image/png' },
    ]);
    expect(inserts).toEqual([
      [
        id,
        urlId,
        'a-new-deck',
        'A new deck',
        '2026-12-01T00:00:00+09:00',
        '{"kind":"google-slides","presentationId":"newpresentation1"}',
      ],
    ]);
  });

  it('refuses a preview image that Google does not host', async () => {
    const { env, puts, inserts } = createEnv();
    const response = await registerDeck(
      post(slidesForm()),
      env,
      ORIGIN,
      deps(googleFetch('https://evil.example/image=w1200-h630-p')),
    );
    expect(response.status).toBe(502);
    expect((await errorsOf(response))[0].field).toBe('slidesUrl');
    expect([puts, inserts]).toEqual([[], []]);
  });

  it('does not follow a redirect of the preview image', async () => {
    const { env, puts, inserts } = createEnv();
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
    const response = await registerDeck(post(slidesForm()), env, ORIGIN, deps(fetcher));
    expect(response.status).toBe(502);
    expect((await errorsOf(response))[0].field).toBe('slidesUrl');
    expect([puts, inserts]).toEqual([[], []]);
  });

  it('reports a presentation without a preview image', async () => {
    const { env, inserts } = createEnv();
    const response = await registerDeck(
      post(slidesForm()),
      env,
      ORIGIN,
      deps(vi.fn(() => Promise.resolve(new Response('<html></html>')))),
    );
    expect(response.status).toBe(502);
    expect(inserts).toEqual([]);
  });

  it('reports an unreachable Google', async () => {
    const { env } = createEnv();
    const response = await registerDeck(
      post(slidesForm()),
      env,
      ORIGIN,
      deps(vi.fn(() => Promise.reject(new Error('offline')))),
    );
    expect(response.status).toBe(502);
  });

  it('removes the thumbnail when the insert fails', async () => {
    const { env, puts, deletes } = createEnv({ failInsert: true });
    const response = await registerDeck(post(slidesForm()), env, ORIGIN, deps(googleFetch()));
    expect(response.status).toBe(500);
    expect((await errorsOf(response))[0].field).toBe('form');
    expect(deletes).toEqual(puts.map((put) => put.key));
    expect(deletes).toHaveLength(1);
  });
});

describe('registerDeck PDF', () => {
  it('stores the PDF and the thumbnail under names derived from the slug and the id', async () => {
    const { env, puts, inserts } = createEnv();
    const fetcher = googleFetch();
    const response = await registerDeck(post(pdfForm()), env, ORIGIN, deps(fetcher));
    expect(response.status).toBe(201);
    const { id } = await response.json<{ id: string }>();
    const stem = `a-new-deck-${id.slice(-8).toLowerCase()}`;
    expect(puts).toEqual([
      { key: `pdf/${stem}.pdf`, size: PDF.byteLength, contentType: 'application/pdf' },
      { key: `pdf/${stem}.png`, size: PNG.byteLength, contentType: 'image/png' },
    ]);
    expect(inserts[0][5]).toBe(JSON.stringify({ kind: 'pdf', file: `${stem}.pdf` }));
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('refuses a file that is not a PDF', async () => {
    const { env, puts } = createEnv();
    const response = await registerDeck(
      post(pdfForm({ pdf: new TextEncoder().encode('<html>'), thumbnail: PNG })),
      env,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(400);
    expect((await errorsOf(response))[0]).toMatchObject({
      field: 'pdf',
      message: 'The file is not a PDF.',
    });
    expect(puts).toEqual([]);
  });

  it('refuses a request without a PDF', async () => {
    const { env } = createEnv();
    const response = await registerDeck(
      post(pdfForm({ thumbnail: PNG })),
      env,
      ORIGIN,
      deps(googleFetch()),
    );
    expect((await errorsOf(response))[0].field).toBe('pdf');
  });

  it('refuses a thumbnail that is not a PNG', async () => {
    const { env, puts } = createEnv();
    const response = await registerDeck(
      post(pdfForm({ pdf: PDF, thumbnail: new TextEncoder().encode('GIF89a') })),
      env,
      ORIGIN,
      deps(googleFetch()),
    );
    expect(response.status).toBe(400);
    expect(puts).toEqual([]);
  });

  it('removes both files when the insert fails', async () => {
    const { env, puts, deletes } = createEnv({ failInsert: true });
    const response = await registerDeck(post(pdfForm()), env, ORIGIN, deps(googleFetch()));
    expect(response.status).toBe(500);
    expect(deletes).toEqual(puts.map((put) => put.key));
    expect(deletes).toHaveLength(2);
  });
});

describe('registerDeck cache purge', () => {
  it.each([
    ['a Google Slides deck', slidesForm],
    ['a PDF deck', pdfForm],
  ])('purges the decks tag once after saving %s', async (_label, form) => {
    const { env, inserts } = createEnv();
    const purgeCache = purger();
    const response = await registerDeck(post(form()), env, ORIGIN, deps(googleFetch(), purgeCache));
    expect(response.status).toBe(201);
    expect(inserts).toHaveLength(1);
    expect(purgeCache.mock.calls).toEqual([[['decks']]]);
    expect(await response.json()).toMatchObject({ cachePurged: true });
  });

  it.each([
    ['the insert fails', { failInsert: true }, slidesForm()],
    ['a field is invalid', {}, slidesForm({ slug: 'Bad Slug' })],
  ])('does not purge when %s', async (_label, options, form) => {
    const { env } = createEnv(options);
    const purgeCache = purger();
    const response = await registerDeck(post(form), env, ORIGIN, deps(googleFetch(), purgeCache));
    expect(response.status).not.toBe(201);
    expect(purgeCache).not.toHaveBeenCalled();
  });

  it('keeps the deck and reports a failed purge', async () => {
    const { env, inserts } = createEnv();
    const errors = [{ code: 1015, message: 'rate limited' }];
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await registerDeck(
      post(slidesForm()),
      env,
      ORIGIN,
      deps(googleFetch(), purger({ success: false, errors })),
    );
    expect(response.status).toBe(201);
    expect(inserts).toHaveLength(1);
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
    const { env, updates } = createEnv();
    const purgeCache = purger();
    const response = await updateDeck(
      new Request(`${ORIGIN}/admin/api/decks/${EXISTING.id}`, {
        method: 'POST',
        headers: { Origin: ORIGIN },
      }),
      env,
      ORIGIN,
      EXISTING.id,
      { purgeCache },
    );
    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('PUT');
    expect(updates).toEqual([]);
    expect(purgeCache).not.toHaveBeenCalled();
  });

  it('answers 403 for a request from another origin or without an origin', async () => {
    const { env, updates } = createEnv();
    const purgeCache = purger();
    for (const headers of [{ Origin: 'https://evil.example' }, {}] as Record<string, string>[]) {
      const response = await updateDeck(
        new Request(`${ORIGIN}/admin/api/decks/${EXISTING.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json', ...headers },
          body: JSON.stringify(validPayload()),
        }),
        env,
        ORIGIN,
        EXISTING.id,
        { purgeCache },
      );
      expect(response.status).toBe(403);
    }
    expect(updates).toEqual([]);
    expect(purgeCache).not.toHaveBeenCalled();
  });

  it('refuses a non-JSON body or invalid JSON', async () => {
    const { env } = createEnv();
    const purgeCache = purger();
    const nonJson = await updateDeck(
      put('title=x', { headers: { 'Content-Type': 'text/plain' } }),
      env,
      ORIGIN,
      EXISTING.id,
      { purgeCache },
    );
    expect(nonJson.status).toBe(400);

    const malformed = await updateDeck(put('{not-json'), env, ORIGIN, EXISTING.id, { purgeCache });
    expect(malformed.status).toBe(400);
    expect(purgeCache).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown deck id without updating or purging', async () => {
    const { env, updates } = createEnv();
    const purgeCache = purger();
    const response = await updateDeck(
      put(JSON.stringify(validPayload()), { id: '01M28FQ3C0TXES7SP9ZZZZZZZZ' }),
      env,
      ORIGIN,
      '01M28FQ3C0TXES7SP9ZZZZZZZZ',
      { purgeCache },
    );
    expect(response.status).toBe(404);
    expect(updates).toEqual([]);
    expect(purgeCache).not.toHaveBeenCalled();
  });

  it('reports validation errors for title, date and links (https only, no empty strings) and updates nothing', async () => {
    const { env, updates } = createEnv();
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
      env,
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
    expect(updates).toEqual([]);
    expect(purgeCache).not.toHaveBeenCalled();
  });

  it('updates D1 with trimmed values and JSON links, keeps immutable fields, and purges the decks tag', async () => {
    const { env, updates } = createEnv();
    const purgeCache = purger();
    const response = await updateDeck(
      put(JSON.stringify(validPayload())),
      env,
      ORIGIN,
      EXISTING.id,
      { purgeCache },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      id: EXISTING.id,
      path: '/renamed-deck-mh6w7ey1',
      cachePurged: true,
    });
    expect(updates).toEqual([
      {
        sql: 'UPDATE decks SET slug = ?, title = ?, published_at = ?, description = ?, links = ?, recording_url = ? WHERE id = ?',
        values: [
          'renamed-deck',
          'Updated title',
          '2026-10-01T00:00:00+09:00',
          'Line one\nLine two',
          JSON.stringify([{ title: 'Repository', url: 'https://github.com/lacolaco' }]),
          'https://www.youtube.com/watch?v=abc&t=20',
          EXISTING.id,
        ],
      },
    ]);
    expect(purgeCache.mock.calls).toEqual([[['decks']]]);
  });

  it('stores NULL when description, links and recording are empty', async () => {
    const { env, updates } = createEnv();
    const purgeCache = purger();
    const response = await updateDeck(
      put(JSON.stringify(validPayload({ description: '  \n ', links: [], recording: ' ' }))),
      env,
      ORIGIN,
      EXISTING.id,
      { purgeCache },
    );
    expect(response.status).toBe(200);
    expect(updates[0].values).toEqual([
      'renamed-deck',
      'Updated title',
      '2026-10-01T00:00:00+09:00',
      null,
      null,
      null,
      EXISTING.id,
    ]);
  });

  it('refuses a recording that is not a YouTube URL and updates nothing', async () => {
    const { env, updates } = createEnv();
    const response = await updateDeck(
      put(JSON.stringify(validPayload({ recording: 'https://vimeo.com/1' }))),
      env,
      ORIGIN,
      EXISTING.id,
      { purgeCache: purger() },
    );
    expect(response.status).toBe(400);
    expect((await errorsOf(response)).map((error) => error.field)).toEqual(['recording']);
    expect(updates).toEqual([]);
  });

  it('reports cachePurged false when the purge fails after saving', async () => {
    const { env, updates } = createEnv();
    const errors = [{ code: 1015, message: 'rate limited' }];
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await updateDeck(
      put(JSON.stringify(validPayload())),
      env,
      ORIGIN,
      EXISTING.id,
      { purgeCache: purger({ success: false, errors }) },
    );
    expect(response.status).toBe(200);
    expect(updates).toHaveLength(1);
    expect(await response.json()).toMatchObject({ cachePurged: false });
    expect(logged).toHaveBeenCalledWith(expect.any(String), errors);
    logged.mockRestore();
  });

  it('answers 500 and does not purge when D1 update fails', async () => {
    const { env } = createEnv({ failUpdate: true });
    const purgeCache = purger();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await updateDeck(
      put(JSON.stringify(validPayload())),
      env,
      ORIGIN,
      EXISTING.id,
      { purgeCache },
    );
    expect(response.status).toBe(500);
    expect(purgeCache).not.toHaveBeenCalled();
    logged.mockRestore();
  });
});
