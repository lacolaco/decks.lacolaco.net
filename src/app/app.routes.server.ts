import { RenderMode, ServerRoute } from '@angular/ssr';

// Every page renders per request from the decks the Worker read from D1, the not-found page too:
// the browser that hydrates it needs the decks to route a later navigation.
export const serverRoutes: ServerRoute[] = [
  {
    path: '',
    renderMode: RenderMode.Server,
  },
  {
    path: 'admin',
    renderMode: RenderMode.Server,
  },
  {
    path: 'admin/decks/new',
    renderMode: RenderMode.Server,
  },
  {
    path: 'admin/decks/:urlId',
    renderMode: RenderMode.Server,
  },
  {
    path: '404',
    renderMode: RenderMode.Server,
  },
  {
    path: ':deckSlugId',
    renderMode: RenderMode.Server,
  },
  {
    path: '**',
    renderMode: RenderMode.Client,
  },
];
