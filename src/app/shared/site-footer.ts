import { Component } from '@angular/core';
import { AUTHOR } from '../../data/deck';

@Component({
  selector: 'deck-site-footer',
  template: `
    <footer class="site-footer">
      <div class="container">
        <small class="copyright">© {{ author.name }}</small>
      </div>
    </footer>
  `,
  styles: `
    .site-footer {
      font-family: var(--font-sans);
      font-size: var(--font-size-xs);
      color: var(--text-muted);
    }

    /* A band as tall as the header, so the well between them sits in an even frame. */
    .container {
      display: flex;
      align-items: center;
      height: var(--header-height);
    }

    .copyright {
      font-size: inherit;
    }
  `,
})
export class SiteFooter {
  protected readonly author = AUTHOR;
}
