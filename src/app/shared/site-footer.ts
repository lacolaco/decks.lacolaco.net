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
      margin-top: var(--space-xl);
      font-family: var(--font-sans);
      font-size: var(--font-size-xs);
      color: var(--text-muted);
    }

    /* The rule spans the column of content, not the window, so the page ends where its grid ends. */
    .container > .copyright {
      display: block;
      padding-block: var(--space-lg) var(--space-xl);
      border-top: 1px solid var(--border);
      font-size: inherit;
    }
  `,
})
export class SiteFooter {
  protected readonly author = AUTHOR;
}
