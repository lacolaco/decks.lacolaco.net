import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';
import { getDeckCanonicalUrl, getDeckPath, SITE_ORIGIN } from '../data/deck';
import { DECKS } from '../data/decks';
import { routes } from './app.routes';

describe('app routes canonical link', () => {
  afterEach(() => {
    const doc = TestBed.inject(DOCUMENT);
    for (const link of Array.from(doc.head.querySelectorAll('link[rel="canonical"]'))) {
      link.parentNode?.removeChild(link);
    }
  });

  function canonicalHrefs(doc: Document): Array<string | null> {
    return Array.from(doc.head.querySelectorAll('link[rel="canonical"]')).map((link) =>
      link.getAttribute('href'),
    );
  }

  it('sets and updates a single canonical link across list and deck navigation', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes)],
    });

    const router = TestBed.inject(Router);
    const doc = TestBed.inject(DOCUMENT);

    const firstDeck = DECKS[0];
    const secondDeck = DECKS[1];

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
