import { descriptionText } from './deck-description';

export interface GoogleSlidesSource {
  kind: 'google-slides';
  presentationId: string;
  resourceKey?: string;
}

export interface PublishedSlidesSource {
  kind: 'google-slides-published';
  publishedId: string;
}

export interface PdfSource {
  kind: 'pdf';
  file: string;
}

export type DeckSource = GoogleSlidesSource | PublishedSlidesSource | PdfSource;

export interface DeckLink {
  title: string;
  url: string;
}

export interface Deck {
  id: string;
  slug: string;
  title: string;
  publishedAt: string;
  source: DeckSource;
  description?: string;
  links?: DeckLink[];
  /** The event's official recording of the talk, a YouTube URL (`isYouTubeUrl`), kept apart from the related links. */
  recording?: string;
}

/** What the Worker hands to the server-side render of a request (`REQUEST_CONTEXT`). */
export interface DeckRequestContext {
  decks: readonly Deck[];
}

export const SITE_ORIGIN = 'https://decks.lacolaco.net';
export const SITE_NAME = 'lacolaco://decks';
export const SITE_DESCRIPTION = 'lacolacoの発表資料置き場';
export const AUTHOR = { name: 'lacolaco', url: 'https://lacolaco.net' } as const;

const ULID_PATTERN = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_8601_JST_PATTERN = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?\+09:00$/;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** A deck, or the id of one. */
export type DeckOrId = Pick<Deck, 'id'> | string;
/** What the public URL of a deck is made of. */
export type DeckRouteKey = Pick<Deck, 'slug' | 'id'>;
/** What the thumbnail path of a deck is made of. */
export type DeckThumbnailKey = Pick<Deck, 'id' | 'source'>;

export function getDeckUrlId(deckOrId: DeckOrId): string {
  const id = typeof deckOrId === 'string' ? deckOrId : deckOrId.id;
  return id.slice(-8).toLowerCase();
}

export function getDeckRouteSegment(deck: DeckRouteKey): string {
  const { slug } = deck;
  return `${slug}-${getDeckUrlId(deck)}`;
}

export function getDeckPath(deck: DeckRouteKey): string {
  return `/${getDeckRouteSegment(deck)}`;
}

export function getDeckCanonicalUrl(deck: DeckRouteKey): string {
  return `${SITE_ORIGIN}${getDeckPath(deck)}`;
}

/** One handler per source kind, so that adding a kind to `DeckSource` fails to compile until it is handled. */
type SourceHandlers<Args extends unknown[], Result> = {
  [Source in DeckSource as Source['kind']]: (source: Source, ...args: Args) => Result;
};
type SourceHandler<Args extends unknown[], Result> = (source: DeckSource, ...args: Args) => Result;

// The mapped type guarantees that the handler of `kind` takes exactly the source of that kind.
const handlerOf = <Args extends unknown[], Result>(
  handlers: SourceHandlers<Args, Result>,
  { kind }: DeckSource,
): SourceHandler<Args, Result> => handlers[kind] as SourceHandler<Args, Result>;

function dispatchBySource<Args extends unknown[], Result>(
  handlers: SourceHandlers<Args, Result>,
  source: DeckSource,
  ...args: Args
): Result {
  return handlerOf(handlers, source)(source, ...args);
}

function googleSlidesEmbedUrl({ presentationId, resourceKey }: GoogleSlidesSource): string {
  const baseUrl = `https://docs.google.com/presentation/d/${presentationId}/embed`;
  return resourceKey ? `${baseUrl}?resourcekey=${encodeURIComponent(resourceKey)}` : baseUrl;
}

const EMBED_URLS: SourceHandlers<[], string | null> = {
  'google-slides': googleSlidesEmbedUrl,
  'google-slides-published': ({ publishedId }) =>
    `https://docs.google.com/presentation/d/e/${publishedId}/embed`,
  pdf: () => null,
};

export function getDeckEmbedUrl(source: DeckSource): string | null {
  return dispatchBySource(EMBED_URLS, source);
}

export function getDeckPdfUrl(source: DeckSource): string | null {
  return source.kind === 'pdf' ? `/pdf/${source.file}` : null;
}

const hostedThumbnailPath = (_source: DeckSource, urlId: string): string =>
  `/thumbnails/${urlId}.png`;

const THUMBNAIL_PATHS: SourceHandlers<[string], string> = {
  'google-slides': hostedThumbnailPath,
  'google-slides-published': hostedThumbnailPath,
  pdf: ({ file }) => `/pdf/${file.replace(/\.pdf$/i, '')}.png`,
};

export function getDeckThumbnailPath(deck: DeckThumbnailKey): string {
  const { source } = deck;
  return dispatchBySource(THUMBNAIL_PATHS, source, getDeckUrlId(deck));
}

function assertValidTimestamp(publishedAt: string, timestamp: number): void {
  if (!Number.isFinite(timestamp)) {
    throw new Error(`Invalid publishedAt timestamp: ${publishedAt}`);
  }
}

export function formatDeckDate(publishedAt: string): string {
  const timestamp = Date.parse(publishedAt);
  assertValidTimestamp(publishedAt, timestamp);
  return new Date(timestamp + JST_OFFSET_MS).toISOString().slice(0, 10);
}

const collapseWhitespace = (text: string): string => text.replace(/\s+/g, ' ').trim();

const ownDescription = (deck: Deck): string =>
  deck.description ? descriptionText(deck.description) : '';

const generatedDescription = ({ title, publishedAt }: Deck): string =>
  `${collapseWhitespace(title)} — ${AUTHOR.name}の発表資料 (${formatDeckDate(publishedAt)})`;

/** The deck's own description, or one generated from its title and publish date. */
export function deckDescription(deck: Deck): string {
  return ownDescription(deck) || generatedDescription(deck);
}

const schemaHeader = ({ title, publishedAt }: Deck) => ({
  '@context': 'https://schema.org',
  '@type': 'PresentationDigitalDocument',
  name: collapseWhitespace(title),
  datePublished: publishedAt,
});

const schemaLocation = (deck: Deck) => ({
  url: getDeckCanonicalUrl(deck),
  image: `${SITE_ORIGIN}${getDeckThumbnailPath(deck)}`,
});

const schemaDescription = (description: string) => (description ? { description } : {});

/** The schema.org `PresentationDigitalDocument` of a deck page. */
export function deckStructuredData(deck: Deck): Record<string, unknown> {
  return {
    ...schemaHeader(deck),
    author: { '@type': 'Person', name: AUTHOR.name, url: AUTHOR.url },
    ...schemaLocation(deck),
    ...schemaDescription(ownDescription(deck)),
  };
}

export function sortDecksNewestFirst(decks: readonly Deck[]): Deck[] {
  return [...decks].sort(
    (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt) || b.id.localeCompare(a.id),
  );
}

export function isValidUlid(id: string): boolean {
  return ULID_PATTERN.test(id);
}

export function isValidSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug);
}

export function isValidPublishedAt(publishedAt: string): boolean {
  const match = ISO_8601_JST_PATTERN.exec(publishedAt);
  return (
    match !== null &&
    Number.isFinite(Date.parse(publishedAt)) &&
    formatDeckDate(publishedAt) === match[1]
  );
}

export function isAbsoluteHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

const YOUTUBE_HOSTS = new Set(['www.youtube.com', 'youtube.com', 'm.youtube.com', 'youtu.be']);

/** An https URL on YouTube, the only place the recordings are published. */
export function isYouTubeUrl(value: string): boolean {
  try {
    const { protocol, hostname } = new URL(value);
    return protocol === 'https:' && YOUTUBE_HOSTS.has(hostname);
  } catch {
    return false;
  }
}

const isBlank = (text: string | undefined): boolean => text?.trim().length === 0;

const deckLabel = ({ title }: Deck, index: number): string =>
  title ? `"${title}" (#${index})` : `deck #${index}`;

function checkInvalidUlid(errors: string[], deck: Deck, label: string): void {
  if (!isValidUlid(deck.id)) {
    errors.push(`Invalid ULID for ${label}: ${deck.id}`);
  }
}

function reportCollision(
  errors: string[],
  urlId: string,
  existing: string | undefined,
  label: string,
) {
  if (existing) {
    errors.push(`URL id collision "${urlId}" between ${existing} and ${label}`);
  }
}

/** The first deck to use a URL id keeps it, so every later one is reported against it. */
function registerUrlId(
  errors: string[],
  id: string,
  label: string,
  seenUrlIds: Map<string, string>,
) {
  const urlId = getDeckUrlId(id);
  const existing = seenUrlIds.get(urlId);
  seenUrlIds.set(urlId, existing ?? label);
  reportCollision(errors, urlId, existing, label);
}

function checkUrlIdCollision(
  errors: string[],
  deck: Deck,
  label: string,
  seenUrlIds: Map<string, string>,
): void {
  if (isValidUlid(deck.id)) {
    registerUrlId(errors, deck.id, label, seenUrlIds);
  }
}

function checkSlug(errors: string[], deck: Deck, label: string): void {
  if (!isValidSlug(deck.slug)) {
    errors.push(`Invalid slug for ${label}: ${deck.slug}`);
  }
}

function checkPublishedAt(errors: string[], deck: Deck, label: string): void {
  if (!isValidPublishedAt(deck.publishedAt)) {
    errors.push(`Invalid publishedAt for ${label}: ${deck.publishedAt}`);
  }
}

function checkTitle(errors: string[], deck: Deck, index: number): void {
  if (isBlank(deck.title)) {
    errors.push(`Empty title for deck #${index}`);
  }
}

function checkDescription(errors: string[], deck: Deck, label: string): void {
  if (isBlank(deck.description)) {
    errors.push(`Empty description for ${label}`);
  }
}

function checkLinksNotEmpty(
  errors: string[],
  links: readonly DeckLink[] | undefined,
  label: string,
) {
  if (links?.length === 0) {
    errors.push(`Empty links for ${label}; omit the field instead`);
  }
}

function checkLinkTitle(errors: string[], link: DeckLink, where: string): void {
  if (isBlank(link.title)) {
    errors.push(`Empty link title for ${where}`);
  }
}

function checkLinkUrl(errors: string[], link: DeckLink, where: string): void {
  if (!isAbsoluteHttpUrl(link.url)) {
    errors.push(`Invalid link url for ${where}: ${link.url}`);
  }
}

function checkLink(errors: string[], link: DeckLink, label: string, linkIndex: number): void {
  const where = `${label} (link #${linkIndex})`;
  checkLinkTitle(errors, link, where);
  checkLinkUrl(errors, link, where);
}

function checkLinks(errors: string[], deck: Deck, label: string): void {
  const { links } = deck;
  checkLinksNotEmpty(errors, links, label);
  for (const [linkIndex, link] of (links ?? []).entries()) {
    checkLink(errors, link, label, linkIndex);
  }
}

function checkRecording(errors: string[], deck: Deck, label: string): void {
  if (deck.recording !== undefined && !isYouTubeUrl(deck.recording)) {
    errors.push(`Invalid recording url for ${label}: ${deck.recording}`);
  }
}

function checkPresentationId(errors: string[], source: GoogleSlidesSource, label: string): void {
  if (isBlank(source.presentationId)) {
    errors.push(`Empty presentationId for ${label}`);
  }
}

function checkResourceKey(errors: string[], source: GoogleSlidesSource, label: string): void {
  if (isBlank(source.resourceKey)) {
    errors.push(`Empty resourceKey for ${label}`);
  }
}

function checkPublishedId(errors: string[], source: PublishedSlidesSource, label: string): void {
  if (isBlank(source.publishedId)) {
    errors.push(`Empty publishedId for ${label}`);
  }
}

function checkPdfFile(errors: string[], source: PdfSource, label: string): void {
  if (isBlank(source.file)) {
    errors.push(`Empty file for ${label}`);
  }
}

function checkGoogleSlides(errors: string[], source: GoogleSlidesSource, label: string): void {
  checkPresentationId(errors, source, label);
  checkResourceKey(errors, source, label);
}

const SOURCE_CHECKS: SourceHandlers<[string[], string], void> = {
  'google-slides': (source, errors, label) => {
    checkGoogleSlides(errors, source, label);
  },
  'google-slides-published': (source, errors, label) => {
    checkPublishedId(errors, source, label);
  },
  pdf: (source, errors, label) => {
    checkPdfFile(errors, source, label);
  },
};

function checkReferences(errors: string[], deck: Deck, label: string): void {
  const { source } = deck;
  checkLinks(errors, deck, label);
  checkRecording(errors, deck, label);
  dispatchBySource(SOURCE_CHECKS, source, errors, label);
}

function checkIdentity(
  errors: string[],
  deck: Deck,
  label: string,
  seenUrlIds: Map<string, string>,
): void {
  checkInvalidUlid(errors, deck, label);
  checkUrlIdCollision(errors, deck, label, seenUrlIds);
  checkSlug(errors, deck, label);
  checkPublishedAt(errors, deck, label);
}

function checkDeck(
  errors: string[],
  deck: Deck,
  index: number,
  seenUrlIds: Map<string, string>,
): void {
  const label = deckLabel(deck, index);
  checkIdentity(errors, deck, label, seenUrlIds);
  checkTitle(errors, deck, index);
  checkDescription(errors, deck, label);
  checkReferences(errors, deck, label);
}

export function validateDecks(decks: readonly Deck[]): string[] {
  const errors: string[] = [];
  const seenUrlIds = new Map<string, string>();
  for (const [index, deck] of decks.entries()) {
    checkDeck(errors, deck, index, seenUrlIds);
  }
  return errors;
}
