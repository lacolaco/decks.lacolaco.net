import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';
import {
  deckDescription,
  deckStructuredData,
  getDeckCanonicalUrl,
  getDeckPath,
  SITE_ORIGIN,
  type Deck,
} from '../data/deck/deck';
import { FIXTURE_DECKS } from '../data/deck/deck.fixture';
import { DECKS } from './core/decks/decks';
import { App } from './app';
import { routes } from './app.routes';
import { socialTags } from './core/social-tags/social-tags';

describe('app routes canonical link', () => {
  afterEach(() => {
    const doc = TestBed.inject(DOCUMENT);
    for (const link of Array.from(doc.head.querySelectorAll('link[rel="canonical"]'))) {
      link.parentNode?.removeChild(link);
    }
  });

  function canonicalHrefs(doc: Document): (string | null)[] {
    return Array.from(doc.head.querySelectorAll('link[rel="canonical"]')).map((link) =>
      link.getAttribute('href'),
    );
  }

  it('sets and updates a single canonical link across list and deck navigation', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), { provide: DECKS, useValue: FIXTURE_DECKS }],
    });

    const router = TestBed.inject(Router);
    const doc = TestBed.inject(DOCUMENT);

    const firstDeck = FIXTURE_DECKS[0];
    const secondDeck = FIXTURE_DECKS[1];

    await router.navigateByUrl('/');
    expect(canonicalHrefs(doc)).toEqual([`${SITE_ORIGIN}/`]);

    await router.navigateByUrl(getDeckPath(firstDeck));
    expect(canonicalHrefs(doc)).toEqual([getDeckCanonicalUrl(firstDeck)]);

    await router.navigateByUrl(getDeckPath(secondDeck));
    expect(canonicalHrefs(doc)).toEqual([getDeckCanonicalUrl(secondDeck)]);

    await router.navigateByUrl('/');
    expect(canonicalHrefs(doc)).toEqual([`${SITE_ORIGIN}/`]);

    await router.navigateByUrl('/unknown-deck-00000000');
    expect(canonicalHrefs(doc)).toEqual([]);
  });
});

describe('app routes document title', () => {
  it('titles the list page lacolaco://decks and a deck page with the deck title only', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), { provide: DECKS, useValue: FIXTURE_DECKS }],
    });

    const router = TestBed.inject(Router);
    const doc = TestBed.inject(DOCUMENT);

    await router.navigateByUrl('/');
    expect(doc.title).toBe('lacolaco://decks');

    for (const deck of FIXTURE_DECKS) {
      await router.navigateByUrl(getDeckPath(deck));
      // `document.title` collapses runs of whitespace, as browsers show it in the tab.
      expect(doc.title).toBe(deck.title.replace(/\s+/g, ' ').trim());
    }
  });
});

describe('app routes meta description', () => {
  const described: Deck = {
    ...FIXTURE_DECKS[0],
    id: '01M28FQ3C071G50PVT7FV1RPBE',
    slug: 'fixture-described',
    description: 'Line one\n\n  line "two" <b> & more  ',
  };
  const plain: Deck = {
    ...FIXTURE_DECKS[0],
    id: '01M28FQ3C071G50PVT7FV1RPBF',
    slug: 'fixture-plain',
  };
  afterEach(() => {
    const doc = TestBed.inject(DOCUMENT);
    for (const tag of Array.from(doc.head.querySelectorAll('meta[name="description"]'))) {
      tag.remove();
    }
  });

  function descriptions(doc: Document): (string | null)[] {
    return Array.from(doc.head.querySelectorAll('meta[name="description"]')).map((tag) =>
      tag.getAttribute('content'),
    );
  }

  it('keeps one tag updated across list, described deck, plain deck and list', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: DECKS, useValue: [...FIXTURE_DECKS, described, plain] },
      ],
    });
    const router = TestBed.inject(Router);
    const doc = TestBed.inject(DOCUMENT);

    await router.navigateByUrl('/');
    expect(descriptions(doc)).toEqual(['lacolacoの発表資料置き場']);

    await router.navigateByUrl(getDeckPath(described));
    expect(descriptions(doc)).toEqual(['Line one line "two" & more']);

    await router.navigateByUrl(getDeckPath(plain));
    expect(descriptions(doc)).toEqual([deckDescription(plain)]);

    await router.navigateByUrl('/');
    expect(descriptions(doc)).toEqual(['lacolacoの発表資料置き場']);
  });
});

describe('app routes structured data', () => {
  const tricky: Deck = {
    ...FIXTURE_DECKS[0],
    id: '01M28FQ3C071G50PVT7FV1RPBE',
    slug: 'fixture-tricky',
    title: 'Evil "quoted" </script><b> & more',
    description: 'Own description',
  };
  afterEach(() => {
    const doc = TestBed.inject(DOCUMENT);
    for (const tag of Array.from(doc.head.querySelectorAll('script[type="application/ld+json"]'))) {
      tag.remove();
    }
  });

  it('keeps one block across deck, deck, list and an unknown URL', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), { provide: DECKS, useValue: [...FIXTURE_DECKS, tricky] }],
    });
    const router = TestBed.inject(Router);
    const doc = TestBed.inject(DOCUMENT);
    const blocks = () =>
      Array.from(doc.head.querySelectorAll('script[type="application/ld+json"]')).map(
        (tag) => tag.textContent,
      );

    await router.navigateByUrl(getDeckPath(tricky));
    expect(blocks().length).toBe(1);
    expect(blocks()[0]).not.toContain('<');
    expect(JSON.parse(blocks()[0])).toEqual(deckStructuredData(tricky));

    await router.navigateByUrl(getDeckPath(FIXTURE_DECKS[1]));
    expect(blocks().length).toBe(1);
    expect(JSON.parse(blocks()[0])).toEqual(deckStructuredData(FIXTURE_DECKS[1]));

    await router.navigateByUrl('/');
    expect(blocks()).toEqual([]);

    await router.navigateByUrl(getDeckPath(FIXTURE_DECKS[0]));
    expect(blocks().length).toBe(1);

    await router.navigateByUrl('/unknown-deck-00000000');
    expect(blocks()).toEqual([]);
  });
});

describe('app routes social tags', () => {
  const described: Deck = {
    ...FIXTURE_DECKS[0],
    id: '01M28FQ3C071G50PVT7FV1RPBE',
    slug: 'fixture-described',
    title: 'Fixture "quoted" <b> & more',
    description: 'Line one\n\n  line two',
  };
  function socialTagList(doc: Document): string[] {
    return Array.from(
      doc.head.querySelectorAll(
        'meta[property^="og:"], meta[property^="article:"], meta[name^="twitter:"]',
      ),
    ).map(
      (tag) =>
        `${tag.getAttribute('property') ?? tag.getAttribute('name')}=${tag.getAttribute('content')}`,
    );
  }

  it('keeps exactly one set across list, deck, deck, list and an unknown deck', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: DECKS, useValue: [...FIXTURE_DECKS, described] },
      ],
    });
    const router = TestBed.inject(Router);
    const doc = TestBed.inject(DOCUMENT);
    const keys = (tags: string[]) => tags.map((tag) => tag.split('=')[0]).sort();
    const expectedKeys = (page: Parameters<typeof socialTags>[0]) =>
      Object.keys(socialTags(page)).sort();

    await router.navigateByUrl('/');
    expect(keys(socialTagList(doc))).toEqual(expectedKeys({ kind: 'list' }));
    expect(socialTagList(doc)).toContain(`og:url=${SITE_ORIGIN}/`);

    await router.navigateByUrl(getDeckPath(described));
    expect(keys(socialTagList(doc))).toEqual(expectedKeys({ kind: 'deck', deck: described }));
    expect(socialTagList(doc)).toContain('og:title=Fixture "quoted" <b> & more');
    expect(socialTagList(doc)).toContain('og:description=Line one line two');

    await router.navigateByUrl(getDeckPath(FIXTURE_DECKS[1]));
    expect(keys(socialTagList(doc))).toEqual(
      expectedKeys({ kind: 'deck', deck: FIXTURE_DECKS[1] }),
    );
    expect(socialTagList(doc)).not.toContain('og:description=Line one line two');

    await router.navigateByUrl('/');
    expect(socialTagList(doc).sort()).toEqual(
      Object.entries(socialTags({ kind: 'list' }))
        .map(([k, v]) => `${k}=${v}`)
        .sort(),
    );

    await router.navigateByUrl('/unknown-deck-00000000');
    expect(socialTagList(doc)).toEqual([]);
  });
});

describe('app routes social tags on the not-found page', () => {
  it('leaves no social tag after navigating from a deck page to an unknown URL', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), { provide: DECKS, useValue: FIXTURE_DECKS }],
    });
    const router = TestBed.inject(Router);
    const doc = TestBed.inject(DOCUMENT);
    const socialCount = () =>
      doc.head.querySelectorAll(
        'meta[property^="og:"], meta[property^="article:"], meta[name^="twitter:"]',
      ).length;

    await router.navigateByUrl(getDeckPath(FIXTURE_DECKS[0]));
    expect(socialCount()).toBeGreaterThan(0);

    await router.navigateByUrl('/no-such-page');
    expect(socialCount()).toBe(0);
  });
});

describe('app routes not found', () => {
  afterEach(() => {
    const doc = TestBed.inject(DOCUMENT);
    for (const tag of Array.from(doc.head.querySelectorAll('meta[name="robots"]'))) {
      tag.remove();
    }
  });

  it('shows the not-found view for unknown paths and unknown deck slugs, and only there', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), { provide: DECKS, useValue: FIXTURE_DECKS }],
    });
    const router = TestBed.inject(Router);
    const doc = TestBed.inject(DOCUMENT);
    const fixture = TestBed.createComponent(App);
    const robots = () =>
      Array.from(doc.head.querySelectorAll('meta[name="robots"]')).map((tag) =>
        tag.getAttribute('content'),
      );

    for (const path of ['/a/b/c', '/unknown-deck-00000000', '/404']) {
      await router.navigateByUrl(path);
      await fixture.whenStable();
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelector('h1')?.textContent).toBe('Page not found');
      expect(element.querySelector('main a')?.getAttribute('href')).toBe('/');
      expect(element.querySelector('.site-title-link')?.getAttribute('href')).toBe('/');
      expect(doc.title).toBe('Page not found');
      expect(robots()).toEqual(['noindex']);
    }

    await router.navigateByUrl('/');
    await fixture.whenStable();
    expect(doc.title).toBe('lacolaco://decks');
    expect(robots()).toEqual([]);
    expect((fixture.nativeElement as HTMLElement).querySelector('.deck-card')).not.toBeNull();
  });

  it('routes /admin/decks/:urlId to Edit deck for a known urlId and 404 for an unknown urlId', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes), { provide: DECKS, useValue: FIXTURE_DECKS }],
    });
    const router = TestBed.inject(Router);
    const doc = TestBed.inject(DOCUMENT);
    const fixture = TestBed.createComponent(App);

    await router.navigateByUrl('/admin/decks/mh6w7ey1');
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('h1')?.textContent.trim()).toBe('Edit deck');
    expect(doc.title).toBe('Edit deck');

    await router.navigateByUrl('/admin/decks/zzzzzzzz');
    await fixture.whenStable();
    expect(element.querySelector('h1')?.textContent).toBe('Page not found');
    expect(doc.title).toBe('Page not found');
  });
});
