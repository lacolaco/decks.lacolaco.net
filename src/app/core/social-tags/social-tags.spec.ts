import { describe, expect, it } from 'vitest';
import { SITE_DESCRIPTION, SITE_NAME, SITE_ORIGIN, type Deck } from '../../../data/deck/deck';
import { socialTags } from './social-tags';

const base: Deck = {
  id: '01M28FQ3C0TXES7SP9MH6W7EY1',
  slug: 'fixture',
  title: 'Fixture',
  publishedAt: '2026-09-12T00:00:00+09:00',
  source: { kind: 'google-slides', presentationId: 'abc' },
};

describe('socialTags', () => {
  it('describes the list page without an image', () => {
    expect(socialTags({ kind: 'list' })).toEqual({
      'og:type': 'website',
      'og:title': SITE_NAME,
      'og:url': `${SITE_ORIGIN}/`,
      'og:site_name': SITE_NAME,
      'og:description': SITE_DESCRIPTION,
      'twitter:card': 'summary',
    });
  });

  it('describes a Google Slides deck with its thumbnail', () => {
    expect(socialTags({ kind: 'deck', deck: base })).toEqual({
      'og:type': 'article',
      'og:title': 'Fixture',
      'og:url': `${SITE_ORIGIN}/fixture-mh6w7ey1`,
      'og:site_name': SITE_NAME,
      'og:image': `${SITE_ORIGIN}/thumbnails/mh6w7ey1.png`,
      'og:image:alt': 'Fixture — Slide 1',
      'og:description': 'Fixture — lacolacoの発表資料 (2026-09-12)',
      'article:published_time': base.publishedAt,
      'twitter:card': 'summary_large_image',
    });
  });

  it('uses the PDF thumbnail of a PDF deck', () => {
    const deck: Deck = { ...base, source: { kind: 'pdf', file: 'talk.pdf' } };
    expect(socialTags({ kind: 'deck', deck })['og:image']).toBe(`${SITE_ORIGIN}/pdf/talk.png`);
  });

  it('keeps escaping-prone text raw and collapses whitespace', () => {
    const deck: Deck = {
      ...base,
      title: 'A "quoted" <b> & \n  more',
      description: 'Line one\n\n  line "two" <b> & more  ',
    };
    const tags = socialTags({ kind: 'deck', deck });
    expect(tags['og:title']).toBe('A "quoted" <b> & more');
    expect(tags['og:image:alt']).toBe('A "quoted" <b> & more — Slide 1');
    expect(tags['og:description']).toBe('Line one line "two" & more');
  });
});
