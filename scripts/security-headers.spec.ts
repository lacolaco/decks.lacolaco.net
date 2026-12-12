import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SECURITY_HEADERS } from '../worker/headers/security-headers.ts';

// The headers of the `/*` rule in public/_headers.
function readCatchAllHeaders(): Record<string, string> {
  const lines = readFileSync(resolve(import.meta.dirname, '../public/_headers'), 'utf8').split(
    '\n',
  );
  const start = lines.indexOf('/*');
  const headers: Record<string, string> = {};
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('  ')) {
      break;
    }
    const separator = line.indexOf(':');
    headers[line.slice(2, separator)] = line.slice(separator + 1).trim();
  }
  return headers;
}

describe('security headers', () => {
  it('public/_headers and the Worker send the same values', () => {
    expect(readCatchAllHeaders()).toEqual(SECURITY_HEADERS);
  });
});
