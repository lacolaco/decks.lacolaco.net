import type { Meta } from '@angular/platform-browser';
import {
  getDeckCanonicalUrl,
  getDeckThumbnailPath,
  SITE_NAME,
  SITE_ORIGIN,
  type Deck,
} from '../data/deck';

export const LIST_DESCRIPTION = 'lacolacoの発表資料置き場';

export type SocialPage = { kind: 'list' } | { kind: 'deck'; deck: Deck };

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** The Open Graph and Twitter card tags of a page, keyed by their `property` or `name`. */
export function socialTags(page: SocialPage): Record<string, string> {
  if (page.kind === 'list') {
    return {
      'og:type': 'website',
      'og:title': SITE_NAME,
      'og:url': `${SITE_ORIGIN}/`,
      'og:site_name': SITE_NAME,
      'og:description': LIST_DESCRIPTION,
      'twitter:card': 'summary',
    };
  }
  const { deck } = page;
  const title = collapse(deck.title);
  const description = deck.description ? collapse(deck.description) : '';
  return {
    'og:type': 'article',
    'og:title': title,
    'og:url': getDeckCanonicalUrl(deck),
    'og:site_name': SITE_NAME,
    'og:image': `${SITE_ORIGIN}${getDeckThumbnailPath(deck)}`,
    'og:image:alt': `${title} — Slide 1`,
    ...(description ? { 'og:description': description } : {}),
    'article:published_time': deck.publishedAt,
    'twitter:card': 'summary_large_image',
  };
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

/** Makes the head carry exactly `tags` and none of the other social tags; `null` clears them. */
export function applySocialTags(
  meta: Pick<Meta, 'updateTag' | 'removeTag'>,
  tags: Record<string, string> | null,
): void {
  for (const key of ALL_KEYS) {
    const attr = key.startsWith('twitter:') ? 'name' : 'property';
    const selector = `${attr}="${key}"`;
    const content = tags?.[key];
    if (content === undefined) {
      meta.removeTag(selector);
    } else {
      meta.updateTag({ [attr]: key, content }, selector);
    }
  }
}
