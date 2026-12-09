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
import { ADMIN_PATH } from '../../data/deck-entry';
import { SITE_EVENTS_PATH, type SiteEvent, type SiteEventName } from '../../data/site-event';

/** Reports what the visitor did on the current page. Call it in the browser only. */
@Service()
export class SiteEvents {
  private readonly document = inject(DOCUMENT);

  /** `path` defaults to the page the browser shows. */
  track(name: SiteEventName, path: string = this.document.location.pathname): void {
    const event: SiteEvent = { name, path };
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
    let reported: string | null = null;
    inject(Router).events.subscribe((event) => {
      if (!(event instanceof NavigationEnd)) {
        return;
      }
      // A navigation that changes only the query or the fragment stays on the same page.
      const path = event.urlAfterRedirects.split(/[?#]/)[0];
      // The admin screens are the owner's, not visits to report.
      if (path === ADMIN_PATH || path.startsWith(`${ADMIN_PATH}/`)) {
        return;
      }
      if (path !== reported) {
        reported = path;
        siteEvents.track('page_view', path);
      }
    });
  });
}
