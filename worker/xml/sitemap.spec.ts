import { describe, expect, it } from 'vitest';
import { getDeckCanonicalUrl, SITE_ORIGIN, type Deck } from '../../src/data/deck/deck';
import { buildSitemapXml } from './sitemap';

const SAMPLE_DECK: Deck = {
  id: '01M28FQ3C071G50PVT7FV1RPBE',
  slug: 'why-write-tests',
  title: 'なぜテストを書くか？',
  publishedAt: '2026-09-12T00:00:00+09:00',
  source: {
    kind: 'google-slides',
    presentationId: '1nlYpJ3cgt1LEUNnyGZCfHTt_AGfWHplQZCQpfvjOqHE',
  },
};

describe('buildSitemapXml', () => {
  it('renders a urlset containing the list page and deck entries with lastmod', () => {
    const xml = buildSitemapXml([SAMPLE_DECK]);

    expect(xml).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        '  <url>',
        `    <loc>${SITE_ORIGIN}/</loc>`,
        '  </url>',
        '  <url>',
        `    <loc>${getDeckCanonicalUrl(SAMPLE_DECK)}</loc>`,
        '    <lastmod>2026-09-12</lastmod>',
        '  </url>',
        '</urlset>',
        '',
      ].join('\n'),
    );
  });

  it('escapes XML special characters in URLs', () => {
    const specialDeck: Deck = {
      ...SAMPLE_DECK,
      slug: 'a&b<c>',
    };

    const xml = buildSitemapXml([specialDeck]);
    expect(xml).toContain(`<loc>${SITE_ORIGIN}/a&amp;b&lt;c&gt;-7fv1rpbe</loc>`);
  });
});
