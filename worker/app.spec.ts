import { createHash } from 'node:crypto';
import { runtimeCachePurger } from './headers/cache-policy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FIXTURE_DECKS } from '../src/data/deck/deck.fixture';
import { clearAccessKeyCache } from './access/access';
import { certsBody, generateKeyPair, signToken } from './access/access-test-issuer';
import { createWorker, type Env, type RenderPage } from './app';
import { deckStore } from './storage/deck-store';
import type { FileCache } from './public-route/files';
import { SECURITY_HEADERS } from './headers/security-headers';
import { useTestStorage } from './storage/test-storage';

// A deck of the seeded rows (migrations/0002_seed_decks.sql).
const DECK_PATH = '/why-write-tests-mh6w7ey1';
const ISSUER = 'https://team.example.cloudflareaccess.com';
const AUDIENCE = 'aud-tag';
const PDF_BODY = new TextEncoder().encode('0123456789');
const PNG_BODY = new Uint8Array([1, 2, 3]);

/** The ETag R2 gives an object put in one part: the MD5 of its bytes. */
const etagOf = (body: Uint8Array) => `"${createHash('md5').update(body).digest('hex')}"`;

const storage = useTestStorage();
/** The number of decks in D1 before the test. */
let seededDecks: number;

beforeEach(async () => {
  seededDecks = (await deckStore(storage).readAll()).length;
});

interface FileFixture {
  body: Uint8Array;
  contentType: string;
}

/** The Worker's environment on the local D1 and R2, with `files` put in R2; it records the D1 queries and R2 reads. */
async function createEnv(files: Record<string, FileFixture> = {}) {
  for (const [key, { body, contentType }] of Object.entries(files)) {
    await storage.FILES.put(key, body, { httpMetadata: { contentType } });
  }
  const recorded: AnalyticsEngineDataPoint[] = [];
  const queries: string[] = [];
  const fileReads: string[] = [];
  const EVENTS: AnalyticsEngineDataset = {
    writeDataPoint(point) {
      if (point) {
        recorded.push(point);
      }
    },
  };
  const DB = new Proxy(storage.DB, {
    get: (target, property) =>
      property === 'prepare'
        ? (query: string) => {
            queries.push(query);
            return target.prepare(query);
          }
        : (Reflect.get(target, property) as unknown),
  });
  const FILES = new Proxy(storage.FILES, {
    get: (target, property) =>
      property === 'get'
        ? (key: string, options?: R2GetOptions) => {
            fileReads.push(key);
            return target.get(key, options);
          }
        : (Reflect.get(target, property) as unknown),
  });
  return {
    env: { EVENTS, DB, FILES, ACCESS_ISSUER: ISSUER, ACCESS_AUD: AUDIENCE } satisfies Env,
    recorded,
    queries,
    fileReads,
  };
}

function createRender() {
  const calls: { url: string; method: string; decks: number }[] = [];
  const render: RenderPage = (request, context) => {
    calls.push({ url: request.url, method: request.method, decks: context.decks.length });
    return Promise.resolve(
      new Response(`<!doctype html><title>rendered ${new URL(request.url).pathname}</title>`, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      }),
    );
  };
  return { render, calls };
}

/**
 * An edge cache that answers `Range` and `If-None-Match` from the stored file and marks a hit with `CF-Cache-Status`,
 * as Cloudflare's `cache.match` does (Miniflare's emulation of it, `miniflare/dist/src/workers/cache/cache.worker.js`).
 */
function createCache() {
  const stored = new Map<string, { status: number; headers: Headers; body: ArrayBuffer }>();
  const cache: FileCache = {
    async put(key, response) {
      stored.set(key as string, {
        status: response.status,
        headers: new Headers(response.headers),
        body: await response.arrayBuffer(),
      });
    },
    match(key, options) {
      const lookup = key as Request;
      const entry = stored.get(lookup.url);
      if (!entry || (lookup.method !== 'GET' && !options?.ignoreMethod)) {
        return Promise.resolve(undefined);
      }
      const headers = new Headers(entry.headers);
      headers.set('CF-Cache-Status', 'HIT');
      if (lookup.headers.get('If-None-Match') === headers.get('ETag')) {
        return Promise.resolve(new Response(null, { status: 304, headers }));
      }
      const range = /^bytes=(\d+)-(\d+)$/.exec(lookup.headers.get('Range') ?? '');
      if (range) {
        const [start, end] = [Number(range[1]), Number(range[2])];
        headers.set('Content-Range', `bytes ${start}-${end}/${entry.body.byteLength}`);
        headers.set('Content-Length', String(end - start + 1));
        return Promise.resolve(
          new Response(entry.body.slice(start, end + 1), { status: 206, headers }),
        );
      }
      return Promise.resolve(new Response(entry.body, { status: entry.status, headers }));
    },
  };
  return { cache, stored, deps: { fetch, cache } };
}

/** A request context whose `waitUntil` work the test can wait for. */
function createContext() {
  const pending: Promise<unknown>[] = [];
  return {
    ctx: { waitUntil: (promise: Promise<unknown>) => pending.push(promise) },
    settled: () => Promise.all(pending),
  };
}

const { ctx } = createContext();

const request = (path: string, init?: RequestInit) =>
  new Request(`https://decks.example${path}`, init);

describe('worker not found', () => {
  it.each(['/no-such-page', '/a/b/c', '/no-such-page?x=1'])(
    'answers %s with the not-found page rendered with the decks and status 404',
    async (path) => {
      const { env } = await createEnv();
      const { render, calls } = createRender();
      const response = await createWorker(render).fetch(request(path), env, ctx);
      expect(response.status).toBe(404);
      expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
      expect(response.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
        expect(response.headers.get(name)).toBe(value);
      }
      expect(await response.text()).toContain('rendered /404');
      expect(calls).toEqual([
        { url: 'https://decks.example/404', method: 'GET', decks: seededDecks },
      ]);
    },
  );

  it('answers HEAD with 404 and no body', async () => {
    const { env } = await createEnv();
    const response = await createWorker(createRender().render).fetch(
      request('/no-such-page', { method: 'HEAD' }),
      env,
      ctx,
    );
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('');
  });

  it('answers 405 for other methods without reading D1', async () => {
    const { env, queries } = await createEnv();
    const response = await createWorker(createRender().render).fetch(
      request('/no-such-page', { method: 'POST' }),
      env,
      ctx,
    );
    expect(response.status).toBe(405);
    expect(queries).toEqual([]);
  });
});

describe('worker pages', () => {
  it.each(['/', DECK_PATH])(
    'renders %s with the decks of D1 and the page headers',
    async (path) => {
      const { env, queries } = await createEnv();
      const { render, calls } = createRender();
      const response = await createWorker(render).fetch(request(path), env, ctx);
      expect(response.status).toBe(200);
      expect(await response.text()).toContain('rendered');
      expect(response.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
        expect(response.headers.get(name)).toBe(value);
      }
      expect(calls).toEqual([
        { url: `https://decks.example${path}`, method: 'GET', decks: seededDecks },
      ]);
      expect(queries).toHaveLength(1);
    },
  );

  it('renders a HEAD request as GET and answers without a body', async () => {
    const { env } = await createEnv();
    const { render, calls } = createRender();
    const response = await createWorker(render).fetch(request('/', { method: 'HEAD' }), env, ctx);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('');
    expect(calls[0].method).toBe('GET');
  });

  it('answers a revisit that holds the same HTML with 304, and never the not-found page', async () => {
    const { env } = await createEnv();
    const { render } = createRender();
    const worker = createWorker(render);
    const etag = (await worker.fetch(request('/'), env, ctx)).headers.get('ETag');
    expect(etag).toMatch(/^W\/"[0-9a-f]{32}"$/);

    const revisit = await worker.fetch(
      request('/', { headers: { 'If-None-Match': etag ?? '' } }),
      env,
      ctx,
    );
    expect(revisit.status).toBe(304);
    expect(await revisit.text()).toBe('');

    const missing = await worker.fetch(request('/nope'), env, ctx);
    const missingAgain = await worker.fetch(
      request('/nope', { headers: { 'If-None-Match': missing.headers.get('ETag') ?? '' } }),
      env,
      ctx,
    );
    expect(missingAgain.status).toBe(404);
  });

  it('redirects /index.html to the list without reading D1', async () => {
    const { env, queries } = await createEnv();
    const { render } = createRender();
    const response = await createWorker(render).fetch(request('/index.html?x=1'), env, ctx);
    expect(response.status).toBe(307);
    expect(response.headers.get('Location')).toBe('/?x=1');
    expect(queries).toHaveLength(0);
  });

  it('answers with the not-found page when the application has no such page', async () => {
    const { env } = await createEnv();
    const { render } = createRender();
    const response = await createWorker((request, context) =>
      new URL(request.url).pathname === '/404' ? render(request, context) : Promise.resolve(null),
    ).fetch(request('/'), env, ctx);
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('rendered /404');
  });
});

describe('worker redirects', () => {
  it('redirects another spelling of a deck path with 308 to the canonical path and keeps the query', async () => {
    const { env } = await createEnv();
    const { render, calls } = createRender();
    const response = await createWorker(render).fetch(
      request('/wrong-slug-mh6w7ey1?a=1'),
      env,
      ctx,
    );
    expect(response.status).toBe(308);
    expect(response.headers.get('Location')).toBe(`${DECK_PATH}?a=1`);
    expect(calls).toEqual([]);
  });
});

describe('worker sitemap and feed', () => {
  it.each(['/sitemap.xml', '/feed.xml'])('generates %s from the rows of D1', async (path) => {
    const { env } = await createEnv();
    const response = await createWorker(createRender().render).fetch(request(path), env, ctx);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/xml');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
    expect(await response.text()).toContain(`https://decks.lacolaco.net${DECK_PATH}`);
  });
});

describe('worker files', () => {
  const files = {
    'pdf/a.pdf': { body: PDF_BODY, contentType: 'application/pdf' },
    'thumbnails/mh6w7ey1.png': { body: PNG_BODY, contentType: 'image/png' },
    'pdf/日本語.pdf': { body: new Uint8Array([1]), contentType: 'application/pdf' },
  };

  it('serves an object with its type, ETag and cache headers, without reading D1', async () => {
    const { env, queries } = await createEnv(files);
    const response = await createWorker(createRender().render, createCache().deps).fetch(
      request('/pdf/a.pdf'),
      env,
      ctx,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/pdf');
    expect(response.headers.get('ETag')).toBe(etagOf(PDF_BODY));
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=86400');
    expect(response.headers.get('Accept-Ranges')).toBe('bytes');
    expect(response.headers.get('Content-Length')).toBe('10');
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(response.headers.get(name)).toBe(value);
    }
    expect(await response.text()).toBe('0123456789');
    expect(queries).toEqual([]);
  });

  it('looks up a percent-encoded path by its decoded key', async () => {
    const { env, fileReads } = await createEnv(files);
    const response = await createWorker(createRender().render, createCache().deps).fetch(
      request(`/pdf/${encodeURIComponent('日本語.pdf')}`),
      env,
      ctx,
    );
    expect(response.status).toBe(200);
    expect(fileReads).toEqual(['pdf/日本語.pdf']);
  });

  it('answers a matching If-None-Match with 304 and no body', async () => {
    const { env } = await createEnv(files);
    const response = await createWorker(createRender().render, createCache().deps).fetch(
      request('/thumbnails/mh6w7ey1.png', { headers: { 'If-None-Match': etagOf(PNG_BODY) } }),
      env,
      ctx,
    );
    expect(response.status).toBe(304);
    expect(response.headers.get('ETag')).toBe(etagOf(PNG_BODY));
    expect(await response.text()).toBe('');
  });

  it('answers a Range request with 206 and the Content-Range of the bytes', async () => {
    const { env } = await createEnv(files);
    const response = await createWorker(createRender().render, createCache().deps).fetch(
      request('/pdf/a.pdf', { headers: { Range: 'bytes=2-4' } }),
      env,
      ctx,
    );
    expect(response.status).toBe(206);
    expect(response.headers.get('Content-Range')).toBe('bytes 2-4/10');
    expect(response.headers.get('Content-Length')).toBe('3');
    expect(await response.text()).toBe('234');
  });

  it('answers HEAD with the headers of the object and no body', async () => {
    const { env } = await createEnv(files);
    const response = await createWorker(createRender().render, createCache().deps).fetch(
      request('/pdf/a.pdf', { method: 'HEAD' }),
      env,
      ctx,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Length')).toBe('10');
    expect(await response.text()).toBe('');
  });

  it.each(['/pdf/missing.pdf', '/thumbnails/', '/pdf/%E0%A4%A'])(
    'answers %s with the not-found page and status 404',
    async (path) => {
      const { env } = await createEnv(files);
      const { render, calls } = createRender();
      const response = await createWorker(render, createCache().deps).fetch(
        request(path),
        env,
        ctx,
      );
      expect(response.status).toBe(404);
      expect(calls.map((call) => new URL(call.url).pathname)).toEqual(['/404']);
    },
  );
});

describe('worker edge cache', () => {
  const files = {
    'pdf/a.pdf': { body: PDF_BODY, contentType: 'application/pdf' },
  };
  const setup = async () => {
    const { env, fileReads } = await createEnv(files);
    const { cache, stored, deps } = createCache();
    const { ctx, settled } = createContext();
    const { render, calls } = createRender();
    const worker = createWorker(render, deps);
    const get = async (path: string, init?: RequestInit) => {
      const response = await worker.fetch(request(path, init), env, ctx);
      await settled();
      return response;
    };
    return { get, fileReads, cache, stored, calls };
  };
  const answer = async (response: Response) => ({
    status: response.status,
    headers: [...response.headers].filter(([name]) => name !== 'server-timing'),
    body: await response.text(),
  });

  it('answers a second request from the cache with the answer R2 gave the first', async () => {
    const { get, fileReads, stored } = await setup();
    const miss = await answer(await get('/pdf/a.pdf'));
    const hit = await answer(await get('/pdf/a.pdf'));
    expect(fileReads).toHaveLength(1);
    expect(miss.status).toBe(200);
    expect([hit.status, hit.body]).toEqual([miss.status, miss.body]);
    expect(hit.headers).toEqual(
      expect.arrayContaining([...miss.headers, ['cf-cache-status', 'HIT']]),
    );
    expect(stored.get('https://decks.example/pdf/a.pdf')?.headers.has('Server-Timing')).toBe(false);
  });

  it.each([
    ['a range', { headers: { Range: 'bytes=2-4' } }, 206],
    ['a matching ETag', { headers: { 'If-None-Match': etagOf(PDF_BODY) } }, 304],
    ['HEAD', { method: 'HEAD' }, 200],
  ])('answers %s on a hit as R2 answers it', async (_label, init, status) => {
    const fromR2 = await answer(await (await setup()).get('/pdf/a.pdf', init));
    const { get, fileReads } = await setup();
    await get('/pdf/a.pdf');
    const fromCache = await answer(await get('/pdf/a.pdf', init));
    expect(fileReads).toHaveLength(1);
    expect([fromCache.status, fromCache.body]).toEqual([fromR2.status, fromR2.body]);
    expect(fromCache.headers).toEqual(expect.arrayContaining(fromR2.headers));
    expect(fromCache.status).toBe(status);
  });

  it.each([
    ['a range', { headers: { Range: 'bytes=2-4' } }],
    ['a matching ETag', { headers: { 'If-None-Match': etagOf(PDF_BODY) } }],
    ['HEAD', { method: 'HEAD' }],
  ])('stores nothing from %s on a miss', async (_label, init) => {
    const { get, stored } = await setup();
    await get('/pdf/a.pdf', init);
    expect(stored.size).toBe(0);
  });

  it('answers a hit with the security headers of the running deploy', async () => {
    const { get, cache } = await setup();
    await cache.put(
      'https://decks.example/pdf/a.pdf',
      new Response('0123456789', {
        headers: { 'Content-Type': 'application/pdf', 'Content-Security-Policy': 'stale' },
      }),
    );
    const response = await get('/pdf/a.pdf');
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(response.headers.get(name)).toBe(value);
    }
  });

  it('does not cache a missing file and answers the not-found page each time', async () => {
    const { get, fileReads, stored, calls } = await setup();
    expect((await get('/pdf/missing.pdf')).status).toBe(404);
    expect((await get('/pdf/missing.pdf')).status).toBe(404);
    expect(fileReads).toHaveLength(2);
    expect(stored.size).toBe(0);
    expect(calls.map((call) => new URL(call.url).pathname)).toEqual(['/404', '/404']);
  });
});

describe('worker Server-Timing', () => {
  const files = {
    'pdf/a.pdf': { body: PDF_BODY, contentType: 'application/pdf' },
  };
  const timing = (...names: string[]) =>
    new RegExp(`^${names.map((name) => `${name};dur=\\d+\\.\\d`).join(', ')}$`);
  const fetchWith = async (path: string, init?: RequestInit) => {
    const { env } = await createEnv(files);
    return createWorker(createRender().render, createCache().deps).fetch(
      request(path, init),
      env,
      ctx,
    );
  };

  it.each(['/', DECK_PATH, '/no-such-page'])(
    'reports the D1 and render time of %s',
    async (path) => {
      const response = await fetchWith(path);
      expect(response.headers.get('Server-Timing')).toMatch(timing('db', 'render'));
    },
  );

  it('reports the times on a 304 answer', async () => {
    const { env } = await createEnv();
    const worker = createWorker(createRender().render);
    const etag = (await worker.fetch(request('/'), env, ctx)).headers.get('ETag') ?? '';
    const revisit = await worker.fetch(
      request('/', { headers: { 'If-None-Match': etag } }),
      env,
      ctx,
    );
    expect(revisit.status).toBe(304);
    expect(revisit.headers.get('Server-Timing')).toMatch(timing('db', 'render'));
  });

  it.each(['/sitemap.xml', '/feed.xml', '/mh6w7ey1'])(
    'reports only the D1 time of %s',
    async (path) => {
      const response = await fetchWith(path);
      expect(response.headers.get('Server-Timing')).toMatch(timing('db'));
    },
  );

  it.each([
    ['a whole file', {}, 200],
    ['a range', { Range: 'bytes=2-4' }, 206],
    ['a matching ETag', { 'If-None-Match': etagOf(PDF_BODY) }, 304],
  ])('reports the cache and R2 time of %s on a cache miss', async (_label, headers, status) => {
    const response = await fetchWith('/pdf/a.pdf', { headers });
    expect(response.status).toBe(status);
    expect(response.headers.get('Server-Timing')).toMatch(timing('cache', 'r2'));
  });

  it('reports only the cache time of a cache hit', async () => {
    const { env } = await createEnv(files);
    const { ctx, settled } = createContext();
    const worker = createWorker(createRender().render, createCache().deps);
    await worker.fetch(request('/pdf/a.pdf'), env, ctx);
    await settled();
    const hit = await worker.fetch(request('/pdf/a.pdf'), env, ctx);
    expect(hit.headers.get('Server-Timing')).toMatch(timing('cache'));
  });

  it('reports cache, R2, D1 and render time for a missing file', async () => {
    const response = await fetchWith('/pdf/missing.pdf');
    expect(response.status).toBe(404);
    expect(response.headers.get('Server-Timing')).toMatch(timing('cache', 'r2', 'db', 'render'));
  });

  it.each([
    ['/index.html', undefined],
    ['/', { method: 'POST' }],
    ['/api/events', { method: 'POST' }],
    ['/admin', undefined],
  ])('sends no Server-Timing for %s %o', async (path, init) => {
    const response = await fetchWith(path, init);
    expect(response.headers.get('Server-Timing')).toBeNull();
  });
});

describe('worker site events', () => {
  const post = (body: string, origin = 'https://decks.example') =>
    new Request('https://decks.example/api/events', {
      method: 'POST',
      headers: { Origin: origin },
      body,
    });
  const worker = createWorker(createRender().render);

  it('records an event reported by a page of the site', async () => {
    const { env, recorded, queries } = await createEnv();
    const response = await worker.fetch(
      post('{"name":"pdf_download","path":"/deck-abcdefgh"}'),
      env,
      ctx,
    );
    expect(response.status).toBe(204);
    expect(recorded).toEqual([
      { indexes: ['pdf_download'], blobs: ['pdf_download', '/deck-abcdefgh'] },
    ]);
    expect(queries).toEqual([]);
  });

  it('rejects another origin, an unknown event and other methods without recording', async () => {
    const { env, recorded } = await createEnv();
    const body = '{"name":"page_view","path":"/"}';
    expect((await worker.fetch(post(body, 'https://evil.example'), env, ctx)).status).toBe(403);
    expect((await worker.fetch(post('{"name":"x","path":"/"}'), env, ctx)).status).toBe(400);
    const oversized = post(JSON.stringify({ name: 'page_view', path: '/', pad: 'a'.repeat(2000) }));
    expect((await worker.fetch(oversized, env, ctx)).status).toBe(400);
    expect(
      (await worker.fetch(new Request('https://decks.example/api/events'), env, ctx)).status,
    ).toBe(405);
    expect(recorded).toEqual([]);
  });
});

describe('worker admin routes', () => {
  let privateKey: CryptoKey;
  const token = (claims: Record<string, unknown> = {}) =>
    signToken(privateKey, {
      iss: ISSUER,
      aud: [AUDIENCE],
      exp: Date.now() / 1000 + 3600,
      ...claims,
    });
  const admin = (path: string, headers: Record<string, string> = {}, method = 'GET') =>
    request(path, { method, headers });

  beforeEach(async () => {
    clearAccessKeyCache();
    const pair = await generateKeyPair();
    privateKey = pair.privateKey;
    const certs = await certsBody(pair.publicKey);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json(certs))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    '/admin',
    '/admin/',
    '/admin/decks/mh6w7ey1',
    '/admin/api/decks',
    `/admin/api/decks/${FIXTURE_DECKS[0].id}`,
    '/admin/api/cache/purge',
    '/admin/anything',
  ])('answers %s with 403 and no rendering when there is no token', async (path) => {
    const { env, queries } = await createEnv();
    const { render, calls } = createRender();
    const response = await createWorker(render).fetch(admin(path), env, ctx);
    expect(response.status).toBe(403);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(calls).toEqual([]);
    expect(queries).toEqual([]);
  });

  it.each([
    ['a token for another application', { aud: ['other'] }],
    ['an expired token', { exp: Date.now() / 1000 - 10 }],
    ['a token of another issuer', { iss: 'https://evil.example.com' }],
  ])('answers 403 for %s', async (_label, claims) => {
    const { env } = await createEnv();
    const response = await createWorker(createRender().render).fetch(
      admin('/admin', { 'Cf-Access-Jwt-Assertion': await token(claims) }),
      env,
      ctx,
    );
    expect(response.status).toBe(403);
  });

  it('answers 403 for a token that is not a token', async () => {
    const { env } = await createEnv();
    const response = await createWorker(createRender().render).fetch(
      admin('/admin/api/decks', { 'Cf-Access-Jwt-Assertion': 'x.y.z' }, 'POST'),
      env,
      ctx,
    );
    expect(response.status).toBe(403);
  });

  it('renders the page for a valid token, without caching and with noindex', async () => {
    const { env } = await createEnv();
    const { render, calls } = createRender();
    const response = await createWorker(render).fetch(
      admin('/admin', { 'Cf-Access-Jwt-Assertion': await token() }),
      env,
      ctx,
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('rendered /admin');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(response.headers.get('Server-Timing')).toBeNull();
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      expect(response.headers.get(name)).toBe(value);
    }
    expect(calls).toEqual([
      { url: 'https://decks.example/admin', method: 'GET', decks: seededDecks },
    ]);
  });

  it.each([
    ['a valid token', true],
    ['no token', false],
  ])(
    'answers the session check for %s without refusing it, never stored',
    async (label, signedIn) => {
      const { env, queries } = await createEnv();
      const headers: Record<string, string> =
        label === 'no token' ? {} : { 'Cf-Access-Jwt-Assertion': await token() };
      const response = await createWorker(createRender().render).fetch(
        admin('/admin/api/session', headers),
        env,
        ctx,
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ signedIn });
      expect(response.headers.get('Cache-Control')).toBe('private, no-store');
      expect(queries).toEqual([]);
    },
  );

  it('renders the registration page for a valid token', async () => {
    const { env } = await createEnv();
    const { render, calls } = createRender();
    const response = await createWorker(render).fetch(
      admin('/admin/decks/new', { 'Cf-Access-Jwt-Assertion': await token() }),
      env,
      ctx,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(calls).toEqual([
      { url: 'https://decks.example/admin/decks/new', method: 'GET', decks: seededDecks },
    ]);
  });

  it('renders the edit page for a known urlId and valid token, without caching and with noindex', async () => {
    const { env } = await createEnv();
    const { render, calls } = createRender();
    const response = await createWorker(render).fetch(
      admin('/admin/decks/mh6w7ey1', { 'Cf-Access-Jwt-Assertion': await token() }),
      env,
      ctx,
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('rendered /admin/decks/mh6w7ey1');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(response.headers.get('ETag')).toBeNull();
    expect(response.headers.get('Server-Timing')).toBeNull();
    expect(calls).toEqual([
      { url: 'https://decks.example/admin/decks/mh6w7ey1', method: 'GET', decks: seededDecks },
    ]);
  });

  it.each(['/admin/other', '/admin/decks/zzzzzzzz'])(
    'answers %s with the not-found page and status 404, never stored',
    async (path) => {
      const { env } = await createEnv();
      const { render, calls } = createRender();
      const response = await createWorker(render).fetch(
        admin(path, { 'Cf-Access-Jwt-Assertion': await token() }),
        env,
        ctx,
      );
      expect(response.status).toBe(404);
      expect(response.headers.get('Cache-Control')).toBe('private, no-store');
      expect(response.headers.get('Cache-Tag')).toBeNull();
      expect(calls).toEqual([
        { url: 'https://decks.example/404', method: 'GET', decks: seededDecks },
      ]);
    },
  );

  it('hands a valid PUT to the update API and purges the decks tag', async () => {
    const { env } = await createEnv();
    const purge = vi.fn(() => Promise.resolve({ success: true, errors: [] }));
    const response = await createWorker(createRender().render).fetch(
      request(`/admin/api/decks/${FIXTURE_DECKS[0].id}`, {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': await token(),
          Origin: 'https://decks.example',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: 'Updated title',
          slug: 'why-write-tests',
          publishedDate: '2026-09-12',
          description: '',
          links: [],
        }),
      }),
      env,
      { ...ctx, cache: { purge, invalidate: purge } },
    );
    expect(response.status).toBe(200);
    const stored = (await deckStore(storage).readAll()).find(
      (deck) => deck.id === FIXTURE_DECKS[0].id,
    );
    expect(await response.json()).toEqual({
      id: FIXTURE_DECKS[0].id,
      path: DECK_PATH,
      deck: stored,
      cachePurged: true,
    });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('Server-Timing')).toBeNull();
    expect(purge.mock.calls).toEqual([[{ tags: ['decks'] }]]);
  });

  it('answers 404 when updating an unknown deck id', async () => {
    const { env } = await createEnv();
    const response = await createWorker(createRender().render).fetch(
      request('/admin/api/decks/01M28FQ3C0TXES7SP9ZZZZZZZZ', {
        method: 'PUT',
        headers: {
          'Cf-Access-Jwt-Assertion': await token(),
          Origin: 'https://decks.example',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: 'Updated title',
          publishedDate: '2026-09-12',
          description: '',
          links: [],
        }),
      }),
      env,
      ctx,
    );
    expect(response.status).toBe(404);
  });

  it('hands a valid POST to the registration API', async () => {
    const { env } = await createEnv();
    const response = await createWorker(createRender().render).fetch(
      request('/admin/api/decks', {
        method: 'POST',
        headers: {
          'Cf-Access-Jwt-Assertion': await token(),
          Origin: 'https://decks.example',
        },
        body: new FormData(),
      }),
      env,
      ctx,
    );
    // It reached the API: the empty form is refused by validation, not by the gate.
    expect(response.status).toBe(400);
    expect(response.headers.get('Server-Timing')).toBeNull();
  });

  const purgeRequest = async () =>
    request('/admin/api/cache/purge', {
      method: 'POST',
      headers: { 'Cf-Access-Jwt-Assertion': await token(), Origin: 'https://decks.example' },
    });

  it('purges the decks tag from the runtime cache for a valid purge request', async () => {
    const { env } = await createEnv();
    const purge = vi.fn(() => Promise.resolve({ success: true, errors: [] }));
    const response = await createWorker(createRender().render).fetch(await purgeRequest(), env, {
      ...ctx,
      cache: { purge, invalidate: purge },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ purged: true });
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(purge.mock.calls).toEqual([[{ tags: ['decks'] }]]);
  });

  it('reports a purge as done where the runtime has no cache', async () => {
    const { env } = await createEnv();
    const response = await createWorker(createRender().render).fetch(
      await purgeRequest(),
      env,
      ctx,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ purged: true });
  });
});

describe('worker cache policy', () => {
  const decks = {
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Cloudflare-CDN-Cache-Control': 'max-age=86400',
    'Cache-Tag': 'decks',
  };
  const withoutBody = {
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Cloudflare-CDN-Cache-Control': null,
    'Cache-Tag': null,
  };
  const noStore = {
    'Cache-Control': 'no-store',
    'Cloudflare-CDN-Cache-Control': null,
    'Cache-Tag': null,
  };
  const cacheHeaders = (response: Response) => ({
    'Cache-Control': response.headers.get('Cache-Control'),
    'Cloudflare-CDN-Cache-Control': response.headers.get('Cloudflare-CDN-Cache-Control'),
    'Cache-Tag': response.headers.get('Cache-Tag'),
  });
  const fetchWith = async (path: string, init?: RequestInit) => {
    const { env } = await createEnv({
      'thumbnails/mh6w7ey1.png': { body: PNG_BODY, contentType: 'image/png' },
    });
    return createWorker(createRender().render, createCache().deps).fetch(
      request(path, init),
      env,
      ctx,
    );
  };

  it.each([
    ['the list', '/', 200],
    ['a deck page', DECK_PATH, 200],
    ['the sitemap', '/sitemap.xml', 200],
    ['the feed', '/feed.xml', 200],
    ['an unknown page', '/no-such-page', 404],
    ['a missing file', '/thumbnails/zzzzzzzz.png', 404],
    ['another spelling of a deck', '/wrong-slug-mh6w7ey1', 308],
  ])('lets Workers Cache keep %s for a day under the decks tag', async (_label, path, status) => {
    const response = await fetchWith(path);
    expect(response.status).toBe(status);
    expect(cacheHeaders(response)).toEqual(decks);
  });

  it.each([
    ['the list', '/', 200],
    ['a deck page', DECK_PATH, 200],
    ['the sitemap', '/sitemap.xml', 200],
    ['the feed', '/feed.xml', 200],
    ['an unknown page', '/no-such-page', 404],
    ['a missing file', '/thumbnails/zzzzzzzz.png', 404],
    ['another spelling of a deck', '/wrong-slug-mh6w7ey1', 308],
  ])('answers HEAD of %s with the browser header only', async (_label, path, status) => {
    const response = await fetchWith(path, { method: 'HEAD' });
    expect(response.status).toBe(status);
    expect(cacheHeaders(response)).toEqual(withoutBody);
  });

  it.each(['GET', 'HEAD'])(
    'answers a %s that holds the same page with 304 and the browser header only',
    async (method) => {
      const first = await fetchWith(DECK_PATH);
      const response = await fetchWith(DECK_PATH, {
        method,
        headers: { 'If-None-Match': first.headers.get('ETag') ?? '' },
      });
      expect(response.status).toBe(304);
      expect(cacheHeaders(response)).toEqual(withoutBody);
    },
  );

  it.each([
    ['a failed render', 500, 'GET', noStore],
    ['a failed render', 500, 'HEAD', noStore],
    ['a temporary redirect', 302, 'GET', noStore],
    ['a not-found page', 404, 'GET', decks],
    ['a not-found page', 404, 'HEAD', withoutBody],
  ])(
    'decides the headers of %s the application rendered with %i by its status (%s)',
    async (_label, status, method, expected) => {
      const { env } = await createEnv();
      const render: RenderPage = () =>
        Promise.resolve(new Response('<!doctype html><title>page</title>', { status }));
      const response = await createWorker(render, createCache().deps).fetch(
        request(DECK_PATH, { method }),
        env,
        ctx,
      );
      expect(response.status).toBe(status);
      expect(cacheHeaders(response)).toEqual(expected);
    },
  );

  it('forbids storing a range of a file the edge cache cannot satisfy', async () => {
    const { env } = await createEnv();
    const cache: FileCache = {
      match: () => Promise.resolve(new Response(null, { status: 416 })),
      put: () => Promise.resolve(),
    };
    const response = await createWorker(createRender().render, { fetch, cache }).fetch(
      request('/thumbnails/mh6w7ey1.png', { headers: { Range: 'bytes=100-200' } }),
      env,
      ctx,
    );
    expect(response.status).toBe(416);
    expect(cacheHeaders(response)).toEqual(noStore);
  });

  it('keeps the admin screen out of every cache', async () => {
    const response = await fetchWith('/admin');
    expect(response.status).toBe(403);
    expect(cacheHeaders(response)).toEqual({
      'Cache-Control': 'private, no-store',
      'Cloudflare-CDN-Cache-Control': null,
      'Cache-Tag': null,
    });
  });

  it.each([
    ['GET', undefined, 200],
    ['HEAD', { method: 'HEAD' }, 200],
    ['a matching ETag', { headers: { 'If-None-Match': etagOf(PNG_BODY) } }, 304],
    ['a range', { headers: { Range: 'bytes=0-1' } }, 206],
  ])(
    'keeps the daily lifetime of a file and leaves it untagged for %s',
    async (_label, init, status) => {
      const response = await fetchWith('/thumbnails/mh6w7ey1.png', init);
      expect(response.status).toBe(status);
      expect(cacheHeaders(response)).toEqual({
        'Cache-Control': 'public, max-age=86400',
        'Cloudflare-CDN-Cache-Control': null,
        'Cache-Tag': null,
      });
    },
  );

  it.each([
    ['POST to a page', '/', { method: 'POST' }, 405],
    ['PUT to a deck page', DECK_PATH, { method: 'PUT' }, 405],
    ['DELETE of a file', '/thumbnails/mh6w7ey1.png', { method: 'DELETE' }, 405],
    ['the redirect of /index.html', '/index.html', undefined, 307],
    ['HEAD of the redirect of /index.html', '/index.html', { method: 'HEAD' }, 307],
    ['GET of the events API', '/api/events', undefined, 405],
    [
      'an event report',
      '/api/events',
      {
        method: 'POST',
        headers: { Origin: 'https://decks.example' },
        body: '{"name":"page_view","path":"/"}',
      },
      204,
    ],
  ])('forbids storing %s', async (_label, path, init, status) => {
    const response = await fetchWith(path, init);
    expect(response.status).toBe(status);
    expect(cacheHeaders(response)).toEqual(noStore);
  });
});

describe('runtime cache purge', () => {
  it('reports a purge the runtime rejects as a failed purge', async () => {
    const purge = runtimeCachePurger({
      purge: () => Promise.reject(new Error('unreachable')),
    } as unknown as CacheContext);
    expect(await purge(['decks'])).toEqual({
      success: false,
      errors: [{ code: 0, message: 'Error: unreachable' }],
    });
  });
});
