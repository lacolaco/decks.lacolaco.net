import { describe, expect, it } from 'vitest';
import { getDeckUrlId, isValidUlid, type Deck } from '../src/data/deck.ts';
import {
  generateUniqueUlid,
  generateUlid,
  insertDeckEntry,
  parseGoogleSlidesUrl,
  renderDeckEntry,
} from './deck-entry.mts';

const DOCS = 'https://docs.google.com/presentation';

describe('parseGoogleSlidesUrl', () => {
  it('parses a normal URL', () => {
    expect(parseGoogleSlidesUrl(`${DOCS}/d/1abc_DEF-9/edit#slide=id.p`)).toEqual({
      kind: 'google-slides',
      presentationId: '1abc_DEF-9',
    });
  });

  it('keeps the resource key of an old file', () => {
    expect(parseGoogleSlidesUrl(`${DOCS}/d/1abc/edit?resourcekey=0-xyz_1&usp=sharing`)).toEqual({
      kind: 'google-slides',
      presentationId: '1abc',
      resourceKey: '0-xyz_1',
    });
  });

  it('parses a published URL', () => {
    expect(parseGoogleSlidesUrl(`${DOCS}/d/e/2PACX-1vAbc_d/pub?start=false`)).toEqual({
      kind: 'google-slides-published',
      publishedId: '2PACX-1vAbc_d',
    });
  });

  it.each([
    'not a url',
    'https://example.com/presentation/d/1abc/edit',
    'http://docs.google.com/presentation/d/1abc/edit',
    `${DOCS}/u/0/`,
    `${DOCS}/d/e/`,
    'https://docs.google.com/document/d/1abc/edit',
  ])('rejects %s', (input) => {
    expect(() => parseGoogleSlidesUrl(input)).toThrow();
  });
});

describe('generateUniqueUlid', () => {
  it('generates a valid ULID that encodes the timestamp', () => {
    const timestamp = Date.parse('2026-12-01T00:00:00+09:00');
    const id = generateUlid(timestamp);
    expect(isValidUlid(id)).toBe(true);
    expect(id.slice(0, 10)).toBe(generateUlid(timestamp).slice(0, 10));
  });

  it('avoids the URL id of an existing deck', () => {
    const existing = [deck('01M28FQ3C0TXES7SP9MH6W7EY1', 'a', '2026-09-12T00:00:00+09:00')];
    for (let i = 0; i < 50; i++) {
      const id = generateUniqueUlid(0, existing);
      expect(getDeckUrlId(id)).not.toBe(getDeckUrlId(existing[0]));
    }
  });
});

function deck(id: string, slug: string, publishedAt: string, source?: Deck['source']): Deck {
  return {
    id,
    slug,
    title: `Title of ${slug}`,
    publishedAt,
    source: source ?? { kind: 'google-slides', presentationId: `id-${slug}` },
  };
}

const NEWER = deck('01M28FQ3C0TXES7SP9MH6W7EY1', 'newer', '2026-09-12T00:00:00+09:00');
const OLDER = deck('01JZAZ75C0SCAF2NE2WEX629W5', 'older', '2025-07-05T00:00:00+09:00');
const SOURCE = `import type { Deck } from './deck';

export const DECKS: readonly Deck[] = [
${renderDeckEntry(NEWER)}
${renderDeckEntry(OLDER)}
] as const;
`;

describe('renderDeckEntry', () => {
  it('renders the layout used by decks.ts', () => {
    expect(renderDeckEntry(NEWER)).toBe(`  {
    id: '01M28FQ3C0TXES7SP9MH6W7EY1',
    slug: 'newer',
    title: 'Title of newer',
    publishedAt: '2026-09-12T00:00:00+09:00',
    source: {
      kind: 'google-slides',
      presentationId: 'id-newer',
    },
  },`);
  });

  it('renders resource keys, published ids, PDFs and quotes in titles', () => {
    const withKey = renderDeckEntry(
      deck('X', 's', 'T', { kind: 'google-slides', presentationId: 'p', resourceKey: '0-k' }),
    );
    expect(withKey).toContain("      presentationId: 'p',\n      resourceKey: '0-k',\n");
    expect(renderDeckEntry(deck('X', 's', 'T', { kind: 'pdf', file: 'a.pdf' }))).toContain(
      "      kind: 'pdf',\n      file: 'a.pdf',\n",
    );
    expect(
      renderDeckEntry(deck('X', 's', 'T', { kind: 'google-slides-published', publishedId: 'q' })),
    ).toContain("      publishedId: 'q',\n");
    expect(renderDeckEntry({ ...NEWER, title: "What's \\ new" })).toContain(
      "    title: 'What\\'s \\\\ new',\n",
    );
  });
});

describe('insertDeckEntry', () => {
  const existing = [NEWER, OLDER];

  it('inserts a newest deck first', () => {
    const added = deck('01N00000000000000000000000', 'added', '2026-12-01T00:00:00+09:00');
    const result = insertDeckEntry(SOURCE, existing, added);
    expect(result).toBe(SOURCE.replace('[\n', `[\n${renderDeckEntry(added)}\n`));
  });

  it('inserts between decks by publish date', () => {
    const added = deck('01K00000000000000000000000', 'added', '2026-01-01T00:00:00+09:00');
    const result = insertDeckEntry(SOURCE, existing, added);
    expect(result).toBe(
      SOURCE.replace(
        renderDeckEntry(OLDER),
        `${renderDeckEntry(added)}\n${renderDeckEntry(OLDER)}`,
      ),
    );
  });

  it('appends the oldest deck last', () => {
    const added = deck('01A00000000000000000000000', 'added', '2016-01-01T00:00:00+09:00');
    const result = insertDeckEntry(SOURCE, existing, added);
    expect(result).toBe(SOURCE.replace('] as const;', `${renderDeckEntry(added)}\n] as const;`));
  });

  it('refuses a file whose entries do not match the parsed decks', () => {
    expect(() => insertDeckEntry(SOURCE, [NEWER], OLDER)).toThrow(/refusing to edit/);
  });
});
