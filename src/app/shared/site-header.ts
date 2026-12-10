import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { RouterLink } from '@angular/router';
import { SITE_NAME } from '../../data/deck';
import { ADMIN_PATH } from '../../data/deck-entry';
import { AdminSession } from './admin-session';
import { ThemeService, type ThemeSetting } from './theme';

const THEME_OPTIONS: readonly { value: ThemeSetting; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

@Component({
  selector: 'deck-site-header',
  host: {
    '(document:click)': 'closeIfOutside($event)',
    '(document:focusin)': 'closeIfOutside($event)',
    // A click or focus inside the cross-origin slide iframe reaches the document as neither.
    '(window:blur)': 'themeOpen.set(false)',
  },
  imports: [NgOptimizedImage, RouterLink],
  template: `
    <header class="site-header">
      <div class="container header-row" [class.page-action-expanded]="pageActionExpanded()">
        @if (isHome()) {
          <h1 class="site-title">{{ siteName }}</h1>
        } @else {
          <a class="site-title site-title-link" routerLink="/">{{ siteName }}</a>
        }
        <div class="header-actions">
          <!-- A page puts its own actions first, such as the list page's search. -->
          <ng-content />
          <!-- Icons: Lucide (ISC), https://lucide.dev -->
          @if (adminSession.signedIn()) {
            <a class="control icon-button header-action" [href]="adminPath" aria-label="Admin">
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
                <path
                  d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
                />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </a>
          }
          <a class="control icon-button header-action" href="/feed.xml" aria-label="Feed">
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
          <div class="theme-menu" #themeMenu>
            <button
              type="button"
              class="control icon-button header-action theme-button"
              aria-label="Theme"
              aria-haspopup="menu"
              [attr.aria-expanded]="themeOpen()"
              (click)="toggleThemeMenu()"
            >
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
                <path
                  d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z"
                />
                <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
                <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
                <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
                <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
              </svg>
            </button>
            @if (themeOpen()) {
              <ul
                class="theme-options"
                role="menu"
                tabindex="-1"
                aria-label="Theme"
                (keydown)="onMenuKeydown($event)"
              >
                @for (option of themeOptions; track option.value) {
                  <li role="none">
                    <button
                      type="button"
                      class="theme-option"
                      role="menuitemradio"
                      [attr.aria-checked]="theme.setting() === option.value"
                      (click)="selectTheme(option.value)"
                    >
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
                        @switch (option.value) {
                          @case ('system') {
                            <rect width="20" height="14" x="2" y="3" rx="2" />
                            <line x1="8" x2="16" y1="21" y2="21" />
                            <line x1="12" x2="12" y1="17" y2="21" />
                          }
                          @case ('light') {
                            <circle cx="12" cy="12" r="4" />
                            <path d="M12 2v2" />
                            <path d="M12 20v2" />
                            <path d="m4.93 4.93 1.41 1.41" />
                            <path d="m17.66 17.66 1.41 1.41" />
                            <path d="M2 12h2" />
                            <path d="M20 12h2" />
                            <path d="m6.34 17.66-1.41 1.41" />
                            <path d="m19.07 4.93-1.41 1.41" />
                          }
                          @case ('dark') {
                            <path
                              d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"
                            />
                          }
                        }
                      </svg>
                      {{ option.label }}
                      <svg
                        aria-hidden="true"
                        class="action-icon option-check"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                    </button>
                  </li>
                }
              </ul>
            }
          </div>
          <a
            class="control icon-button header-action profile-link"
            href="https://lacolaco.net"
            target="_blank"
            rel="noopener noreferrer"
            title="profile"
          >
            <img
              class="profile-icon"
              ngSrc="/icon-profile.png"
              width="24"
              height="24"
              alt="Profile"
            />
          </a>
        </div>
      </div>
    </header>
  `,
  styles: `
    .header-row {
      /* Positioned for a projected action that covers the row, such as the search field on a narrow screen. */
      position: relative;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-md);
      height: var(--header-height);
    }

    .site-title {
      margin: 0;
      font-family: var(--font-site-name);
      font-size: var(--font-size-base);
      font-weight: 700;
      letter-spacing: -0.01em;
      line-height: 1.4;
      white-space: nowrap;
    }

    .site-title-link {
      display: inline-block;
      padding-block: var(--space-xs);
      text-decoration: none;
      border-radius: var(--radius-sm);
    }

    .site-title-link:hover {
      text-decoration: underline;
    }

    .header-actions {
      display: flex;
      align-items: center;
      gap: var(--space-2xs);
      /* The icons' own padding would push them in from the page edge; the margin lines the glyphs up with it. */
      margin-right: -8px;
    }

    .header-action {
      flex-shrink: 0;
      width: var(--control-size);
      height: var(--control-size);
      padding: 0;
    }

    .action-icon {
      flex-shrink: 0;
      width: var(--icon-size);
      height: var(--icon-size);
    }

    /* The image is wider than an icon glyph; the margin keeps its right edge on the page edge. */
    .profile-link {
      margin-right: 2px;
    }

    .profile-icon {
      border: 1px solid var(--border-control);
      border-radius: 50%;
    }

    @media (max-width: 640px) {
      /* The page's expanded action covers the row; the controls it covers leave the tab order and the accessibility tree. */
      .page-action-expanded :is(.header-action, .theme-menu) {
        visibility: hidden;
      }

      /* Only the list page expands an action, where the title is its h1: it stays the page's heading, unseen. */
      .page-action-expanded .site-title {
        opacity: 0;
      }
    }

    .theme-menu {
      position: relative;
      display: flex;
    }

    .theme-options {
      position: absolute;
      top: calc(100% + 6px);
      right: 0;
      z-index: 1;
      min-width: 10rem;
      margin: 0;
      padding: 4px;
      list-style: none;
      border: 1px solid var(--border-control);
      border-radius: var(--radius-md);
      background-color: var(--surface);
      box-shadow: 0 6px 20px -8px rgb(0 0 0 / 0.25);
      transform-origin: top right;
      animation: theme-options-in 120ms ease-out;
    }

    @keyframes theme-options-in {
      from {
        opacity: 0;
        transform: scale(0.96) translateY(-4px);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .theme-options {
        animation: none;
      }
    }

    .theme-option {
      display: flex;
      align-items: center;
      gap: var(--space-sm);
      width: 100%;
      min-height: var(--control-size);
      padding: 0 10px;
      border: 0;
      border-radius: var(--radius-sm);
      background: none;
      color: var(--text);
      font: inherit;
      font-size: var(--font-size-sm);
      text-align: left;
      cursor: pointer;
    }

    .theme-option:hover {
      background-color: var(--surface-subtle);
    }

    .theme-option[aria-checked='true'] {
      font-weight: var(--font-weight-strong);
    }

    .option-check {
      margin-left: auto;
      visibility: hidden;
    }

    .theme-option[aria-checked='true'] .option-check {
      visibility: visible;
    }
  `,
})
export class SiteHeader {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  protected readonly siteName = SITE_NAME;
  protected readonly theme = inject(ThemeService);
  protected readonly adminSession = inject(AdminSession);
  protected readonly adminPath = ADMIN_PATH;
  protected readonly themeOptions = THEME_OPTIONS;
  protected readonly themeOpen = signal(false);
  private readonly themeMenu = viewChild.required<ElementRef<HTMLElement>>('themeMenu');
  readonly isHome = input(false);
  /** Set while the projected page action is expanded; on a narrow screen it then takes the whole row. */
  readonly pageActionExpanded = input(false);

  protected toggleThemeMenu(): void {
    this.themeOpen.update((open) => !open);
    if (this.themeOpen()) {
      afterNextRender(
        () => {
          this.host.querySelector<HTMLElement>('.theme-option[aria-checked="true"]')?.focus();
        },
        { injector: this.injector },
      );
    }
  }

  protected selectTheme(setting: ThemeSetting): void {
    this.theme.select(setting);
    this.closeThemeMenu();
  }

  protected onMenuKeydown(event: KeyboardEvent): void {
    // Keys pressed in the menu belong to it; the PDF viewer turns pages on arrow keys at the window.
    event.stopPropagation();
    if (event.key === 'Escape' || event.key === 'Tab') {
      // The menu stays in the DOM until the next render; inert takes it out of the tab order,
      // so Tab moves on from the button to what follows the menu.
      (event.currentTarget as HTMLElement).inert = true;
      this.closeThemeMenu();
      return;
    }
    const options = [...this.host.querySelectorAll<HTMLElement>('.theme-option')];
    const current = options.indexOf(event.target as HTMLElement);
    const next = {
      ArrowDown: (current + 1) % options.length,
      ArrowUp: (current - 1 + options.length) % options.length,
      Home: 0,
      End: options.length - 1,
    }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      options[next].focus();
    }
  }

  protected closeIfOutside(event: Event): void {
    if (this.themeOpen() && !this.themeMenu().nativeElement.contains(event.target as Node)) {
      this.themeOpen.set(false);
    }
  }

  private closeThemeMenu(): void {
    this.themeOpen.set(false);
    this.host.querySelector<HTMLElement>('.theme-button')?.focus();
  }
}
