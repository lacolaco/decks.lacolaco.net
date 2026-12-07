import { describe, expect, it } from 'vitest';
import worker, { type Env } from './index';
import { SECURITY_HEADERS } from './security-headers';

const PAGE = '<!doctype html><title>Page not found</title>';

function createEnv(): {
  env: Env;
  requested: string[];
  recorded: AnalyticsEngineDataPoint[];
} {
  const requested: string[] = [];
  const recorded: AnalyticsEngineDataPoint[] = [];
  const EVENTS: AnalyticsEngineDataset = {
    writeDataPoint(point) {
      if (point) {
        recorded.push(point);
      }
    },
  };
  const ASSETS = {
    fetch(input: Request | string | URL) {
      requested.push(new URL(input instanceof Request ? input.url : input).pathname);
      return Promise.resolve(new Response(PAGE, { headers: { 'Content-Type': 'text/html' } }));
    },
  } as unknown as Fetcher;
  return { env: { ASSETS, EVENTS }, requested, recorded };
}

describe('worker not found', () => {
  it.each(['/no-such-page', '/a/b/c', '/no-such-deck-zzzzzzzz', '/no-such-page?x=1'])(
    'answers %s with the prerendered page and status 404',
    async (path) => {
      const { env, requested } = createEnv();
      const response = await worker.fetch(new Request(`https://deck.example${path}`), env);
      expect(response.status).toBe(404);
      expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
      expect(response.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
        expect(response.headers.get(name)).toBe(value);
      }
      expect(await response.text()).toBe(PAGE);
      expect(requested).toEqual(['/404']);
    },
  );

  it('answers HEAD with 404 and no body', async () => {
    const { env } = createEnv();
    const response = await worker.fetch(
      new Request('https://deck.example/no-such-page', { method: 'HEAD' }),
      env,
    );
    expect(response.status).toBe(404);
    expect(await response.text()).toBe('');
  });

  it('keeps answering 405 for other methods without reading assets', async () => {
    const { env, requested } = createEnv();
    const response = await worker.fetch(
      new Request('https://deck.example/no-such-page', { method: 'POST' }),
      env,
    );
    expect(response.status).toBe(405);
    expect(requested).toEqual([]);
  });
});

describe('worker site events', () => {
  const post = (body: string, origin = 'https://deck.example') =>
    new Request('https://deck.example/api/events', {
      method: 'POST',
      headers: { Origin: origin },
      body,
    });

  it('records an event reported by a page of the site', async () => {
    const { env, recorded, requested } = createEnv();
    const response = await worker.fetch(
      post('{"name":"pdf_download","path":"/deck-abcdefgh"}'),
      env,
    );
    expect(response.status).toBe(204);
    expect(recorded).toEqual([
      { indexes: ['pdf_download'], blobs: ['pdf_download', '/deck-abcdefgh'] },
    ]);
    expect(requested).toEqual([]);
  });

  it('rejects another origin, an unknown event and other methods without recording', async () => {
    const { env, recorded } = createEnv();
    const body = '{"name":"page_view","path":"/"}';
    expect((await worker.fetch(post(body, 'https://evil.example'), env)).status).toBe(403);
    expect((await worker.fetch(post('{"name":"x","path":"/"}'), env)).status).toBe(400);
    const oversized = post(JSON.stringify({ name: 'page_view', path: '/', pad: 'a'.repeat(2000) }));
    expect((await worker.fetch(oversized, env)).status).toBe(400);
    expect((await worker.fetch(new Request('https://deck.example/api/events'), env)).status).toBe(
      405,
    );
    expect(recorded).toEqual([]);
  });
});
