import { Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SITE_NAME } from '../../data/deck';
import { ThemeService } from './theme';

@Component({
  selector: 'deck-site-header',
  imports: [RouterLink],
  template: `
    <header class="site-header">
      <div class="container header-row">
        @if (isHome()) {
          <h1 class="site-title">{{ siteName }}</h1>
        } @else {
          <a class="site-title site-title-link" routerLink="/">{{ siteName }}</a>
        }
        <div class="header-actions">
          <a class="header-action" href="/feed.xml" aria-label="Feed">
            <!-- Icons: Lucide (ISC), https://lucide.dev -->
            <svg
              aria-hidden="true"
              class="action-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M4 11a9 9 0 0 1 9 9" />
              <path d="M4 4a16 16 0 0 1 16 16" />
              <circle cx="5" cy="19" r="1" />
            </svg>
          </a>
          <button
            type="button"
            class="theme-toggle"
            aria-label="Dark mode"
            [attr.aria-pressed]="theme.theme() === 'dark'"
            (click)="theme.toggle()"
          >
            <svg
              aria-hidden="true"
              class="action-icon icon-moon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path
                d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"
              /></svg
            ><svg
              aria-hidden="true"
              class="action-icon icon-sun"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2" />
              <path d="M12 20v2" />
              <path d="m4.93 4.93 1.41 1.41" />
              <path d="m17.66 17.66 1.41 1.41" />
              <path d="M2 12h2" />
              <path d="M20 12h2" />
              <path d="m6.34 17.66-1.41 1.41" />
              <path d="m19.07 4.93-1.41 1.41" />
            </svg>
          </button>
        </div>
      </div>
    </header>
  `,
  styles: `
    .site-header {
      border-bottom: 1px solid var(--border);
      background-color: var(--surface);
      padding-block: 1.125rem;
    }

    .header-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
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

    .header-actions {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      /* Taller than the title row; the negative margin keeps the header at its height without the actions. */
      margin-block: -6px;
    }

    .header-action,
    .theme-toggle {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 32px;
      height: 32px;
      padding: 0;
      border: 1px solid var(--border-control);
      border-radius: 6px;
      background-color: var(--surface);
      color: var(--text);
    }

    .theme-toggle {
      cursor: pointer;
    }

    .header-action:hover,
    .theme-toggle:hover {
      border-color: var(--text-muted);
      background-color: var(--surface-subtle);
    }

    .action-icon {
      width: 1.125rem;
      height: 1.125rem;
    }
  `,
})
export class SiteHeader {
  protected readonly siteName = SITE_NAME;
  protected readonly theme = inject(ThemeService);
  readonly isHome = input(false);
}
