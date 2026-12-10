import { describe, expect, it, vi } from 'vitest';
import { loadDecks, parseDeckRows, type DeckRow } from './decks';

const ROW: DeckRow = {
  id: '01M28FQ3C0TXES7SP9MH6W7EY1',
  slug: 'why-write-tests',
  title: 'なぜテストを書くか？',
  published_at: '2026-09-12T00:00:00+09:00',
  source: '{"kind":"google-slides","presentationId":"abc","resourceKey":"key"}',
  description: null,
  links: null,
  recording_url: null,
};

describe('parseDeckRows', () => {
  it('parses the stored JSON of source and links and omits NULL columns', () => {
    const [plain, full] = parseDeckRows([
      ROW,
      {
        ...ROW,
        id: '01KX68NTC07EQG44EFK08YBBGY',
        source: '{"kind":"pdf","file":"a.pdf"}',
        description: 'About',
        links: '[{"title":"Repo","url":"https://example.com/repo"}]',
        recording_url: 'https://www.youtube.com/watch?v=abc&t=20',
      },
    ]);
    expect(plain).toEqual({
      id: ROW.id,
      slug: 'why-write-tests',
      title: ROW.title,
      publishedAt: ROW.published_at,
      source: { kind: 'google-slides', presentationId: 'abc', resourceKey: 'key' },
    });
    expect(full.source).toEqual({ kind: 'pdf', file: 'a.pdf' });
    expect(full.description).toBe('About');
    expect(full.links).toEqual([{ title: 'Repo', url: 'https://example.com/repo' }]);
    expect(full.recording).toBe('https://www.youtube.com/watch?v=abc&t=20');
  });

  it('leaves out a row that is not a valid deck and keeps the rest', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const decks = parseDeckRows([
      { ...ROW, id: '01KX68NTC07EQG44EFK08YBBGY', slug: 'Not A Slug' },
      { ...ROW, id: '01KX68NTC07EQG44EFK08YBBGZ', source: '{' },
      { ...ROW, id: '01KX68NTC07EQG44EFK08YBBH0', recording_url: 'https://example.com/v' },
      ROW,
    ]);
    expect(decks.map((deck) => deck.id)).toEqual([ROW.id]);
    expect(errors).toHaveBeenCalledTimes(3);
    errors.mockRestore();
  });
});

describe('loadDecks', () => {
  it('reads the decks newest first in one query', async () => {
    const queries: string[] = [];
    const db = {
      prepare(sql: string) {
        queries.push(sql);
        return { run: () => Promise.resolve({ results: [ROW] }) };
      },
    } as unknown as D1Database;
    const decks = await loadDecks(db);
    expect(decks.map((deck) => deck.id)).toEqual([ROW.id]);
    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain('ORDER BY published_at DESC');
  });
});
