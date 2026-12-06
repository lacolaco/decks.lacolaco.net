import { formatDeckDate, getDeckCanonicalUrl, SITE_ORIGIN, type Deck } from '../src/data/deck.ts';

export function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function renderUrlEntry(loc: string, lastmod?: string): string {
  const lines = ['  <url>', `    <loc>${escapeXml(loc)}</loc>`];
  if (lastmod) {
    lines.push(`    <lastmod>${escapeXml(lastmod)}</lastmod>`);
  }
  lines.push('  </url>');
  return lines.join('\n');
}

export function buildSitemapXml(decks: readonly Deck[]): string {
  const entries = [
    renderUrlEntry(`${SITE_ORIGIN}/`),
    ...decks.map((deck) =>
      renderUrlEntry(getDeckCanonicalUrl(deck), formatDeckDate(deck.publishedAt)),
    ),
  ];

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</urlset>',
    '',
  ].join('\n');
}
