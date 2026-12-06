import { randomBytes } from 'node:crypto';
import {
  getDeckUrlId,
  sortDecksNewestFirst,
  type Deck,
  type DeckSource,
} from '../src/data/deck.ts';

const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const GOOGLE_SLIDES_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const DECKS_END_MARKER = '] as const;';

export function generateUlid(timestampMs: number): string {
  let time = timestampMs;
  const timeChars = new Array<string>(10);
  for (let i = 9; i >= 0; i--) {
    timeChars[i] = CROCKFORD_ALPHABET[time % 32];
    time = Math.floor(time / 32);
  }

  const random = randomBytes(10);
  let bitBuffer = 0;
  let bitCount = 0;
  const randomChars: string[] = [];
  for (const byte of random) {
    bitBuffer = (bitBuffer << 8) | byte;
    bitCount += 8;
    while (bitCount >= 5) {
      bitCount -= 5;
      randomChars.push(CROCKFORD_ALPHABET[(bitBuffer >> bitCount) & 31]);
    }
  }

  return `${timeChars.join('')}${randomChars.join('')}`;
}

/** Generates a ULID whose URL id (last 8 characters) is not used by any existing deck. */
export function generateUniqueUlid(timestampMs: number, existing: readonly Deck[]): string {
  const usedUrlIds = new Set(existing.map((deck) => getDeckUrlId(deck)));
  for (;;) {
    const id = generateUlid(timestampMs);
    if (!usedUrlIds.has(getDeckUrlId(id))) {
      return id;
    }
  }
}

/**
 * Parses a Google Slides URL into a deck source. Supported forms:
 * - https://docs.google.com/presentation/d/<id>/...[?resourcekey=<key>]
 * - https://docs.google.com/presentation/d/e/<publishedId>/pub...
 */
export function parseGoogleSlidesUrl(input: string): DeckSource {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error(`Not a URL or an existing PDF file: ${input}`);
  }
  if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com') {
    throw new Error(
      `Not a Google Slides URL (expected https://docs.google.com/presentation/...): ${input}`,
    );
  }

  const segments = url.pathname.split('/').filter(Boolean);
  if (segments[0] !== 'presentation' || segments[1] !== 'd') {
    throw new Error(`Not a Google Slides presentation URL: ${input}`);
  }

  if (segments[2] === 'e') {
    const publishedId = segments[3];
    if (!publishedId || !GOOGLE_SLIDES_ID_PATTERN.test(publishedId)) {
      throw new Error(`Missing or malformed published id in URL: ${input}`);
    }
    return { kind: 'google-slides-published', publishedId };
  }

  const presentationId = segments[2];
  if (!presentationId || !GOOGLE_SLIDES_ID_PATTERN.test(presentationId)) {
    throw new Error(`Missing or malformed presentation id in URL: ${input}`);
  }
  const resourceKey = url.searchParams.get('resourcekey');
  return resourceKey
    ? { kind: 'google-slides', presentationId, resourceKey }
    : { kind: 'google-slides', presentationId };
}

function renderSource(source: DeckSource): string {
  const lines = [`kind: ${quote(source.kind)},`];
  switch (source.kind) {
    case 'google-slides':
      lines.push(`presentationId: ${quote(source.presentationId)},`);
      if (source.resourceKey) {
        lines.push(`resourceKey: ${quote(source.resourceKey)},`);
      }
      break;
    case 'google-slides-published':
      lines.push(`publishedId: ${quote(source.publishedId)},`);
      break;
    case 'pdf':
      lines.push(`file: ${quote(source.file)},`);
      break;
  }
  return lines.map((line) => `      ${line}`).join('\n');
}

function quote(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/** Renders one entry in the layout of decks.ts before prettier wraps long lines. */
export function renderDeckEntry(deck: Deck): string {
  return [
    '  {',
    `    id: ${quote(deck.id)},`,
    `    slug: ${quote(deck.slug)},`,
    `    title: ${quote(deck.title)},`,
    `    publishedAt: ${quote(deck.publishedAt)},`,
    '    source: {',
    renderSource(deck.source),
    '    },',
    '  },',
  ].join('\n');
}

/**
 * Inserts the entry where sortDecksNewestFirst would place it, keeping the existing order.
 * `existing` must be the decks parsed from `source`, in file order.
 */
export function insertDeckEntry(source: string, existing: readonly Deck[], deck: Deck): string {
  const entryStarts = [...source.matchAll(/^ {2}\{$/gm)].map((match) => match.index);
  if (entryStarts.length !== existing.length) {
    throw new Error(
      `decks.ts has ${entryStarts.length} entries in its text but ${existing.length} decks: refusing to edit`,
    );
  }
  const position = sortDecksNewestFirst([...existing, deck]).indexOf(deck);
  const offset =
    position < existing.length ? entryStarts[position] : source.indexOf(DECKS_END_MARKER);
  if (offset < 0) {
    throw new Error(`decks.ts does not contain "${DECKS_END_MARKER}"`);
  }
  return `${source.slice(0, offset)}${renderDeckEntry(deck)}\n${source.slice(offset)}`;
}
