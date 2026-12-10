import { descriptionText } from './deck-description';

export type DeckSource =
  | { kind: 'google-slides'; presentationId: string; resourceKey?: string }
  | { kind: 'google-slides-published'; publishedId: string }
  | { kind: 'pdf'; file: string };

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
export const AUTHOR = { name: 'lacolaco', url: 'https://lacolaco.net' } as const;

const ULID_PATTERN = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_8601_JST_PATTERN = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?\+09:00$/;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function getDeckUrlId(deckOrId: Pick<Deck, 'id'> | string): string {
  const id = typeof deckOrId === 'string' ? deckOrId : deckOrId.id;
  return id.slice(-8).toLowerCase();
}

export function getDeckRouteSegment(deck: Pick<Deck, 'slug' | 'id'>): string {
  return `${deck.slug}-${getDeckUrlId(deck)}`;
}

export function getDeckPath(deck: Pick<Deck, 'slug' | 'id'>): string {
  return `/${getDeckRouteSegment(deck)}`;
}

export function getDeckCanonicalUrl(deck: Pick<Deck, 'slug' | 'id'>): string {
  return `${SITE_ORIGIN}${getDeckPath(deck)}`;
}

export function getDeckEmbedUrl(source: DeckSource): string | null {
  switch (source.kind) {
    case 'google-slides': {
      const baseUrl = `https://docs.google.com/presentation/d/${source.presentationId}/embed`;
      return source.resourceKey
        ? `${baseUrl}?resourcekey=${encodeURIComponent(source.resourceKey)}`
        : baseUrl;
    }
    case 'google-slides-published':
      return `https://docs.google.com/presentation/d/e/${source.publishedId}/embed`;
    case 'pdf':
      return null;
  }
}

export function getDeckPdfUrl(source: DeckSource): string | null {
  return source.kind === 'pdf' ? `/pdf/${source.file}` : null;
}

export function getDeckThumbnailPath(deck: Pick<Deck, 'id' | 'source'>): string {
  if (deck.source.kind === 'pdf') {
    const stem = deck.source.file.replace(/\.pdf$/i, '');
    return `/pdf/${stem}.png`;
  }
  return `/thumbnails/${getDeckUrlId(deck)}.png`;
}

export function formatDeckDate(publishedAt: string): string {
  const timestamp = Date.parse(publishedAt);
  if (!Number.isFinite(timestamp)) {
    throw new Error(`Invalid publishedAt timestamp: ${publishedAt}`);
  }
  return new Date(timestamp + JST_OFFSET_MS).toISOString().slice(0, 10);
}

const collapseWhitespace = (text: string): string => text.replace(/\s+/g, ' ').trim();

const ownDescription = (deck: Deck): string =>
  deck.description ? descriptionText(deck.description) : '';

/** The deck's own description, or one generated from its title and publish date. */
export function deckDescription(deck: Deck): string {
  const own = ownDescription(deck);
  return (
    own ||
    `${collapseWhitespace(deck.title)} — ${AUTHOR.name}の発表資料 (${formatDeckDate(deck.publishedAt)})`
  );
}

/** The schema.org `PresentationDigitalDocument` of a deck page. */
export function deckStructuredData(deck: Deck): Record<string, unknown> {
  const description = ownDescription(deck);
  return {
    '@context': 'https://schema.org',
    '@type': 'PresentationDigitalDocument',
    name: collapseWhitespace(deck.title),
    datePublished: deck.publishedAt,
    author: { '@type': 'Person', name: AUTHOR.name, url: AUTHOR.url },
    url: getDeckCanonicalUrl(deck),
    image: `${SITE_ORIGIN}${getDeckThumbnailPath(deck)}`,
    ...(description ? { description } : {}),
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
  if (!match) {
    return false;
  }
  const timestamp = Date.parse(publishedAt);
  if (!Number.isFinite(timestamp)) {
    return false;
  }
  return formatDeckDate(publishedAt) === match[1];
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

export function validateDecks(decks: readonly Deck[]): string[] {
  const errors: string[] = [];
  const seenUrlIds = new Map<string, string>();

  for (const [index, deck] of decks.entries()) {
    const label = deck.title ? `"${deck.title}" (#${index})` : `deck #${index}`;

    if (!isValidUlid(deck.id)) {
      errors.push(`Invalid ULID for ${label}: ${deck.id}`);
    } else {
      const urlId = getDeckUrlId(deck.id);
      const existing = seenUrlIds.get(urlId);
      if (existing) {
        errors.push(`URL id collision "${urlId}" between ${existing} and ${label}`);
      } else {
        seenUrlIds.set(urlId, label);
      }
    }

    if (!isValidSlug(deck.slug)) {
      errors.push(`Invalid slug for ${label}: ${deck.slug}`);
    }

    if (!isValidPublishedAt(deck.publishedAt)) {
      errors.push(`Invalid publishedAt for ${label}: ${deck.publishedAt}`);
    }

    if (deck.title.trim().length === 0) {
      errors.push(`Empty title for deck #${index}`);
    }

    if (deck.description?.trim().length === 0) {
      errors.push(`Empty description for ${label}`);
    }

    if (deck.links?.length === 0) {
      errors.push(`Empty links for ${label}; omit the field instead`);
    }
    for (const [linkIndex, link] of (deck.links ?? []).entries()) {
      if (link.title.trim().length === 0) {
        errors.push(`Empty link title for ${label} (link #${linkIndex})`);
      }
      if (!isAbsoluteHttpUrl(link.url)) {
        errors.push(`Invalid link url for ${label} (link #${linkIndex}): ${link.url}`);
      }
    }

    if (deck.recording !== undefined && !isYouTubeUrl(deck.recording)) {
      errors.push(`Invalid recording url for ${label}: ${deck.recording}`);
    }

    switch (deck.source.kind) {
      case 'google-slides':
        if (deck.source.presentationId.trim().length === 0) {
          errors.push(`Empty presentationId for ${label}`);
        }
        if (deck.source.resourceKey?.trim().length === 0) {
          errors.push(`Empty resourceKey for ${label}`);
        }
        break;
      case 'google-slides-published':
        if (deck.source.publishedId.trim().length === 0) {
          errors.push(`Empty publishedId for ${label}`);
        }
        break;
      case 'pdf':
        if (deck.source.file.trim().length === 0) {
          errors.push(`Empty file for ${label}`);
        }
        break;
    }
  }

  return errors;
}
