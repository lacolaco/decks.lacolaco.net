import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideClientHydration } from '@angular/platform-browser';
import {
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withViewTransitions,
} from '@angular/router';
import { routes } from './app.routes';
import { trackDeckTransition } from './shared/track-deck-transition';
import { providePageViewEvents } from './shared/page-view-events';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      // Going back restores the list's scroll position, so the viewer morphs into a thumbnail that is on screen.
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
      withViewTransitions({ onViewTransitionCreated: trackDeckTransition }),
    ),
    provideClientHydration(),
    providePageViewEvents(),
  ],
};
