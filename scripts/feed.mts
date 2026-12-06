import {
  getDeckCanonicalUrl,
  SITE_NAME,
  SITE_ORIGIN,
  sortDecksNewestFirst,
  type Deck,
} from '../src/data/deck.ts';
import { escapeXml } from './sitemap.mts';

const FEED_TITLE = SITE_NAME;
const FEED_AUTHOR = 'lacolaco';

function renderEntry(deck: Deck): string {
  const url = escapeXml(getDeckCanonicalUrl(deck));
  const publishedAt = escapeXml(deck.publishedAt);
  return [
    '  <entry>',
    `    <title>${escapeXml(deck.title)}</title>`,
    `    <link rel="alternate" href="${url}"/>`,
    `    <id>${url}</id>`,
    `    <published>${publishedAt}</published>`,
    `    <updated>${publishedAt}</updated>`,
    '  </entry>',
  ].join('\n');
}

export function buildFeedXml(decks: readonly Deck[]): string {
  const sorted = sortDecksNewestFirst(decks);

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `  <id>${SITE_ORIGIN}/</id>`,
    `  <title>${FEED_TITLE}</title>`,
    `  <link rel="self" type="application/atom+xml" href="${SITE_ORIGIN}/feed.xml"/>`,
    `  <link rel="alternate" type="text/html" href="${SITE_ORIGIN}/"/>`,
    `  <updated>${escapeXml(sorted[0].publishedAt)}</updated>`,
    `  <author><name>${FEED_AUTHOR}</name></author>`,
    ...sorted.map(renderEntry),
    '</feed>',
    '',
  ].join('\n');
}
