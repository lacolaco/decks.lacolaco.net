import { RenderMode, ServerRoute } from '@angular/ssr';
import { getDeckRouteSegment } from '../data/deck';
import { DECKS } from '../data/decks';

export const serverRoutes: ServerRoute[] = [
  {
    path: '',
    renderMode: RenderMode.Prerender,
  },
  {
    path: ':deckSlugId',
    renderMode: RenderMode.Prerender,
    getPrerenderParams() {
      return Promise.resolve(DECKS.map((deck) => ({ deckSlugId: getDeckRouteSegment(deck) })));
    },
  },
  {
    path: '404',
    renderMode: RenderMode.Prerender,
  },
  {
    path: '**',
    renderMode: RenderMode.Client,
  },
];
