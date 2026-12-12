import {
  getDeckCanonicalUrl,
  SITE_NAME,
  SITE_ORIGIN,
  sortDecksNewestFirst,
  type Deck,
} from '../../src/data/deck/deck';
import { escapeXml } from './sitemap';

const FEED_TITLE = SITE_NAME;
const FEED_AUTHOR = 'lacolaco';

function entryIdentityLines(title: string, url: string): string[] {
  return [
    `    <title>${escapeXml(title)}</title>`,
    `    <link rel="alternate" href="${url}"/>`,
    `    <id>${url}</id>`,
  ];
}

function entryDateLines(publishedAt: string): string[] {
  return [`    <published>${publishedAt}</published>`, `    <updated>${publishedAt}</updated>`];
}

function renderEntry(deck: Deck): string {
  const { title, publishedAt } = deck;
  const url = escapeXml(getDeckCanonicalUrl(deck));
  const lines = [...entryIdentityLines(title, url), ...entryDateLines(escapeXml(publishedAt))];
  return ['  <entry>', ...lines, '  </entry>'].join('\n');
}

function feedRootLines(): string[] {
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<feed xmlns="http://www.w3.org/2005/Atom">'];
}

function feedLocationLines(): string[] {
  return [
    `  <id>${SITE_ORIGIN}/</id>`,
    `  <title>${FEED_TITLE}</title>`,
    `  <link rel="self" type="application/atom+xml" href="${SITE_ORIGIN}/feed.xml"/>`,
    `  <link rel="alternate" type="text/html" href="${SITE_ORIGIN}/"/>`,
  ];
}

function feedTailLines(updatedAt: string): string[] {
  return [
    `  <updated>${escapeXml(updatedAt)}</updated>`,
    `  <author><name>${FEED_AUTHOR}</name></author>`,
  ];
}

function feedHeadLines(updatedAt: string): string[] {
  return [...feedRootLines(), ...feedLocationLines(), ...feedTailLines(updatedAt)];
}

export function buildFeedXml(decks: readonly Deck[]): string {
  const sorted = sortDecksNewestFirst(decks);
  return [...feedHeadLines(sorted[0].publishedAt), ...sorted.map(renderEntry), '</feed>', ''].join(
    '\n',
  );
}
