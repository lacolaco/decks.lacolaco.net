import { isPlatformBrowser } from '@angular/common';
import {
  type EnvironmentProviders,
  PLATFORM_ID,
  inject,
  provideEnvironmentInitializer,
} from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { distinctUntilChanged, filter, map, type Observable } from 'rxjs';
import { ADMIN_PATH } from '../../../data/deck-entry/deck-entry';
import { SiteEvents } from './site-events';

function isNavigationEnd(event: unknown): event is NavigationEnd {
  return event instanceof NavigationEnd;
}

// A navigation that changes only the query or the fragment stays on the same page.
function pagePath(event: NavigationEnd): string {
  return event.urlAfterRedirects.split(/[?#]/)[0];
}

// The admin screens are the owner's, not visits to report.
function isReportable(path: string): boolean {
  return path !== ADMIN_PATH && !path.startsWith(`${ADMIN_PATH}/`);
}

function reportedPaths(): Observable<string> {
  return inject(Router).events.pipe(
    filter(isNavigationEnd),
    map(pagePath),
    filter(isReportable),
    distinctUntilChanged(),
  );
}

function trackPageViews(): void {
  const siteEvents = inject(SiteEvents);
  reportedPaths().subscribe((path) => {
    siteEvents.track('page_view', path);
  });
}

function trackPageViewsInBrowser(): void {
  if (isPlatformBrowser(inject(PLATFORM_ID))) {
    trackPageViews();
  }
}

/** Reports a `page_view` for the first page and for every navigation after it. */
export function providePageViewEvents(): EnvironmentProviders {
  return provideEnvironmentInitializer(trackPageViewsInBrowser);
}
