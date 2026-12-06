import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SITE_NAME } from '../../data/deck';

@Component({
  selector: 'deck-site-header',
  imports: [RouterLink],
  template: `
    <header class="site-header">
      <div class="container">
        @if (isHome()) {
          <h1 class="site-title">{{ siteName }}</h1>
        } @else {
          <a class="site-title site-title-link" routerLink="/">{{ siteName }}</a>
        }
      </div>
    </header>
  `,
  styles: `
    .site-header {
      border-bottom: 1px solid var(--border);
      background-color: var(--surface);
      padding-block: 1.125rem;
    }

    .site-title {
      margin: 0;
      font-size: 1rem;
      font-weight: 600;
      letter-spacing: -0.01em;
      line-height: 1.4;
    }

    .site-title-link {
      display: inline-block;
      text-decoration: none;
      border-radius: 4px;
    }

    .site-title-link:hover {
      text-decoration: underline;
      text-underline-offset: 4px;
    }
  `,
})
export class SiteHeader {
  protected readonly siteName = SITE_NAME;
  readonly isHome = input(false);
}
