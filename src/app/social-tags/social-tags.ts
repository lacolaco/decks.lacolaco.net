import type { Meta } from '@angular/platform-browser';
import {
  deckDescription,
  getDeckCanonicalUrl,
  getDeckThumbnailPath,
  SITE_NAME,
  SITE_ORIGIN,
  type Deck,
} from '../../data/deck/deck';

export const LIST_DESCRIPTION = 'lacolacoの発表資料置き場';

export type SocialPage = { kind: 'list' } | { kind: 'deck'; deck: Deck };

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();

const LIST_TAGS: Record<string, string> = {
  'og:type': 'website',
  'og:title': SITE_NAME,
  'og:url': `${SITE_ORIGIN}/`,
  'og:site_name': SITE_NAME,
  'og:description': LIST_DESCRIPTION,
  'twitter:card': 'summary',
};

const ARTICLE_TAGS: Record<string, string> = {
  'og:type': 'article',
  'og:site_name': SITE_NAME,
  'twitter:card': 'summary_large_image',
};

function textTags(deck: Deck): Record<string, string> {
  const { title, publishedAt } = deck;
  return {
    'og:title': collapse(title),
    'og:description': deckDescription(deck),
    'article:published_time': publishedAt,
  };
}

function mediaTags(deck: Deck): Record<string, string> {
  const { title } = deck;
  return {
    'og:url': getDeckCanonicalUrl(deck),
    'og:image': `${SITE_ORIGIN}${getDeckThumbnailPath(deck)}`,
    'og:image:alt': `${collapse(title)} — Slide 1`,
  };
}

function deckTags(deck: Deck): Record<string, string> {
  return { ...ARTICLE_TAGS, ...textTags(deck), ...mediaTags(deck) };
}

/** The Open Graph and Twitter card tags of a page, keyed by their `property` or `name`. */
export function socialTags(page: SocialPage): Record<string, string> {
  return page.kind === 'list' ? { ...LIST_TAGS } : deckTags(page.deck);
}

const ALL_KEYS = [
  'og:type',
  'og:title',
  'og:url',
  'og:site_name',
  'og:image',
  'og:image:alt',
  'og:description',
  'article:published_time',
  'twitter:card',
];

type MetaWriter = Pick<Meta, 'updateTag' | 'removeTag'>;

function tagAttribute(key: string): string {
  return key.startsWith('twitter:') ? 'name' : 'property';
}

function tagSelector(key: string): string {
  return `${tagAttribute(key)}="${key}"`;
}

function setTag(meta: MetaWriter, key: string, content: string): void {
  meta.updateTag({ [tagAttribute(key)]: key, content }, tagSelector(key));
}

function clearTag(meta: MetaWriter, key: string): void {
  meta.removeTag(tagSelector(key));
}

function setGivenTags(meta: MetaWriter, given: Record<string, string>): void {
  for (const key of ALL_KEYS.filter((candidate) => candidate in given)) {
    setTag(meta, key, given[key]);
  }
}

function clearMissingTags(meta: MetaWriter, given: Record<string, string>): void {
  for (const key of ALL_KEYS.filter((candidate) => !(candidate in given))) {
    clearTag(meta, key);
  }
}

/** Makes the head carry exactly `tags` and none of the other social tags; `null` clears them. */
export function applySocialTags(meta: MetaWriter, tags: Record<string, string> | null): void {
  const given = tags ?? {};
  setGivenTags(meta, given);
  clearMissingTags(meta, given);
}
