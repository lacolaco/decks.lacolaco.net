#!/usr/bin/env node
// A stand-in for the Cloudflare Access team domain, for local runs only. It serves the signing keys at
// /cdn-cgi/access/certs, as the real team domain does, and signs test tokens at GET /token.
// Usage: node .claude/skills/verify-decks/access-issuer.mjs     (prints {"url":"http://127.0.0.1:<port>"} and keeps running)
//   GET /token?aud=<tag>[&expires=<seconds from now>][&signer=other]
//     aud      the audience of the token
//     expires  seconds until `exp` (default 3600; negative for an expired token)
//     signer   `other` signs with a key the certs do not list
import './help.mjs';
import { createServer } from 'node:http';
import { generateKeyPairSync, sign } from 'node:crypto';

const KID = 'verify-decks-key';
const newKey = () => generateKeyPairSync('rsa', { modulusLength: 2048 });
const listed = newKey();
const unlisted = newKey();

const encode = (value) =>
  Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

function token({ aud, expires, issuer, signer }) {
  const header = encode({ alg: 'RS256', kid: KID });
  const payload = encode({
    iss: issuer,
    aud: [aud],
    exp: Math.floor(Date.now() / 1000) + expires,
    iat: Math.floor(Date.now() / 1000),
    email: 'owner@example.test',
  });
  const key = (signer === 'other' ? unlisted : listed).privateKey;
  const signature = sign('RSA-SHA256', Buffer.from(`${header}.${payload}`), key).toString(
    'base64url',
  );
  return `${header}.${payload}.${signature}`;
}

const server = createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1');
  const issuer = `http://${request.headers.host}`;
  if (url.pathname === '/cdn-cgi/access/certs') {
    const jwk = {
      ...listed.publicKey.export({ format: 'jwk' }),
      kid: KID,
      alg: 'RS256',
      use: 'sig',
    };
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ keys: [jwk] }));
  } else if (url.pathname === '/token' && url.searchParams.has('aud')) {
    response.setHeader('Content-Type', 'text/plain');
    response.end(
      token({
        aud: url.searchParams.get('aud'),
        expires: Number(url.searchParams.get('expires') ?? 3600),
        issuer,
        signer: url.searchParams.get('signer'),
      }),
    );
  } else {
    response.statusCode = 404;
    response.end();
  }
});

server.listen(0, '127.0.0.1', () => {
  console.log(JSON.stringify({ url: `http://127.0.0.1:${server.address().port}` }));
});
