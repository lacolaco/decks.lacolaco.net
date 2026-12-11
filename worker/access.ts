// Verifies the Cloudflare Access token the edge adds to every request behind Access. Access at the edge is the first gate;
// checking the token here keeps the admin routes closed even if the Access application is missing or its path rule is wrong.

export interface AccessConfig {
  /** The Access team domain as an origin, such as `https://team.cloudflareaccess.com`. It is the `iss` of every token. */
  issuer: string;
  /** The `aud` tag of the Access application. */
  audience: string;
}

interface Jwk {
  kid: string;
  kty: string;
  n: string;
  e: string;
}

interface JwtPayload {
  iss?: unknown;
  aud?: unknown;
  exp?: unknown;
  nbf?: unknown;
}

type Segments = [header: string, payload: string, signature: string];

interface ParsedToken {
  kid: string;
  payload: JwtPayload;
  /** The signed bytes: the encoded header and payload joined by a dot. */
  signingInput: string;
  encodedSignature: string;
}

interface CachedKeys {
  fetchedAt: number;
  keys: Jwk[];
}

const SIGNATURE_ALGORITHM = 'RSASSA-PKCS1-v1_5';
const IMPORT_ALGORITHM = { name: SIGNATURE_ALGORITHM, hash: 'SHA-256' };

// The signing keys rotate every few weeks; a token with an unknown key id is the sign of a rotation, so the keys are read again at most once a minute.
const KEYS_MIN_REFRESH_MS = 60_000;
const KEYS_MAX_AGE_MS = 60 * 60_000;

const keyCache = new Map<string, CachedKeys>();
// An issuer whose keys were never fetched has an infinite age, so its keys are read.
const NO_KEYS: CachedKeys = { fetchedAt: -Infinity, keys: [] };

function assertOk(response: Response): void {
  if (!response.ok) {
    throw new Error(`Access certs request failed: ${response.status}`);
  }
}

async function requestCerts(issuer: string): Promise<Response> {
  const response = await fetch(`${issuer}/cdn-cgi/access/certs`);
  assertOk(response);
  return response;
}

async function fetchKeys(issuer: string, now: number): Promise<void> {
  const response = await requestCerts(issuer);
  const { keys } = await response.json<{ keys: Jwk[] }>();
  keyCache.set(issuer, { fetchedAt: now, keys });
}

function cachedKeys(issuer: string): CachedKeys {
  return keyCache.get(issuer) ?? NO_KEYS;
}

function byKid(keys: readonly Jwk[], kid: string): Jwk | undefined {
  return keys.find((key) => key.kid === kid);
}

function needsRefresh({ fetchedAt, keys }: CachedKeys, kid: string, now: number): boolean {
  const age = now - fetchedAt;
  return age >= KEYS_MIN_REFRESH_MS && !(byKid(keys, kid) && age < KEYS_MAX_AGE_MS);
}

async function refreshStaleKeys(issuer: string, kid: string, now: number): Promise<void> {
  if (needsRefresh(cachedKeys(issuer), kid, now)) {
    await fetchKeys(issuer, now);
  }
}

async function findKey(issuer: string, kid: string, now: number): Promise<Jwk | undefined> {
  await refreshStaleKeys(issuer, kid, now);
  return byKid(cachedKeys(issuer).keys, kid);
}

function decodeBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function assertObject(value: unknown): asserts value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    throw new Error('A token segment is not a JSON object.');
  }
}

function decodeJson(segment: string): Record<string, unknown> {
  const value: unknown = JSON.parse(new TextDecoder().decode(decodeBase64Url(segment)));
  assertObject(value);
  return value;
}

/** Forgets the cached signing keys. For tests. */
export function clearAccessKeyCache(): void {
  keyCache.clear();
}

function assertThreeParts(parts: string[] | undefined): asserts parts is Segments {
  if (parts?.length !== 3) {
    throw new Error('A token has three dot-separated parts.');
  }
}

function assertRs256(alg: unknown, kid: unknown): asserts kid is string {
  if (alg !== 'RS256' || typeof kid !== 'string') {
    throw new Error('A token is signed with RS256 and names its key.');
  }
}

function splitToken(token: string | null): Segments {
  const parts = token?.split('.');
  assertThreeParts(parts);
  return parts;
}

function headerKid(segment: string): string {
  const { alg, kid } = decodeJson(segment);
  assertRs256(alg, kid);
  return kid;
}

function parseSegments([encodedHeader, encodedPayload, encodedSignature]: Segments): ParsedToken {
  return {
    kid: headerKid(encodedHeader),
    payload: decodeJson(encodedPayload),
    signingInput: `${encodedHeader}.${encodedPayload}`,
    encodedSignature,
  };
}

function parseToken(token: string | null): ParsedToken {
  return parseSegments(splitToken(token));
}

function importVerifyKey(jwk: Jwk): Promise<CryptoKey> {
  return crypto.subtle.importKey('jwk', jwk as JsonWebKey, IMPORT_ALGORITHM, false, ['verify']);
}

async function verifySignature(
  jwk: Jwk,
  signingInput: string,
  encodedSignature: string,
): Promise<boolean> {
  const key = await importVerifyKey(jwk);
  const signed = new TextEncoder().encode(signingInput);
  return crypto.subtle.verify(SIGNATURE_ALGORITHM, key, decodeBase64Url(encodedSignature), signed);
}

function assertKnownKey(jwk: Jwk | undefined): asserts jwk is Jwk {
  if (jwk === undefined) {
    throw new Error('The token is signed with an unknown key.');
  }
}

function assertSignatureValid(valid: boolean): void {
  if (!valid) {
    throw new Error('The token signature does not match.');
  }
}

async function assertSignature(
  { kid, signingInput, encodedSignature }: ParsedToken,
  config: AccessConfig,
  now: number,
): Promise<void> {
  const jwk = await findKey(config.issuer, kid, now);
  assertKnownKey(jwk);
  const valid = await verifySignature(jwk, signingInput, encodedSignature);
  assertSignatureValid(valid);
}

function hasAudience(aud: unknown, audience: string): boolean {
  const audiences: unknown[] = Array.isArray(aud) ? aud : [aud];
  return audiences.includes(audience);
}

function isNotBefore(nbf: unknown, seconds: number): boolean {
  return nbf === undefined || (typeof nbf === 'number' && nbf <= seconds);
}

function isUnexpired(exp: unknown, nbf: unknown, seconds: number): boolean {
  return typeof exp === 'number' && exp > seconds && isNotBefore(nbf, seconds);
}

function hasValidClaims(
  { payload: { iss, aud, exp, nbf } }: ParsedToken,
  config: AccessConfig,
  now: number,
): boolean {
  return (
    iss === config.issuer && hasAudience(aud, config.audience) && isUnexpired(exp, nbf, now / 1000)
  );
}

function assertClaims(parsed: ParsedToken, config: AccessConfig, now: number): void {
  if (!hasValidClaims(parsed, config, now)) {
    throw new Error('The token claims do not match the Access application.');
  }
}

async function assertValidToken(
  token: string | null,
  config: AccessConfig,
  now: number,
): Promise<void> {
  const parsed = parseToken(token);
  await assertSignature(parsed, config, now);
  assertClaims(parsed, config, now);
}

/**
 * Whether `token` is a valid Access token for `config`: an RS256 signature by one of the team's keys,
 * the application's `aud`, the team's `iss`, and a time window that contains `now` (milliseconds).
 * An unreachable certs endpoint rejects the token like any other failure.
 */
export async function verifyAccessToken(
  token: string | null,
  config: AccessConfig,
  now: number = Date.now(),
): Promise<boolean> {
  try {
    await assertValidToken(token, config, now);
    return true;
  } catch {
    return false;
  }
}
