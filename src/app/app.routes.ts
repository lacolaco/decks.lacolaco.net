import { DOCUMENT, inject } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, CanMatchFn, ResolveFn, Route, Routes } from '@angular/router';
import {
  deckDescription,
  deckStructuredData,
  getDeckCanonicalUrl,
  getDeckRouteSegment,
  getDeckUrlId,
  SITE_NAME,
  SITE_ORIGIN,
  type Deck,
} from '../data/deck';
import { DECKS } from './decks';
import { applySocialTags, LIST_DESCRIPTION, socialTags } from './social-tags';

const SITE_TITLE = SITE_NAME;

function findDeck(route: ActivatedRouteSnapshot): Deck | undefined {
  const slugId = route.paramMap.get('deckSlugId');
  return inject(DECKS).find((entry) => getDeckRouteSegment(entry) === slugId);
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

function setStructuredData(doc: Document, data: object | null): void {
  const existing = doc.head.querySelector('script[type="application/ld+json"]');
  if (!data) {
    existing?.remove();
    return;
  }
  const script = existing ?? doc.head.appendChild(doc.createElement('script'));
  script.setAttribute('type', 'application/ld+json');
  // Escaping `<` keeps a title from closing the element; JSON.parse reads `\u003c` back as `<`.
  script.textContent = JSON.stringify(data).replace(/</g, '\\u003c');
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
  const deck = findDeck(route);
  setDescription(inject(Meta), deck ? deckDescription(deck) : null);
};

const resolveDeckStructuredData: ResolveFn<void> = (route: ActivatedRouteSnapshot) => {
  const deck = findDeck(route);
  setStructuredData(inject(DOCUMENT), deck ? deckStructuredData(deck) : null);
};

const resolveNoStructuredData: ResolveFn<void> = () => {
  setStructuredData(inject(DOCUMENT), null);
};

const resolveListSocial: ResolveFn<void> = () => {
  applySocialTags(inject(Meta), socialTags({ kind: 'list' }));
};

const resolveDeckSocial: ResolveFn<void> = (route: ActivatedRouteSnapshot) => {
  const deck = findDeck(route);
  applySocialTags(inject(Meta), deck ? socialTags({ kind: 'deck', deck }) : null);
};

const resolveNotFoundDescription: ResolveFn<void> = () => {
  setDescription(inject(Meta), null);
};

const resolveNotFoundSocial: ResolveFn<void> = () => {
  applySocialTags(inject(Meta), null);
};

const resolveNotFoundCanonical: ResolveFn<void> = () => {
  setCanonicalUrl(inject(DOCUMENT), null);
};

// An unknown :deckSlugId does not match, so it falls through to the not-found route.
const isKnownDeck: CanMatchFn = (_route, segments) =>
  inject(DECKS).some((entry) => getDeckRouteSegment(entry) === segments[0]?.path);

const isKnownAdminDeck: CanMatchFn = (_route, segments) =>
  segments.length === 3 && inject(DECKS).some((entry) => getDeckUrlId(entry) === segments[2].path);

const notFoundRoute: Route = {
  title: 'Page not found',
  resolve: {
    canonical: resolveNotFoundCanonical,
    description: resolveNotFoundDescription,
    social: resolveNotFoundSocial,
    structuredData: resolveNoStructuredData,
  },
  loadComponent: () => import('./pages/not-found/not-found').then((m) => m.NotFound),
};

export const routes: Routes = [
  {
    path: '',
    title: SITE_TITLE,
    resolve: {
      canonical: resolveListCanonical,
      description: resolveListDescription,
      social: resolveListSocial,
      structuredData: resolveNoStructuredData,
    },
    loadComponent: () => import('./pages/deck-list/deck-list').then((m) => m.DeckList),
  },
  {
    path: ':deckSlugId',
    canMatch: [isKnownDeck],
    title: resolveDeckTitle,
    resolve: {
      canonical: resolveDeckCanonical,
      description: resolveDeckDescription,
      social: resolveDeckSocial,
      structuredData: resolveDeckStructuredData,
    },
    loadComponent: () => import('./pages/deck-detail/deck-detail').then((m) => m.DeckDetail),
  },
  // The admin screens: the deck list, registration and editing. The Worker serves them only behind Cloudflare Access.
  {
    path: 'admin',
    title: 'Decks',
    resolve: notFoundRoute.resolve,
    loadComponent: () => import('./pages/admin/admin-deck-list').then((m) => m.AdminDeckList),
  },
  {
    path: 'admin/decks/new',
    title: 'Add a deck',
    resolve: notFoundRoute.resolve,
    loadComponent: () => import('./pages/admin/admin').then((m) => m.Admin),
  },
  {
    path: 'admin/decks/:urlId',
    canMatch: [isKnownAdminDeck],
    title: 'Edit deck',
    resolve: notFoundRoute.resolve,
    loadComponent: () => import('./pages/admin/admin-edit').then((m) => m.AdminEdit),
  },
  // `404` is what the Worker renders for unknown paths; `**` is the client-side router's catch-all.
  { path: '404', ...notFoundRoute },
  { path: '**', ...notFoundRoute },
];
