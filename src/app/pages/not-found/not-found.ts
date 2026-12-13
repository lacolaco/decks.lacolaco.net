import { Component, DestroyRef, inject } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { SiteFooter } from '../../shared/site-footer/site-footer';
import { SiteHeader } from '../../shared/site-header/site-header';

@Component({
  selector: 'decks-not-found',
  imports: [RouterLink, SiteFooter, SiteHeader],
  template: `
    <div class="page-shell">
      <decks-site-header />
      <main class="main">
        <div class="container">
          <h1 class="heading">Page not found</h1>
          <p class="back"><a routerLink="/">Back to the deck list</a></p>
        </div>
      </main>
      <decks-site-footer />
    </div>
  `,
  styleUrl: './not-found.css',
})
export class NotFound {
  constructor() {
    const meta = inject(Meta);
    // The robots tag belongs to this page only: it goes away when the router leaves it.
    meta.updateTag({ name: 'robots', content: 'noindex' }, 'name="robots"');
    inject(DestroyRef).onDestroy(() => {
      meta.removeTag('name="robots"');
    });
  }
}
