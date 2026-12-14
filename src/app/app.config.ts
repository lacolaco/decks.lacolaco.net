import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideClientHydration } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { providePageViewEvents } from './core/site-events/page-view-events';
import { withDeckTransitions } from './core/view-transition/view-transition';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding(), ...withDeckTransitions()),
    provideClientHydration(),
    providePageViewEvents(),
  ],
};
