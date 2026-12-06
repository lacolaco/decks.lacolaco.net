import { DOCUMENT, inject } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, ResolveFn, Routes } from '@angular/router';
import {
  getDeckCanonicalUrl,
  getDeckRouteSegment,
  SITE_NAME,
  SITE_ORIGIN,
  type Deck,
} from '../data/deck';
import { DECKS } from '../data/decks';

const SITE_TITLE = SITE_NAME;
const LIST_DESCRIPTION = 'lacolacoの発表資料置き場';

function findDeck(route: ActivatedRouteSnapshot): Deck | undefined {
  const slugId = route.paramMap.get('deckSlugId');
  return DECKS.find((entry) => getDeckRouteSegment(entry) === slugId);
}

function setCanonicalUrl(doc: Document, url: string | null): void {
  const existing = doc.head.querySelector('link[rel="canonical"]');
  if (!url) {
    existing?.remove();
    return;
  }
  const link = existing ?? doc.head.appendChild(doc.createElement('link'));
  link.setAttribute('rel', 'canonical');
  link.setAttribute('href', url);
}

function setDescription(meta: Meta, content: string | null): void {
  if (!content) {
    meta.removeTag('name="description"');
    return;
  }
  meta.updateTag({ name: 'description', content }, 'name="description"');
}

const resolveDeckTitle: ResolveFn<string> = (route: ActivatedRouteSnapshot) => {
  const deck = findDeck(route);
  return deck ? deck.title : SITE_TITLE;
};

const resolveListCanonical: ResolveFn<void> = () => {
  setCanonicalUrl(inject(DOCUMENT), `${SITE_ORIGIN}/`);
};

const resolveDeckCanonical: ResolveFn<void> = (route: ActivatedRouteSnapshot) => {
  const deck = findDeck(route);
  setCanonicalUrl(inject(DOCUMENT), deck ? getDeckCanonicalUrl(deck) : null);
};

const resolveListDescription: ResolveFn<void> = () => {
  setDescription(inject(Meta), LIST_DESCRIPTION);
};

const resolveDeckDescription: ResolveFn<void> = (route: ActivatedRouteSnapshot) => {
  const description = findDeck(route)?.description;
  setDescription(inject(Meta), description ? description.replace(/\s+/g, ' ').trim() : null);
};

export const routes: Routes = [
  {
    path: '',
    title: SITE_TITLE,
    resolve: { canonical: resolveListCanonical, description: resolveListDescription },
    loadComponent: () => import('./pages/deck-list/deck-list').then((m) => m.DeckList),
  },
  {
    path: ':deckSlugId',
    title: resolveDeckTitle,
    resolve: { canonical: resolveDeckCanonical, description: resolveDeckDescription },
    loadComponent: () => import('./pages/deck-detail/deck-detail').then((m) => m.DeckDetail),
  },
];
