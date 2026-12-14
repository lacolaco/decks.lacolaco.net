import { DOCUMENT, inject } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import {
  ActivatedRouteSnapshot,
  CanMatchFn,
  ResolveFn,
  Route,
  Routes,
  UrlSegment,
} from '@angular/router';
import {
  deckDescription,
  deckStructuredData,
  getDeckCanonicalUrl,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_ORIGIN,
  type Deck,
} from '../data/deck/deck';
import { resolveDeckPath, type DeckPathVerdict } from '../data/deck-path/deck-path';
import { DECKS } from './core/decks/decks';
import { applySocialTags, socialTags } from './core/social-tags/social-tags';

const SITE_TITLE = SITE_NAME;

function deckPathOf(segments: readonly UrlSegment[]): DeckPathVerdict {
  return resolveDeckPath(`/${segments.map(({ path }) => path).join('/')}`, inject(DECKS));
}

function findDeck(route: ActivatedRouteSnapshot): Deck | undefined {
  const verdict = deckPathOf(route.url);
  return verdict.kind === 'deck' ? verdict.deck : undefined;
}

const CANONICAL_SELECTOR = 'link[rel="canonical"]';
const STRUCTURED_DATA_SELECTOR = 'script[type="application/ld+json"]';

function createCanonicalLink(doc: Document): Element {
  const link = doc.createElement('link');
  link.setAttribute('rel', 'canonical');
  return link;
}

function createStructuredDataScript(doc: Document): Element {
  const script = doc.createElement('script');
  script.setAttribute('type', 'application/ld+json');
  return script;
}

function addHeadElement(doc: Document, selector: string, create: () => Element): void {
  if (doc.head.querySelector(selector) === null) {
    doc.head.appendChild(create());
  }
}

function requireElement(element: Element | null): asserts element is Element {
  if (element === null) {
    throw new Error('The head has no element that was just added to it.');
  }
}

function findHeadElement(doc: Document, selector: string): Element {
  const element = doc.head.querySelector(selector);
  requireElement(element);
  return element;
}

/** The element of the head that `selector` finds, added with `create` when the head has none. */
function headElement(doc: Document, selector: string, create: () => Element): Element {
  addHeadElement(doc, selector, create);
  return findHeadElement(doc, selector);
}

function canonicalLink(doc: Document): Element {
  return headElement(doc, CANONICAL_SELECTOR, () => createCanonicalLink(doc));
}

function structuredDataScript(doc: Document): Element {
  return headElement(doc, STRUCTURED_DATA_SELECTOR, () => createStructuredDataScript(doc));
}

function removeCanonicalUrl(doc: Document, url: string | null): void {
  if (!url) {
    doc.head.querySelector(CANONICAL_SELECTOR)?.remove();
  }
}

function writeCanonicalUrl(doc: Document, url: string | null): void {
  if (url) {
    canonicalLink(doc).setAttribute('href', url);
  }
}

function setCanonicalUrl(doc: Document, url: string | null): void {
  removeCanonicalUrl(doc, url);
  writeCanonicalUrl(doc, url);
}

function removeDescription(meta: Meta, content: string | null): void {
  if (!content) {
    meta.removeTag('name="description"');
  }
}

function writeDescription(meta: Meta, content: string | null): void {
  if (content) {
    meta.updateTag({ name: 'description', content }, 'name="description"');
  }
}

function setDescription(meta: Meta, content: string | null): void {
  removeDescription(meta, content);
  writeDescription(meta, content);
}

function removeStructuredData(doc: Document, data: object | null): void {
  if (!data) {
    doc.head.querySelector(STRUCTURED_DATA_SELECTOR)?.remove();
  }
}

function writeStructuredData(doc: Document, data: object | null): void {
  if (data) {
    // Escaping `<` keeps a title from closing the element; JSON.parse reads `\u003c` back as `<`.
    structuredDataScript(doc).textContent = JSON.stringify(data).replace(/</g, '\\u003c');
  }
}

function setStructuredData(doc: Document, data: object | null): void {
  removeStructuredData(doc, data);
  writeStructuredData(doc, data);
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
  setDescription(inject(Meta), SITE_DESCRIPTION);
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

// A path that is not a page of the kind does not match, so it falls through to the not-found route.
const isDeckPathOf =
  (kind: DeckPathVerdict['kind']): CanMatchFn =>
  (_route, segments) =>
    deckPathOf(segments).kind === kind;

const notFoundRoute: Route = {
  title: 'Page not found',
  resolve: {
    canonical: resolveNotFoundCanonical,
    description: resolveNotFoundDescription,
    social: resolveNotFoundSocial,
    structuredData: resolveNoStructuredData,
  },
  loadComponent: () => import('./feature/not-found/not-found').then((m) => m.NotFound),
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
    loadComponent: () => import('./feature/deck-list/deck-list').then((m) => m.DeckList),
  },
  {
    path: ':deckSlugId',
    canMatch: [isDeckPathOf('deck')],
    title: resolveDeckTitle,
    resolve: {
      canonical: resolveDeckCanonical,
      description: resolveDeckDescription,
      social: resolveDeckSocial,
      structuredData: resolveDeckStructuredData,
    },
    loadComponent: () => import('./feature/deck-detail/deck-detail').then((m) => m.DeckDetail),
  },
  // The admin screens: the deck list, registration and editing. The Worker serves them only behind Cloudflare Access.
  {
    path: 'admin',
    title: 'Decks',
    resolve: notFoundRoute.resolve,
    loadComponent: () =>
      import('./feature/admin/deck-list/admin-deck-list').then((m) => m.AdminDeckList),
  },
  {
    path: 'admin/decks/new',
    title: 'Add a deck',
    resolve: notFoundRoute.resolve,
    loadComponent: () => import('./feature/admin/admin').then((m) => m.Admin),
  },
  {
    path: 'admin/decks/:urlId',
    canMatch: [isDeckPathOf('admin-deck')],
    title: 'Edit deck',
    resolve: notFoundRoute.resolve,
    loadComponent: () => import('./feature/admin/admin-edit').then((m) => m.AdminEdit),
  },
  // `404` is what the Worker renders for unknown paths; `**` is the client-side router's catch-all.
  { path: '404', ...notFoundRoute },
  { path: '**', ...notFoundRoute },
];
