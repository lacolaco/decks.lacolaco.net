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

interface JwtHeader {
  alg?: unknown;
  kid?: unknown;
}

interface JwtPayload {
  iss?: unknown;
  aud?: unknown;
  exp?: unknown;
  nbf?: unknown;
}

// The signing keys rotate every few weeks; a token with an unknown key id is the sign of a rotation, so the keys are read again at most once a minute.
const KEYS_MIN_REFRESH_MS = 60_000;
const KEYS_MAX_AGE_MS = 60 * 60_000;

const keyCache = new Map<string, { fetchedAt: number; keys: Jwk[] }>();

async function fetchKeys(issuer: string, now: number): Promise<Jwk[]> {
  const response = await fetch(`${issuer}/cdn-cgi/access/certs`);
  if (!response.ok) {
    throw new Error(`Access certs request failed: ${response.status}`);
  }
  const { keys } = await response.json<{ keys: Jwk[] }>();
  keyCache.set(issuer, { fetchedAt: now, keys });
  return keys;
}

async function findKey(issuer: string, kid: string, now: number): Promise<Jwk | undefined> {
  const cached = keyCache.get(issuer);
  const age = cached ? now - cached.fetchedAt : Infinity;
  const known = cached?.keys.find((key) => key.kid === kid);
  if (known && age < KEYS_MAX_AGE_MS) {
    return known;
  }
  if (age < KEYS_MIN_REFRESH_MS) {
    return known;
  }
  return (await fetchKeys(issuer, now)).find((key) => key.kid === kid);
}

function decodeBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function decodeJson(segment: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(decodeBase64Url(segment)));
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Forgets the cached signing keys. For tests. */
export function clearAccessKeyCache(): void {
  keyCache.clear();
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
  const parts = token?.split('.');
  if (parts?.length !== 3) {
    return false;
  }
  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header: JwtHeader | null = decodeJson(encodedHeader);
  const payload: JwtPayload | null = decodeJson(encodedPayload);
  if (!header || !payload || header.alg !== 'RS256' || typeof header.kid !== 'string') {
    return false;
  }
  try {
    const jwk = await findKey(config.issuer, header.kid, now);
    if (!jwk) {
      return false;
    }
    const key = await crypto.subtle.importKey(
      'jwk',
      jwk as JsonWebKey,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const signed = new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`);
    const signatureValid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      decodeBase64Url(encodedSignature),
      signed,
    );
    if (!signatureValid) {
      return false;
    }
  } catch {
    return false;
  }
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  const seconds = now / 1000;
  return (
    payload.iss === config.issuer &&
    audiences.includes(config.audience) &&
    typeof payload.exp === 'number' &&
    payload.exp > seconds &&
    (payload.nbf === undefined || (typeof payload.nbf === 'number' && payload.nbf <= seconds))
  );
}
