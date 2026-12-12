import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Component } from '@angular/core';
import { providePageViewEvents } from './page-view-events';
import { SiteEvents } from './site-events';

@Component({ template: '' })
class Page {}

describe('site events', () => {
  const sendBeacon = vi.fn<(url: string, body: string) => boolean>(() => true);

  beforeEach(() => {
    sendBeacon.mockClear();
    Object.defineProperty(navigator, 'sendBeacon', { value: sendBeacon, configurable: true });
  });

  it('sends the event name and the current page path', () => {
    TestBed.inject(SiteEvents).track('pdf_download');
    expect(sendBeacon).toHaveBeenCalledWith(
      '/api/events',
      JSON.stringify({ name: 'pdf_download', path: location.pathname }),
    );
  });

  it('reports a page view when a navigation changes the page path', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: Page }]), providePageViewEvents()],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/a');
    await router.navigateByUrl('/a#section');
    await router.navigateByUrl('/b');
    expect(
      sendBeacon.mock.calls.map(([, body]) => JSON.parse(body) as { name: string; path: string }),
    ).toEqual([
      { name: 'page_view', path: '/a' },
      { name: 'page_view', path: '/b' },
    ]);
  });

  it('does not report the admin screens', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: Page }]), providePageViewEvents()],
    });
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/admin');
    await router.navigateByUrl('/admin/decks/mh6w7ey1');
    expect(sendBeacon).not.toHaveBeenCalled();
  });
});
