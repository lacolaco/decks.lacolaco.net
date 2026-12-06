import { Component } from '@angular/core';
import { AUTHOR } from '../../data/deck';

@Component({
  selector: 'deck-site-footer',
  template: `
    <footer class="site-footer">
      <div class="container footer-row">
        <a class="footer-link" [href]="author.url">{{ author.name }}</a>
        <a class="footer-link" href="/feed.xml">Feed</a>
        <small class="copyright">© {{ author.name }}</small>
      </div>
    </footer>
  `,
  styles: `
    .site-footer {
      border-top: 1px solid var(--border);
      padding-block: 1.25rem;
      font-size: 0.875rem;
      color: var(--text-muted);
    }

    .footer-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem 1.5rem;
    }

    .footer-link {
      text-decoration: underline;
      text-underline-offset: 3px;
      border-radius: 2px;
    }

    .footer-link:hover {
      color: var(--text);
    }

    .copyright {
      font-size: inherit;
    }
  `,
})
export class SiteFooter {
  protected readonly author = AUTHOR;
}
