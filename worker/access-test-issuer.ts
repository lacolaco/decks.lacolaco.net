// A stand-in for the Access team domain in unit tests: it signs tokens with a generated key and serves the matching certs.

type Encodable = object | Uint8Array;

const KEY_PARAMS: RsaHashedKeyGenParams = {
  name: 'RSASSA-PKCS1-v1_5',
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
  hash: 'SHA-256',
};

const toBytes = (value: Encodable): Uint8Array =>
  value instanceof Uint8Array ? value : new TextEncoder().encode(JSON.stringify(value));

const encode = (value: Encodable): string =>
  btoa(String.fromCharCode(...toBytes(value)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

export function generateKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(KEY_PARAMS, true, ['sign', 'verify']);
}

function sign(privateKey: CryptoKey, input: string): Promise<ArrayBuffer> {
  return crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, new TextEncoder().encode(input));
}

export async function signToken(
  privateKey: CryptoKey,
  claims: Record<string, unknown>,
  header: Record<string, unknown> = { alg: 'RS256', kid: 'key-1' },
): Promise<string> {
  const signingInput = `${encode(header)}.${encode(claims)}`;
  const signature = await sign(privateKey, signingInput);
  return `${signingInput}.${encode(new Uint8Array(signature))}`;
}

/** The body of `<issuer>/cdn-cgi/access/certs` for `publicKey`. */
export async function certsBody(
  publicKey: CryptoKey,
): Promise<{ keys: (JsonWebKey & { kid: string })[] }> {
  return { keys: [{ ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'key-1' }] };
}

export { encode as encodeSegment };
