import { describe, expect, it } from 'vitest';
import worker, { type Env } from './index';
import { SECURITY_HEADERS } from './security-headers';

const PAGE = '<!doctype html><title>Page not found</title>';

function createEnv(): { env: Env; requested: string[] } {
  const requested: string[] = [];
  const ASSETS = {
    fetch(input: Request | string | URL) {
      requested.push(new URL(input instanceof Request ? input.url : input).pathname);
      return Promise.resolve(new Response(PAGE, { headers: { 'Content-Type': 'text/html' } }));
    },
  } as unknown as Fetcher;
  return { env: { ASSETS }, requested };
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
