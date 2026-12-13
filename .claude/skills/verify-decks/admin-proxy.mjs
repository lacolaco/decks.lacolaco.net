#!/usr/bin/env node
// Opens the local /admin in an ordinary browser: forwards every request to the local instance with a fresh token
// from the test Access issuer, as Cloudflare Access does for the signed-in owner. `launch` starts it; local targets only.
// Usage: node .claude/skills/verify-decks/admin-proxy.mjs --target <instance url> --token-url <issuer token url>
//   (prints {"url":"http://localhost:<port>"} and keeps running)
import './help.mjs';
import { createServer, request } from 'node:http';

const option = (name) => process.argv[process.argv.indexOf(`--${name}`) + 1];
const target = new URL(option('target'));
const tokenUrl = new URL(option('token-url'));
const isLocal = (url) => ['localhost', '127.0.0.1'].includes(url.hostname);
if (!isLocal(target) || !isLocal(tokenUrl)) {
  console.error('The admin proxy forwards to a local instance only.');
  process.exit(2);
}

const server = createServer(async (incoming, outgoing) => {
  let token;
  try {
    token = await (await fetch(tokenUrl)).text();
  } catch (error) {
    outgoing.writeHead(502);
    outgoing.end(`The test Access issuer did not answer: ${error}`);
    return;
  }
  const headers = { ...incoming.headers, host: target.host, 'cf-access-jwt-assertion': token };
  // The Worker accepts a write only from its own origin; the browser sends the proxy's.
  if (headers.origin) {
    headers.origin = target.origin;
  }
  const upstream = request(
    {
      hostname: target.hostname,
      port: target.port,
      path: incoming.url,
      method: incoming.method,
      headers,
    },
    (response) => {
      outgoing.writeHead(response.statusCode ?? 502, response.headers);
      response.pipe(outgoing);
    },
  );
  upstream.on('error', (error) => {
    outgoing.writeHead(502);
    outgoing.end(String(error));
  });
  incoming.pipe(upstream);
});

server.listen(0, '127.0.0.1', () => {
  console.log(JSON.stringify({ url: `http://localhost:${server.address().port}` }));
});
