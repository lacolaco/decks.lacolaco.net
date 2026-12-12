import { describe, expect, it } from 'vitest';
import { parseSiteEvent } from './site-event';

describe('parseSiteEvent', () => {
  it('accepts a known event on a site path', () => {
    expect(parseSiteEvent('{"name":"pdf_download","path":"/deck-abcdefgh","extra":1}')).toEqual({
      name: 'pdf_download',
      path: '/deck-abcdefgh',
    });
  });

  it.each([
    'not json',
    'null',
    '{"name":"unknown","path":"/"}',
    '{"name":"page_view"}',
    '{"name":"page_view","path":"https://example.com/"}',
    `{"name":"page_view","path":"/${'a'.repeat(200)}"}`,
  ])('rejects %s', (body) => {
    expect(parseSiteEvent(body)).toBeNull();
  });
});
