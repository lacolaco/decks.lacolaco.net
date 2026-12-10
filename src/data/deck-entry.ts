import {
  getDeckUrlId,
  isYouTubeUrl,
  isValidPublishedAt,
  isValidSlug,
  type Deck,
  type DeckLink,
  type DeckSource,
} from './deck';

/** Where the admin deck list lives, the API it submits to, and the API that purges the cached pages. All sit behind Cloudflare Access. */
export const ADMIN_PATH = '/admin';
export const ADMIN_DECKS_PATH = '/admin/decks';
/** The registration screen; the deck list at `ADMIN_PATH` links to it. */
export const ADMIN_NEW_DECK_PATH = '/admin/decks/new';
export const ADMIN_DECKS_API_PATH = '/admin/api/decks';
export const ADMIN_CACHE_PURGE_API_PATH = '/admin/api/cache/purge';
/** Answers `{ signedIn }` from behind Cloudflare Access, so a page asks it whether the visitor is signed in. */
export const ADMIN_SESSION_API_PATH = '/admin/api/session';

export function getAdminDeckEditPath(deckOrId: Pick<Deck, 'id'> | string): string {
  return `${ADMIN_DECKS_PATH}/${getDeckUrlId(deckOrId)}`;
}

export function adminDeckApiPath(id: string): string {
  return `${ADMIN_DECKS_API_PATH}/${id}`;
}

export const DECK_SOURCE_KINDS = ['google-slides', 'pdf'] as const;
export type DeckSourceKind = (typeof DECK_SOURCE_KINDS)[number];

/** The fields of the registration form, and the names the API reports an error under. `form` is an error no field owns. */
export type DeckEntryField = 'title' | 'slug' | 'publishedDate' | 'slidesUrl' | 'pdf' | 'form';

export interface DeckEntryFields {
  title: string;
  slug: string;
  /** `YYYY-MM-DD`, a day in Japan Standard Time. */
  publishedDate: string;
  kind: DeckSourceKind;
  slidesUrl: string;
}

/** The fields of the deck edit form, and the names the update API reports an error under. */
export type DeckEditField =
  | 'title'
  | 'slug'
  | 'publishedDate'
  | 'description'
  | 'links'
  | `links.${number}.title`
  | `links.${number}.url`
  | 'recording'
  | 'form';

export interface DeckEditFields {
  title: string;
  /** Changing it changes the public URL; the old one redirects by its url id. */
  slug: string;
  /** `YYYY-MM-DD`, a day in Japan Standard Time. */
  publishedDate: string;
  description: string;
  links: readonly DeckLink[];
  /** The official recording's YouTube URL, or `''` for none. */
  recording: string;
}

export interface DeckEditError {
  field: DeckEditField;
  message: string;
}

export const MAX_TITLE_LENGTH = 200;
export const MAX_SLUG_LENGTH = 80;
export const MAX_PDF_BYTES = 20 * 1024 * 1024;
export const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024;

const GOOGLE_SLIDES_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export function titleError(title: string): string | undefined {
  if (title.trim().length === 0) {
    return 'Enter a title.';
  }
  if (title.length > MAX_TITLE_LENGTH) {
    return `Use at most ${MAX_TITLE_LENGTH} characters.`;
  }
  return undefined;
}

export function slugError(slug: string): string | undefined {
  if (slug.length === 0) {
    return 'Enter a slug.';
  }
  if (!isValidSlug(slug)) {
    return 'Use lowercase letters, digits and single hyphens, such as why-write-tests.';
  }
  if (slug.length > MAX_SLUG_LENGTH) {
    return `Use at most ${MAX_SLUG_LENGTH} characters.`;
  }
  return undefined;
}

/** The published time of a day, in the format the stored decks use. `null` for a day that does not exist. */
export function publishedAtOfDate(date: string): string | null {
  const publishedAt = `${date}T00:00:00+09:00`;
  return DATE_PATTERN.test(date) && isValidPublishedAt(publishedAt) ? publishedAt : null;
}

export function publishedDateError(date: string): string | undefined {
  if (date.length === 0) {
    return 'Enter the published date.';
  }
  return publishedAtOfDate(date) === null
    ? 'Enter a date that exists, such as 2026-09-12.'
    : undefined;
}

/**
 * Parses a Google Slides URL into a deck source. Supported forms:
 * - https://docs.google.com/presentation/d/<id>/...[?resourcekey=<key>]
 * - https://docs.google.com/presentation/d/e/<publishedId>/pub...
 */
export function parseGoogleSlidesUrl(input: string): { source: DeckSource } | { error: string } {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return { error: 'Enter a URL such as https://docs.google.com/presentation/d/<id>/edit.' };
  }
  if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com') {
    return {
      error: 'Use a Google Slides URL that starts with https://docs.google.com/presentation/.',
    };
  }
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments[0] !== 'presentation' || segments[1] !== 'd') {
    return { error: 'Use the URL of a Google Slides presentation.' };
  }
  if (segments[2] === 'e') {
    const publishedId = segments[3];
    if (!publishedId || !GOOGLE_SLIDES_ID_PATTERN.test(publishedId)) {
      return { error: 'The published id in the URL is missing or malformed.' };
    }
    return { source: { kind: 'google-slides-published', publishedId } };
  }
  const presentationId = segments[2];
  if (!presentationId || !GOOGLE_SLIDES_ID_PATTERN.test(presentationId)) {
    return { error: 'The presentation id in the URL is missing or malformed.' };
  }
  const resourceKey = url.searchParams.get('resourcekey');
  return {
    source: resourceKey
      ? { kind: 'google-slides', presentationId, resourceKey }
      : { kind: 'google-slides', presentationId },
  };
}

export function slidesUrlError(input: string): string | undefined {
  if (input.trim().length === 0) {
    return 'Enter the Google Slides URL.';
  }
  const parsed = parseGoogleSlidesUrl(input);
  return 'error' in parsed ? parsed.error : undefined;
}

/** The first message of every invalid field among the fields the chosen source uses (the PDF is checked apart, it is a file). */
export function validateEntryFields(
  fields: DeckEntryFields,
): Partial<Record<DeckEntryField, string>> {
  const checks: [DeckEntryField, string | undefined][] = [
    ['title', titleError(fields.title)],
    ['slug', slugError(fields.slug)],
    ['publishedDate', publishedDateError(fields.publishedDate)],
  ];
  if (fields.kind === 'google-slides') {
    checks.push(['slidesUrl', slidesUrlError(fields.slidesUrl)]);
  }
  const errors: Partial<Record<DeckEntryField, string>> = {};
  for (const [field, message] of checks) {
    if (message !== undefined) {
      errors[field] = message;
    }
  }
  return errors;
}

export function linkTitleError(title: string): string | undefined {
  return title.trim().length === 0 ? 'Enter a link title.' : undefined;
}

export function linkUrlError(url: string): string | undefined {
  const trimmed = url.trim();
  if (trimmed.length === 0) {
    return 'Enter a URL.';
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return 'Enter an https:// URL such as https://example.com.';
  }
  return parsed.protocol === 'https:' ? undefined : 'Use an https:// URL.';
}

/** An empty recording means the deck has none. */
export function recordingUrlError(url: string): string | undefined {
  const trimmed = url.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  return isYouTubeUrl(trimmed)
    ? undefined
    : 'Use a YouTube URL such as https://www.youtube.com/watch?v=<id>.';
}

/** Every invalid field of an edit form submission, in field order. */
export function validateEditFields(fields: DeckEditFields): DeckEditError[] {
  const errors: DeckEditError[] = [];
  const title = titleError(fields.title);
  if (title !== undefined) {
    errors.push({ field: 'title', message: title });
  }
  const slug = slugError(fields.slug);
  if (slug !== undefined) {
    errors.push({ field: 'slug', message: slug });
  }
  const date = publishedDateError(fields.publishedDate);
  if (date !== undefined) {
    errors.push({ field: 'publishedDate', message: date });
  }
  for (const [index, link] of fields.links.entries()) {
    const lTitle = linkTitleError(link.title);
    if (lTitle !== undefined) {
      errors.push({ field: `links.${index}.title`, message: lTitle });
    }
    const lUrl = linkUrlError(link.url);
    if (lUrl !== undefined) {
      errors.push({ field: `links.${index}.url`, message: lUrl });
    }
  }
  const recording = recordingUrlError(fields.recording);
  if (recording !== undefined) {
    errors.push({ field: 'recording', message: recording });
  }
  return errors;
}

/** The message for a PDF of `size` bytes, or `undefined` when the size is acceptable. */
export function pdfSizeError(size: number): string | undefined {
  if (size === 0) {
    return 'The file is empty.';
  }
  return size > MAX_PDF_BYTES
    ? `The PDF is larger than ${MAX_PDF_BYTES / 1024 / 1024} MB.`
    : undefined;
}

function startsWith(bytes: Uint8Array, prefix: readonly number[]): boolean {
  return bytes.length >= prefix.length && prefix.every((value, index) => bytes[index] === value);
}

export const isPdf = (bytes: Uint8Array): boolean => startsWith(bytes, PDF_MAGIC);
export const isPng = (bytes: Uint8Array): boolean => startsWith(bytes, PNG_SIGNATURE);

/** The R2 file name of a PDF deck, derived from its slug and id and never from a client's file name. */
export function pdfFileName(deck: Pick<Deck, 'slug' | 'id'>): string {
  return `${deck.slug}-${getDeckUrlId(deck)}.pdf`;
}

/** Generates a ULID: 48 bits of `timestampMs` and 80 random bits, in Crockford base 32. */
export function generateUlid(timestampMs: number, random: Uint8Array): string {
  let time = timestampMs;
  const timeChars = new Array<string>(10);
  for (let i = 9; i >= 0; i--) {
    timeChars[i] = CROCKFORD_ALPHABET[time % 32];
    time = Math.floor(time / 32);
  }
  let bitBuffer = 0;
  let bitCount = 0;
  const randomChars: string[] = [];
  for (const byte of random.subarray(0, 10)) {
    bitBuffer = ((bitBuffer << 8) | byte) & 0xffff;
    bitCount += 8;
    while (bitCount >= 5) {
      bitCount -= 5;
      randomChars.push(CROCKFORD_ALPHABET[(bitBuffer >> bitCount) & 31]);
    }
  }
  return `${timeChars.join('')}${randomChars.join('')}`;
}

/** Generates a ULID whose URL id (the last 8 characters) no existing deck uses. */
export function generateUniqueUlid(timestampMs: number, existing: readonly Deck[]): string {
  const usedUrlIds = new Set(existing.map((deck) => getDeckUrlId(deck)));
  for (;;) {
    const id = generateUlid(timestampMs, crypto.getRandomValues(new Uint8Array(10)));
    if (!usedUrlIds.has(getDeckUrlId(id))) {
      return id;
    }
  }
}
