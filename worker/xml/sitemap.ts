import {
  formatDeckDate,
  getDeckCanonicalUrl,
  SITE_ORIGIN,
  type Deck,
} from '../../src/data/deck/deck';

const XML_ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => XML_ENTITIES[char]);
}

function lastmodLines(lastmod?: string): string[] {
  return lastmod ? [`    <lastmod>${escapeXml(lastmod)}</lastmod>`] : [];
}

function renderUrlEntry(loc: string, lastmod?: string): string {
  return ['  <url>', `    <loc>${escapeXml(loc)}</loc>`, ...lastmodLines(lastmod), '  </url>'].join(
    '\n',
  );
}

function renderDeckEntry(deck: Deck): string {
  const { publishedAt } = deck;
  return renderUrlEntry(getDeckCanonicalUrl(deck), formatDeckDate(publishedAt));
}

function renderEntries(decks: readonly Deck[]): string[] {
  return [renderUrlEntry(`${SITE_ORIGIN}/`), ...decks.map(renderDeckEntry)];
}

function sitemapOpenLines(): string[] {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];
}

export function buildSitemapXml(decks: readonly Deck[]): string {
  return [...sitemapOpenLines(), ...renderEntries(decks), '</urlset>', ''].join('\n');
}
