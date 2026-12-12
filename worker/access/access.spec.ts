import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAccessKeyCache, verifyAccessToken } from './access';
import {
  certsBody,
  encodeSegment as encode,
  generateKeyPair,
  signToken as sign,
} from './access-test-issuer';

const ISSUER = 'https://team.example.cloudflareaccess.com';
const AUDIENCE = 'aud-tag';
const NOW = Date.parse('2026-12-07T00:00:00Z');
const CONFIG = { issuer: ISSUER, audience: AUDIENCE };

const claims = (overrides: Record<string, unknown> = {}) => ({
  iss: ISSUER,
  aud: [AUDIENCE],
  exp: NOW / 1000 + 3600,
  ...overrides,
});

describe('verifyAccessToken', () => {
  let pair: CryptoKeyPair;
  let certsRequests: string[];

  beforeEach(async () => {
    clearAccessKeyCache();
    pair = await generateKeyPair();
    const certs = await certsBody(pair.publicKey);
    certsRequests = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        certsRequests.push(url);
        return Promise.resolve(Response.json(certs));
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('accepts a valid token and reads the keys from the issuer', async () => {
    const token = await sign(pair.privateKey, claims());
    expect(await verifyAccessToken(token, CONFIG, NOW)).toBe(true);
    expect(certsRequests).toEqual([`${ISSUER}/cdn-cgi/access/certs`]);
  });

  it('reuses the keys for the next token', async () => {
    const token = await sign(pair.privateKey, claims());
    await verifyAccessToken(token, CONFIG, NOW);
    await verifyAccessToken(token, CONFIG, NOW + 1000);
    expect(certsRequests).toHaveLength(1);
  });

  it('accepts an audience that is a plain string', async () => {
    const token = await sign(pair.privateKey, claims({ aud: AUDIENCE }));
    expect(await verifyAccessToken(token, CONFIG, NOW)).toBe(true);
  });

  it('rejects a missing token', async () => {
    expect(await verifyAccessToken(null, CONFIG, NOW)).toBe(false);
    expect(await verifyAccessToken('', CONFIG, NOW)).toBe(false);
    expect(await verifyAccessToken('a.b', CONFIG, NOW)).toBe(false);
  });

  it('rejects a token with another audience', async () => {
    const token = await sign(pair.privateKey, claims({ aud: ['other'] }));
    expect(await verifyAccessToken(token, CONFIG, NOW)).toBe(false);
  });

  it('rejects a token from another issuer', async () => {
    const token = await sign(pair.privateKey, claims({ iss: 'https://evil.example.com' }));
    expect(await verifyAccessToken(token, CONFIG, NOW)).toBe(false);
  });

  it('rejects an expired token', async () => {
    const token = await sign(pair.privateKey, claims({ exp: NOW / 1000 - 1 }));
    expect(await verifyAccessToken(token, CONFIG, NOW)).toBe(false);
  });

  it('rejects a token without an expiry', async () => {
    const token = await sign(pair.privateKey, { iss: ISSUER, aud: [AUDIENCE] });
    expect(await verifyAccessToken(token, CONFIG, NOW)).toBe(false);
  });

  it('rejects a token that is not valid yet', async () => {
    const token = await sign(pair.privateKey, claims({ nbf: NOW / 1000 + 60 }));
    expect(await verifyAccessToken(token, CONFIG, NOW)).toBe(false);
  });

  it('rejects a token signed with another key', async () => {
    const other = await generateKeyPair();
    const token = await sign(other.privateKey, claims());
    expect(await verifyAccessToken(token, CONFIG, NOW)).toBe(false);
  });

  it('rejects a token whose payload was changed after signing', async () => {
    const token = await sign(pair.privateKey, claims({ aud: ['other'] }));
    const [header, , signature] = token.split('.');
    const forged = `${header}.${encode(claims())}.${signature}`;
    expect(await verifyAccessToken(forged, CONFIG, NOW)).toBe(false);
  });

  it('rejects another algorithm', async () => {
    const token = await sign(pair.privateKey, claims(), { alg: 'none', kid: 'key-1' });
    expect(await verifyAccessToken(token, CONFIG, NOW)).toBe(false);
  });

  it('rejects an unknown key id and reads the keys again at most once a minute', async () => {
    const token = await sign(pair.privateKey, claims(), { alg: 'RS256', kid: 'unknown' });
    expect(await verifyAccessToken(token, CONFIG, NOW)).toBe(false);
    expect(await verifyAccessToken(token, CONFIG, NOW + 1000)).toBe(false);
    expect(certsRequests).toHaveLength(1);
    expect(await verifyAccessToken(token, CONFIG, NOW + 61_000)).toBe(false);
    expect(certsRequests).toHaveLength(2);
  });

  it('rejects the token when the certs endpoint fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 500 }))),
    );
    const token = await sign(pair.privateKey, claims());
    expect(await verifyAccessToken(token, CONFIG, NOW)).toBe(false);
  });
});
