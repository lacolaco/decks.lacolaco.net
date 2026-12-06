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
        <button
          type="button"
          class="theme-toggle"
          aria-label="Dark mode"
          [attr.aria-pressed]="theme.theme() === 'dark'"
          (click)="theme.toggle()"
        >
          <svg aria-hidden="true" class="theme-icon" viewBox="0 0 20 20" fill="currentColor">
            <path
              fill-rule="evenodd"
              d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 1.5v13a6.5 6.5 0 0 1 0-13Z"
              clip-rule="evenodd"
            />
          </svg>
        </button>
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

    .theme-toggle {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 32px;
      height: 32px;
      /* Taller than the title row; the negative margin keeps the header at its height without the button. */
      margin-block: -6px;
      padding: 0;
      border: 1px solid var(--border-control);
      border-radius: 6px;
      background-color: var(--surface);
      color: var(--text);
      cursor: pointer;
    }

    .theme-toggle:hover {
      border-color: var(--text-muted);
      background-color: var(--surface-subtle);
    }

    .theme-icon {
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
