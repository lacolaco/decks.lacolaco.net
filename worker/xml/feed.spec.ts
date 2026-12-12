import { describe, expect, it } from 'vitest';
import { getDeckCanonicalUrl, SITE_ORIGIN, type Deck } from '../../src/data/deck/deck';
import { buildFeedXml } from './feed';

const OLD_DECK: Deck = {
  id: '01M28FQ3C071G50PVT7FV1RPBE',
  slug: 'why-write-tests',
  title: 'なぜテストを書くか？',
  publishedAt: '2026-09-12T00:00:00+09:00',
  source: {
    kind: 'google-slides',
    presentationId: '1nlYpJ3cgt1LEUNnyGZCfHTt_AGfWHplQZCQpfvjOqHE',
  },
};

const NEW_DECK: Deck = {
  ...OLD_DECK,
  id: '01M2ZZZZZZ71G50PVT7FV1RPBF',
  slug: 'new-deck',
  title: 'Tom & "Jerry" <b>',
  publishedAt: '2026-10-01T00:00:00+09:00',
};

describe('buildFeedXml', () => {
  it('renders an Atom feed with the newest deck first and updated set to its publish time', () => {
    const xml = buildFeedXml([OLD_DECK, NEW_DECK]);

    expect(xml).toBe(
      [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<feed xmlns="http://www.w3.org/2005/Atom">',
        `  <id>${SITE_ORIGIN}/</id>`,
        '  <title>lacolaco://decks</title>',
        `  <link rel="self" type="application/atom+xml" href="${SITE_ORIGIN}/feed.xml"/>`,
        `  <link rel="alternate" type="text/html" href="${SITE_ORIGIN}/"/>`,
        '  <updated>2026-10-01T00:00:00+09:00</updated>',
        '  <author><name>lacolaco</name></author>',
        '  <entry>',
        '    <title>Tom &amp; &quot;Jerry&quot; &lt;b&gt;</title>',
        `    <link rel="alternate" href="${getDeckCanonicalUrl(NEW_DECK)}"/>`,
        `    <id>${getDeckCanonicalUrl(NEW_DECK)}</id>`,
        '    <published>2026-10-01T00:00:00+09:00</published>',
        '    <updated>2026-10-01T00:00:00+09:00</updated>',
        '  </entry>',
        '  <entry>',
        '    <title>なぜテストを書くか？</title>',
        `    <link rel="alternate" href="${getDeckCanonicalUrl(OLD_DECK)}"/>`,
        `    <id>${getDeckCanonicalUrl(OLD_DECK)}</id>`,
        '    <published>2026-09-12T00:00:00+09:00</published>',
        '    <updated>2026-09-12T00:00:00+09:00</updated>',
        '  </entry>',
        '</feed>',
        '',
      ].join('\n'),
    );
  });
});
