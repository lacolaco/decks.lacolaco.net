import { isPlatformBrowser } from '@angular/common';
import {
  DOCUMENT,
  type EnvironmentProviders,
  PLATFORM_ID,
  Service,
  inject,
  provideEnvironmentInitializer,
} from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { SITE_EVENTS_PATH, type SiteEvent, type SiteEventName } from '../../data/site-event';

/** Reports what the visitor did on the current page. Call it in the browser only. */
@Service()
export class SiteEvents {
  private readonly document = inject(DOCUMENT);

  track(name: SiteEventName): void {
    const event: SiteEvent = { name, path: this.document.location.pathname };
    navigator.sendBeacon(SITE_EVENTS_PATH, JSON.stringify(event));
  }
}

/** Reports a `page_view` for the first page and for every navigation after it. */
export function providePageViewEvents(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }
    const siteEvents = inject(SiteEvents);
    inject(Router).events.subscribe((event) => {
      if (event instanceof NavigationEnd) {
        siteEvents.track('page_view');
      }
    });
  });
}
