import { describe, expect, it } from 'vitest';
import { isValidUlid, validateDecks, type Deck } from '../deck/deck';
import {
  adminDeckApiPath,
  generateUlid,
  generateUniqueUlid,
  getAdminDeckEditPath,
  isPdf,
  isPng,
  linkTitleError,
  linkUrlError,
  parseGoogleSlidesUrl,
  pdfFileName,
  pdfEntryError,
  recordingUrlError,
  publishedAtOfDate,
  validateEditFields,
  validateEntryFields,
  MAX_PDF_BYTES,
} from './deck-entry';
import { FIXTURE_DECKS } from '../deck/deck.fixture';

const VALID = {
  title: 'A deck',
  slug: 'a-deck',
  publishedDate: '2026-09-12',
  kind: 'google-slides',
  slidesUrl: 'https://docs.google.com/presentation/d/abc_DEF-123/edit',
} as const;

describe('parseGoogleSlidesUrl', () => {
  it('reads a presentation URL', () => {
    expect(parseGoogleSlidesUrl('https://docs.google.com/presentation/d/abc_DEF-123/edit')).toEqual(
      {
        source: { kind: 'google-slides', presentationId: 'abc_DEF-123' },
      },
    );
  });

  it('keeps the resource key', () => {
    expect(
      parseGoogleSlidesUrl('https://docs.google.com/presentation/d/abc/edit?resourcekey=0-xyz'),
    ).toEqual({ source: { kind: 'google-slides', presentationId: 'abc', resourceKey: '0-xyz' } });
  });

  it('reads a published URL', () => {
    expect(parseGoogleSlidesUrl('https://docs.google.com/presentation/d/e/2PACX-1v_a/pub')).toEqual(
      { source: { kind: 'google-slides-published', publishedId: '2PACX-1v_a' } },
    );
  });

  it.each([
    'not a url',
    'http://docs.google.com/presentation/d/abc/edit',
    'https://example.com/presentation/d/abc/edit',
    'https://docs.google.com/document/d/abc/edit',
    'https://docs.google.com/presentation/d/',
    'https://docs.google.com/presentation/d/e/',
    'https://docs.google.com/presentation/d/a$b/edit',
  ])('rejects %s', (input) => {
    expect(parseGoogleSlidesUrl(input)).toHaveProperty('error');
  });
});

describe('validateEntryFields', () => {
  it('accepts a valid entry', () => {
    expect(validateEntryFields(VALID)).toEqual({});
  });

  it('reports each invalid field', () => {
    const errors = validateEntryFields({
      title: ' ',
      slug: 'Bad Slug',
      publishedDate: '2026-02-30',
      kind: 'google-slides',
      slidesUrl: 'https://example.com',
    });
    expect(Object.keys(errors).sort()).toEqual(['publishedDate', 'slidesUrl', 'slug', 'title']);
  });

  it('ignores the Slides URL for a PDF', () => {
    expect(validateEntryFields({ ...VALID, kind: 'pdf', slidesUrl: '' })).toEqual({});
  });

  it('limits the title and the slug', () => {
    const errors = validateEntryFields({ ...VALID, title: 'x'.repeat(201), slug: 'a'.repeat(81) });
    expect(Object.keys(errors).sort()).toEqual(['slug', 'title']);
  });
});

describe('publishedAtOfDate', () => {
  it('uses the stored format', () => {
    expect(publishedAtOfDate('2026-09-12')).toBe('2026-09-12T00:00:00+09:00');
  });

  it.each(['', '2026-9-12', '2026-13-01', '2026-02-30', '2026-09-12T00:00'])(
    'rejects %j',
    (date) => {
      expect(publishedAtOfDate(date)).toBeNull();
    },
  );
});

describe('files', () => {
  it('recognises the PDF and PNG signatures', () => {
    expect(isPdf(new TextEncoder().encode('%PDF-1.7\n'))).toBe(true);
    expect(isPdf(new TextEncoder().encode('<html>'))).toBe(false);
    expect(isPng(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe(true);
    expect(isPng(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
  });

  it('asks for a PDF file, then a PDF, then a size within the limit', () => {
    expect(pdfEntryError(null)).toBe('Choose a PDF file.');
    expect(pdfEntryError({ size: 0, isPdf: false })).toBe('The file is not a PDF.');
    expect(pdfEntryError({ size: 0, isPdf: true })).toBe('The file is empty.');
    expect(pdfEntryError({ size: MAX_PDF_BYTES + 1, isPdf: true })).toBe(
      'The PDF is larger than 20 MB.',
    );
    expect(pdfEntryError({ size: MAX_PDF_BYTES, isPdf: true })).toBeUndefined();
  });

  it('names the PDF after the slug and the url id', () => {
    expect(pdfFileName(FIXTURE_DECKS[0])).toBe('why-write-tests-mh6w7ey1.pdf');
  });
});

describe('ULID', () => {
  it('has the format of the stored ids', () => {
    const id = generateUlid(Date.parse('2026-09-12T00:00:00+09:00'), new Uint8Array(10).fill(255));
    expect(isValidUlid(id)).toBe(true);
    expect(id).toBe('01M28FQ3C0ZZZZZZZZZZZZZZZZ');
  });

  it('keeps the time in the first 10 characters, like the existing ids', () => {
    const id = generateUniqueUlid(Date.parse('2026-09-12T00:00:00+09:00'), FIXTURE_DECKS);
    expect(id.slice(0, 10)).toBe('01M28FQ3C0');
    expect(isValidUlid(id)).toBe(true);
  });

  it('avoids a url id that is in use', () => {
    const deck: Deck = { ...FIXTURE_DECKS[0], id: '01M28FQ3C0ZZZZZZZZZZZZZZZZ' };
    const id = generateUniqueUlid(Date.parse('2026-09-12T00:00:00+09:00'), [deck]);
    expect(validateDecks([deck, { ...deck, id }])).toEqual([]);
  });
});

describe('admin paths and edit validation', () => {
  it('builds the edit page and API paths for a deck', () => {
    expect(getAdminDeckEditPath(FIXTURE_DECKS[0])).toBe('/admin/decks/mh6w7ey1');
    expect(adminDeckApiPath(FIXTURE_DECKS[0].id)).toBe(`/admin/api/decks/${FIXTURE_DECKS[0].id}`);
  });

  it('validates link titles and https URLs', () => {
    expect(linkTitleError('Repository')).toBeUndefined();
    expect(linkTitleError('   ')).toBeDefined();

    expect(linkUrlError('https://example.com/a')).toBeUndefined();
    expect(linkUrlError('')).toBeDefined();
    expect(linkUrlError('http://example.com/a')).toBeDefined();
    expect(linkUrlError('not a url')).toBeDefined();
  });

  it('reports every invalid field when editing a deck', () => {
    expect(
      validateEditFields({
        title: 'Valid title',
        slug: 'valid-slug',
        publishedDate: '2026-09-12',
        description: '',
        links: [],
        recording: '',
      }),
    ).toEqual([]);

    const errors = validateEditFields({
      title: ' ',
      slug: 'Bad Slug',
      publishedDate: '2026-02-30',
      description: '',
      links: [{ title: ' ', url: 'http://example.com/' }],
      recording: 'https://example.com/video',
    });
    expect(errors.map((e) => e.field)).toEqual([
      'title',
      'slug',
      'publishedDate',
      'links.0.title',
      'links.0.url',
      'recording',
    ]);
  });

  it('accepts only https YouTube URLs as a recording, and an empty one as none', () => {
    expect(recordingUrlError('')).toBeUndefined();
    expect(recordingUrlError('https://www.youtube.com/watch?v=abc&t=20')).toBeUndefined();
    expect(recordingUrlError('https://youtu.be/abc')).toBeUndefined();
    expect(recordingUrlError('http://www.youtube.com/watch?v=abc')).toBeDefined();
    expect(recordingUrlError('https://youtube.com.example/watch?v=abc')).toBeDefined();
    expect(recordingUrlError('not a url')).toBeDefined();
  });
});
