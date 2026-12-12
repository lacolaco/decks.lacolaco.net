import { describe, expect, it } from 'vitest';
import {
  AUTHOR,
  SITE_ORIGIN,
  deckDescription,
  deckStructuredData,
  formatDeckDate,
  getDeckCanonicalUrl,
  getDeckEmbedUrl,
  getDeckPath,
  getDeckPdfUrl,
  getDeckRouteSegment,
  getDeckThumbnailPath,
  getDeckUrlId,
  sortDecksNewestFirst,
  validateDecks,
  type Deck,
} from './deck';
import { FIXTURE_DECKS } from './deck.fixture';

const VALID_DECK: Deck = {
  id: '01M28FQ3C071G50PVT7FV1RPBE',
  slug: 'why-write-tests',
  title: 'なぜテストを書くか？',
  publishedAt: '2026-09-12T00:00:00+09:00',
  source: {
    kind: 'google-slides',
    presentationId: '1nlYpJ3cgt1LEUNnyGZCfHTt_AGfWHplQZCQpfvjOqHE',
  },
};

describe('deck helpers', () => {
  it('derives lowercased 8-char url id from ULID', () => {
    expect(getDeckUrlId(VALID_DECK)).toBe('7fv1rpbe');
    expect(getDeckUrlId('01M28FQ3C071G50PVT7FV1RPBE')).toBe('7fv1rpbe');
  });

  it('derives route segment, path, canonical url, pdf url, and thumbnail path', () => {
    expect(SITE_ORIGIN).toBe('https://decks.lacolaco.net');
    expect(getDeckRouteSegment(VALID_DECK)).toBe('why-write-tests-7fv1rpbe');
    expect(getDeckPath(VALID_DECK)).toBe('/why-write-tests-7fv1rpbe');
    expect(getDeckCanonicalUrl(VALID_DECK)).toBe(
      'https://decks.lacolaco.net/why-write-tests-7fv1rpbe',
    );
    expect(getDeckThumbnailPath(VALID_DECK)).toBe('/thumbnails/7fv1rpbe.png');
    expect(getDeckPdfUrl(VALID_DECK.source)).toBeNull();

    const pdfDeck: Deck = {
      ...VALID_DECK,
      source: { kind: 'pdf', file: 'sample-deck.pdf' },
    };
    expect(getDeckPdfUrl(pdfDeck.source)).toBe('/pdf/sample-deck.pdf');
    expect(getDeckThumbnailPath(pdfDeck)).toBe('/pdf/sample-deck.png');
  });

  it('derives embed URLs for each source variant', () => {
    expect(
      getDeckEmbedUrl({
        kind: 'google-slides',
        presentationId: 'abc123',
      }),
    ).toBe('https://docs.google.com/presentation/d/abc123/embed');

    expect(
      getDeckEmbedUrl({
        kind: 'google-slides',
        presentationId: 'abc123',
        resourceKey: '0-key123',
      }),
    ).toBe('https://docs.google.com/presentation/d/abc123/embed?resourcekey=0-key123');

    expect(
      getDeckEmbedUrl({
        kind: 'google-slides-published',
        publishedId: '2PACX-xyz',
      }),
    ).toBe('https://docs.google.com/presentation/d/e/2PACX-xyz/embed');

    expect(
      getDeckEmbedUrl({
        kind: 'pdf',
        file: 'sample.pdf',
      }),
    ).toBeNull();
  });

  it('formats publishedAt as YYYY-MM-DD in +09:00', () => {
    expect(formatDeckDate('2026-09-12T00:00:00+09:00')).toBe('2026-09-12');
    expect(formatDeckDate('2026-09-12T23:59:59+09:00')).toBe('2026-09-12');
  });

  it('sorts decks newest first without mutating input', () => {
    const older: Deck = {
      ...VALID_DECK,
      id: '01JQC1W0C02NCRYZVG1VKP4Z18',
      publishedAt: '2025-03-28T00:00:00+09:00',
    };
    const sorted = sortDecksNewestFirst([older, VALID_DECK]);
    expect(sorted.map((d) => d.id)).toEqual([VALID_DECK.id, older.id]);
  });
});

describe('validateDecks', () => {
  it('passes for the fixture decks', () => {
    expect(validateDecks(FIXTURE_DECKS)).toEqual([]);
  });

  it('rejects invalid ULIDs', () => {
    const bad = { ...VALID_DECK, id: 'not-a-valid-ulid' };
    expect(validateDecks([bad])).toEqual([expect.stringContaining('Invalid ULID')]);

    const disallowedChar = { ...VALID_DECK, id: '01M28FQ3C071G50PVT7FV1RPBI' };
    expect(validateDecks([disallowedChar])).toEqual([expect.stringContaining('Invalid ULID')]);
  });

  it('rejects url-id collisions', () => {
    const second: Deck = {
      ...VALID_DECK,
      id: '01KX68NTC0RXPV44E07FV1RPBE',
      slug: 'other-deck',
    };
    expect(validateDecks([VALID_DECK, second])).toEqual([
      expect.stringContaining('URL id collision "7fv1rpbe"'),
    ]);
  });

  it('rejects invalid slugs', () => {
    for (const slug of [
      '',
      'Upper-Case',
      'has_underscore',
      '-leading',
      'trailing-',
      'double--dash',
    ]) {
      const errors = validateDecks([{ ...VALID_DECK, slug }]);
      expect(errors).toEqual([expect.stringContaining('Invalid slug')]);
    }
  });

  it('rejects unparseable or non-+09:00 publishedAt values', () => {
    for (const publishedAt of [
      '2026-09-12',
      '2026-09-12T00:00:00Z',
      '2024-02-31T00:00:00+09:00',
      'not-a-date',
    ]) {
      const errors = validateDecks([{ ...VALID_DECK, publishedAt }]);
      expect(errors).toEqual([expect.stringContaining('Invalid publishedAt')]);
    }
  });

  it('rejects empty resourceKey when provided', () => {
    const errors = validateDecks([
      {
        ...VALID_DECK,
        source: { kind: 'google-slides', presentationId: 'abc123', resourceKey: '   ' },
      },
    ]);
    expect(errors).toEqual([expect.stringContaining('Empty resourceKey')]);
  });

  it('accepts a description and links', () => {
    expect(
      validateDecks([
        {
          ...VALID_DECK,
          description: 'About the talk',
          links: [{ title: 'Repository', url: 'https://github.com/lacolaco' }],
        },
      ]),
    ).toEqual([]);
  });

  it('rejects an empty or whitespace-only description', () => {
    for (const description of ['', '  \n ']) {
      expect(validateDecks([{ ...VALID_DECK, description }])).toEqual([
        expect.stringContaining('Empty description'),
      ]);
    }
  });

  it('rejects an empty links array', () => {
    expect(validateDecks([{ ...VALID_DECK, links: [] }])).toEqual([
      expect.stringContaining('Empty links'),
    ]);
  });

  it('rejects a link with an empty title', () => {
    expect(
      validateDecks([{ ...VALID_DECK, links: [{ title: ' ', url: 'https://example.com/' }] }]),
    ).toEqual([expect.stringContaining('Empty link title')]);
  });

  it('rejects a link url that is not an absolute http(s) URL', () => {
    for (const url of [
      '',
      '/relative',
      'example.com',
      'javascript:alert(1)',
      'ftp://example.com/',
    ]) {
      expect(validateDecks([{ ...VALID_DECK, links: [{ title: 'Link', url }] }])).toEqual([
        expect.stringContaining('Invalid link url'),
      ]);
    }
    expect(
      validateDecks([{ ...VALID_DECK, links: [{ title: 'Link', url: 'http://example.com/' }] }]),
    ).toEqual([]);
  });
});

describe('deckDescription', () => {
  it('generates one from title, author and publish date when the deck has none', () => {
    expect(deckDescription(VALID_DECK)).toBe(
      'なぜテストを書くか？ — lacolacoの発表資料 (2026-09-12)',
    );
  });

  it('uses the own description with whitespace collapsed', () => {
    expect(deckDescription({ ...VALID_DECK, description: ' A\n\n b  ' })).toBe('A b');
  });
});

describe('deckStructuredData', () => {
  it('describes a Google Slides deck without a description', () => {
    expect(deckStructuredData(VALID_DECK)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'PresentationDigitalDocument',
      name: VALID_DECK.title,
      datePublished: '2026-09-12T00:00:00+09:00',
      author: { '@type': 'Person', name: 'lacolaco', url: 'https://lacolaco.net' },
      url: getDeckCanonicalUrl(VALID_DECK),
      image: `${SITE_ORIGIN}/thumbnails/${getDeckUrlId(VALID_DECK)}.png`,
    });
    expect(AUTHOR).toEqual({ name: 'lacolaco', url: 'https://lacolaco.net' });
  });

  it('adds the own description and uses the PDF thumbnail', () => {
    const data = deckStructuredData({
      ...VALID_DECK,
      description: 'Own',
      source: { kind: 'pdf', file: 'talk.pdf' },
    });
    expect(data['description']).toBe('Own');
    expect(data['image']).toBe(`${SITE_ORIGIN}/pdf/talk.png`);
  });

  it('leaves out a description with no text once the Markdown is removed', () => {
    const data = deckStructuredData({ ...VALID_DECK, description: '![alt](https://x.test/a.png)' });
    expect(data).not.toHaveProperty('description');
  });
});
