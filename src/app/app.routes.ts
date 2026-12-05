import { ActivatedRouteSnapshot, ResolveFn, Routes } from '@angular/router';
import { getDeckRouteSegment } from '../data/deck';
import { DECKS } from '../data/decks';

const resolveDeckTitle: ResolveFn<string> = (route: ActivatedRouteSnapshot) => {
  const slugId = route.paramMap.get('deckSlugId');
  const deck = DECKS.find((entry) => getDeckRouteSegment(entry) === slugId);
  return deck ? `${deck.title} — deck.lacolaco.net` : 'deck.lacolaco.net';
};

export const routes: Routes = [
  {
    path: '',
    title: 'deck.lacolaco.net',
    loadComponent: () => import('./pages/deck-list/deck-list').then((m) => m.DeckList),
  },
  {
    path: ':deckSlugId',
    title: resolveDeckTitle,
    loadComponent: () => import('./pages/deck-detail/deck-detail').then((m) => m.DeckDetail),
  },
];
