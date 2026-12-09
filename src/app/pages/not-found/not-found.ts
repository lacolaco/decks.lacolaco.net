import { Component, DestroyRef, inject } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { SiteFooter } from '../../shared/site-footer';
import { SiteHeader } from '../../shared/site-header';

@Component({
  selector: 'deck-not-found',
  imports: [RouterLink, SiteFooter, SiteHeader],
  template: `
    <div class="page-shell">
      <deck-site-header />
      <main class="main">
        <div class="container">
          <h1 class="heading">Page not found</h1>
          <p class="back"><a routerLink="/">Back to the deck list</a></p>
        </div>
      </main>
      <deck-site-footer />
    </div>
  `,
  styles: `
    .main {
      flex: 1;
      padding-block: clamp(3rem, 12vh, 8rem);
    }

    .heading {
      margin: 0 0 var(--space-md);
      font-size: var(--font-size-title);
      font-weight: var(--font-weight-strong);
      line-height: 1.35;
    }

    .back {
      margin: 0;
    }

    .back a:hover {
      text-decoration-thickness: 2px;
    }
  `,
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
