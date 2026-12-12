import { DOCUMENT, Service, inject } from '@angular/core';
import {
  SITE_EVENTS_PATH,
  type SiteEvent,
  type SiteEventName,
} from '../../../data/site-event/site-event';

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
