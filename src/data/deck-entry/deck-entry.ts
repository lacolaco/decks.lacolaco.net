import {
  getDeckUrlId,
  isYouTubeUrl,
  isValidPublishedAt,
  isValidSlug,
  type Deck,
  type DeckLink,
  type DeckOrId,
  type DeckRouteKey,
  type DeckSource,
} from '../deck/deck';

/** Where the admin deck list lives, the API it submits to, and the API that purges the cached pages. All sit behind Cloudflare Access. */
export const ADMIN_PATH = '/admin';
export const ADMIN_DECKS_PATH = '/admin/decks';
/** The registration screen; the deck list at `ADMIN_PATH` links to it. */
export const ADMIN_NEW_DECK_PATH = '/admin/decks/new';
export const ADMIN_DECKS_API_PATH = '/admin/api/decks';
export const ADMIN_CACHE_PURGE_API_PATH = '/admin/api/cache/purge';
/** Answers `{ signedIn }` from behind Cloudflare Access, so a page asks it whether the visitor is signed in. */
export const ADMIN_SESSION_API_PATH = '/admin/api/session';

export function getAdminDeckEditPath(deckOrId: DeckOrId): string {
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

const isBlank = (text: string): boolean => text.trim().length === 0;

/** Each `check*` function reports at most one message into `errors`; the first one reported is the field's error. */
const firstOf = (errors: readonly string[]): string | undefined => errors[0];

function checkNotBlank(errors: string[], text: string, message: string): void {
  if (isBlank(text)) {
    errors.push(message);
  }
}

function checkMaxLength(errors: string[], text: string, max: number): void {
  if (text.length > max) {
    errors.push(`Use at most ${max} characters.`);
  }
}

export function titleError(title: string): string | undefined {
  const errors: string[] = [];
  checkNotBlank(errors, title, 'Enter a title.');
  checkMaxLength(errors, title, MAX_TITLE_LENGTH);
  return firstOf(errors);
}

function checkSlugPresent(errors: string[], slug: string): void {
  if (slug.length === 0) {
    errors.push('Enter a slug.');
  }
}

function checkSlugFormat(errors: string[], slug: string): void {
  if (!isValidSlug(slug)) {
    errors.push('Use lowercase letters, digits and single hyphens, such as why-write-tests.');
  }
}

export function slugError(slug: string): string | undefined {
  const errors: string[] = [];
  checkSlugPresent(errors, slug);
  checkSlugFormat(errors, slug);
  checkMaxLength(errors, slug, MAX_SLUG_LENGTH);
  return firstOf(errors);
}

/** The published time of a day, in the format the stored decks use. `null` for a day that does not exist. */
export function publishedAtOfDate(date: string): string | null {
  const publishedAt = `${date}T00:00:00+09:00`;
  return DATE_PATTERN.test(date) && isValidPublishedAt(publishedAt) ? publishedAt : null;
}

function checkDatePresent(errors: string[], date: string): void {
  if (date.length === 0) {
    errors.push('Enter the published date.');
  }
}

function checkDateExists(errors: string[], date: string): void {
  if (publishedAtOfDate(date) === null) {
    errors.push('Enter a date that exists, such as 2026-09-12.');
  }
}

export function publishedDateError(date: string): string | undefined {
  const errors: string[] = [];
  checkDatePresent(errors, date);
  checkDateExists(errors, date);
  return firstOf(errors);
}

/** A Google Slides URL parsed into a deck source, or the reason it is not one. */
export type GoogleSlidesUrlParse = { source: DeckSource } | { error: string };

function parseUrl(input: string): URL | undefined {
  try {
    return new URL(input.trim());
  } catch {
    return undefined;
  }
}

const isSlidesId = (id: string | undefined): id is string =>
  id !== undefined && GOOGLE_SLIDES_ID_PATTERN.test(id);

function checkSlidesHost(errors: string[], { protocol, hostname }: URL): void {
  if (protocol !== 'https:' || hostname !== 'docs.google.com') {
    errors.push('Use a Google Slides URL that starts with https://docs.google.com/presentation/.');
  }
}

function checkSlidesPath(errors: string[], segments: readonly string[]): void {
  if (segments[0] !== 'presentation' || segments[1] !== 'd') {
    errors.push('Use the URL of a Google Slides presentation.');
  }
}

function checkPublishedId(errors: string[], segments: readonly string[]): void {
  if (segments[2] === 'e' && !isSlidesId(segments[3])) {
    errors.push('The published id in the URL is missing or malformed.');
  }
}

function checkPresentationId(errors: string[], segments: readonly string[]): void {
  if (segments[2] !== 'e' && !isSlidesId(segments[2])) {
    errors.push('The presentation id in the URL is missing or malformed.');
  }
}

const pathSegments = ({ pathname }: URL): string[] => pathname.split('/').filter(Boolean);

function checkSlidesSegments(errors: string[], segments: readonly string[]): void {
  checkSlidesPath(errors, segments);
  checkPublishedId(errors, segments);
  checkPresentationId(errors, segments);
}

function slidesUrlFailures(url: URL): string[] {
  const errors: string[] = [];
  checkSlidesHost(errors, url);
  checkSlidesSegments(errors, pathSegments(url));
  return errors;
}

const googleSlidesSource = (presentationId: string, resourceKey: string | null): DeckSource =>
  resourceKey
    ? { kind: 'google-slides', presentationId, resourceKey }
    : { kind: 'google-slides', presentationId };

/** The source of a URL that `slidesUrlFailures` accepted. */
function slidesSource(url: URL): DeckSource {
  const segments = pathSegments(url);
  const { searchParams } = url;
  return segments[2] === 'e'
    ? { kind: 'google-slides-published', publishedId: segments[3] }
    : googleSlidesSource(segments[2], searchParams.get('resourcekey'));
}

function parseSlidesUrl(url: URL): GoogleSlidesUrlParse {
  const failures = slidesUrlFailures(url);
  return failures.length === 0 ? { source: slidesSource(url) } : { error: failures[0] };
}

const SLIDES_URL_UNPARSABLE =
  'Enter a URL such as https://docs.google.com/presentation/d/<id>/edit.';

/**
 * Parses a Google Slides URL into a deck source. Supported forms:
 * - https://docs.google.com/presentation/d/<id>/...[?resourcekey=<key>]
 * - https://docs.google.com/presentation/d/e/<publishedId>/pub...
 */
export function parseGoogleSlidesUrl(input: string): GoogleSlidesUrlParse {
  const url = parseUrl(input);
  return url === undefined ? { error: SLIDES_URL_UNPARSABLE } : parseSlidesUrl(url);
}

function checkSlidesUrlParse(errors: string[], parsed: GoogleSlidesUrlParse): void {
  if ('error' in parsed) {
    errors.push(parsed.error);
  }
}

export function slidesUrlError(input: string): string | undefined {
  const errors: string[] = [];
  checkNotBlank(errors, input, 'Enter the Google Slides URL.');
  checkSlidesUrlParse(errors, parseGoogleSlidesUrl(input));
  return firstOf(errors);
}

type FieldErrors = Partial<Record<DeckEntryField, string>>;

function reportField(errors: FieldErrors, field: DeckEntryField, message: string | undefined) {
  if (message !== undefined) {
    errors[field] = message;
  }
}

function reportCommonFields(errors: FieldErrors, fields: DeckEntryFields): void {
  reportField(errors, 'title', titleError(fields.title));
  reportField(errors, 'slug', slugError(fields.slug));
  reportField(errors, 'publishedDate', publishedDateError(fields.publishedDate));
}

function reportSlidesUrl(errors: FieldErrors, fields: DeckEntryFields): void {
  if (fields.kind === 'google-slides') {
    reportField(errors, 'slidesUrl', slidesUrlError(fields.slidesUrl));
  }
}

/** The first message of every invalid field among the fields the chosen source uses (the PDF is checked apart, it is a file). */
export function validateEntryFields(fields: DeckEntryFields): FieldErrors {
  const errors: FieldErrors = {};
  reportCommonFields(errors, fields);
  reportSlidesUrl(errors, fields);
  return errors;
}

export function linkTitleError(title: string): string | undefined {
  return title.trim().length === 0 ? 'Enter a link title.' : undefined;
}

function checkLinkUrlParsed(errors: string[], url: URL | undefined): void {
  if (url === undefined) {
    errors.push('Enter an https:// URL such as https://example.com.');
  }
}

function checkHttps(errors: string[], url: URL | undefined): void {
  if (url !== undefined && url.protocol !== 'https:') {
    errors.push('Use an https:// URL.');
  }
}

function checkHttpsUrl(errors: string[], url: URL | undefined): void {
  checkLinkUrlParsed(errors, url);
  checkHttps(errors, url);
}

export function linkUrlError(url: string): string | undefined {
  const errors: string[] = [];
  checkNotBlank(errors, url, 'Enter a URL.');
  checkHttpsUrl(errors, parseUrl(url));
  return firstOf(errors);
}

function checkYouTubeUrl(errors: string[], trimmedUrl: string): void {
  if (!isBlank(trimmedUrl) && !isYouTubeUrl(trimmedUrl)) {
    errors.push('Use a YouTube URL such as https://www.youtube.com/watch?v=<id>.');
  }
}

/** An empty recording means the deck has none. */
export function recordingUrlError(url: string): string | undefined {
  const errors: string[] = [];
  checkYouTubeUrl(errors, url.trim());
  return firstOf(errors);
}

function reportEdit(errors: DeckEditError[], field: DeckEditField, message: string | undefined) {
  if (message !== undefined) {
    errors.push({ field, message });
  }
}

function reportEditLink(errors: DeckEditError[], link: DeckLink, index: number): void {
  reportEdit(errors, `links.${index}.title`, linkTitleError(link.title));
  reportEdit(errors, `links.${index}.url`, linkUrlError(link.url));
}

function reportEditLinks(errors: DeckEditError[], fields: DeckEditFields): void {
  for (const [index, link] of fields.links.entries()) {
    reportEditLink(errors, link, index);
  }
}

function reportBasicEditFields(errors: DeckEditError[], fields: DeckEditFields): void {
  reportEdit(errors, 'title', titleError(fields.title));
  reportEdit(errors, 'slug', slugError(fields.slug));
  reportEdit(errors, 'publishedDate', publishedDateError(fields.publishedDate));
}

function reportEditRecording(errors: DeckEditError[], fields: DeckEditFields): void {
  reportEdit(errors, 'recording', recordingUrlError(fields.recording));
}

/** Every invalid field of an edit form submission, in field order. */
export function validateEditFields(fields: DeckEditFields): DeckEditError[] {
  const errors: DeckEditError[] = [];
  reportBasicEditFields(errors, fields);
  reportEditLinks(errors, fields);
  reportEditRecording(errors, fields);
  return errors;
}

/** A chosen file as each side can inspect it: the Worker reads its bytes, the form only its type and name. */
export interface PdfChoice {
  size: number;
  isPdf: boolean;
}

function checkPdfChosen(errors: string[], choice: PdfChoice | null): void {
  if (choice === null) {
    errors.push('Choose a PDF file.');
  }
}

function checkIsPdf(errors: string[], choice: PdfChoice | null): void {
  if (choice !== null && !choice.isPdf) {
    errors.push('The file is not a PDF.');
  }
}

function checkPdfNotEmpty(errors: string[], choice: PdfChoice | null): void {
  if (choice?.size === 0) {
    errors.push('The file is empty.');
  }
}

function checkPdfNotLarge(errors: string[], choice: PdfChoice | null): void {
  if (choice !== null && choice.size > MAX_PDF_BYTES) {
    errors.push(`The PDF is larger than ${MAX_PDF_BYTES / 1024 / 1024} MB.`);
  }
}

function checkPdfSize(errors: string[], choice: PdfChoice | null): void {
  checkPdfNotEmpty(errors, choice);
  checkPdfNotLarge(errors, choice);
}

/** The message for the PDF chosen for a deck (`null` for none), or `undefined` when it is acceptable. */
export function pdfEntryError(choice: PdfChoice | null): string | undefined {
  const errors: string[] = [];
  checkPdfChosen(errors, choice);
  checkIsPdf(errors, choice);
  checkPdfSize(errors, choice);
  return firstOf(errors);
}

function startsWith(bytes: Uint8Array, prefix: readonly number[]): boolean {
  return bytes.length >= prefix.length && prefix.every((value, index) => bytes[index] === value);
}

export const isPdf = (bytes: Uint8Array): boolean => startsWith(bytes, PDF_MAGIC);
export const isPng = (bytes: Uint8Array): boolean => startsWith(bytes, PNG_SIGNATURE);

/** The R2 file name of a PDF deck, derived from its slug and id and never from a client's file name. */
export function pdfFileName(deck: DeckRouteKey): string {
  const { slug } = deck;
  return `${slug}-${getDeckUrlId(deck)}.pdf`;
}

const TIME_CHAR_COUNT = 10;
const RANDOM_BYTE_COUNT = 10;

/** The 48-bit timestamp as `TIME_CHAR_COUNT` Crockford base 32 characters, most significant first. */
const encodeTime = (timestampMs: number): string =>
  Array.from(
    { length: TIME_CHAR_COUNT },
    (_, index) =>
      CROCKFORD_ALPHABET[Math.floor(timestampMs / 32 ** (TIME_CHAR_COUNT - 1 - index)) % 32],
  ).join('');

const toBits = (byte: number): string => byte.toString(2).padStart(8, '0');

/** The random bytes as a bit string cut into 5-bit groups; leftover bits are dropped. */
function encodeRandom(random: Uint8Array): string {
  const bits = Array.from(random.subarray(0, RANDOM_BYTE_COUNT), toBits).join('');
  return (bits.match(/.{5}/g) ?? [])
    .map((group) => CROCKFORD_ALPHABET[parseInt(group, 2)])
    .join('');
}

/** Generates a ULID: 48 bits of `timestampMs` and 80 random bits, in Crockford base 32. */
export function generateUlid(timestampMs: number, random: Uint8Array): string {
  return `${encodeTime(timestampMs)}${encodeRandom(random)}`;
}

function generateUlidWhere(timestampMs: number, accepts: (id: string) => boolean): string {
  const id = generateUlid(timestampMs, crypto.getRandomValues(new Uint8Array(RANDOM_BYTE_COUNT)));
  return accepts(id) ? id : generateUlidWhere(timestampMs, accepts);
}

/** Generates a ULID whose URL id (the last 8 characters) no existing deck uses. */
export function generateUniqueUlid(timestampMs: number, existing: readonly Deck[]): string {
  const usedUrlIds = new Set(existing.map((deck) => getDeckUrlId(deck)));
  return generateUlidWhere(timestampMs, (id) => !usedUrlIds.has(getDeckUrlId(id)));
}
