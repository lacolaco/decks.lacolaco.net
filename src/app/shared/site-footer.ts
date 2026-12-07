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
      border-top: 1px solid var(--border);
      padding-block: var(--space-lg);
      font-size: var(--font-size-sm);
      color: var(--text-muted);
    }

    .copyright {
      font-size: inherit;
    }
  `,
})
export class SiteFooter {
  protected readonly author = AUTHOR;
}
