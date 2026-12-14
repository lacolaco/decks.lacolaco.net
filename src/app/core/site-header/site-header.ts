import { Component, ElementRef, inject, input, viewChild } from '@angular/core';
import { NgOptimizedImage } from '@angular/common';
import { RouterLink } from '@angular/router';
import { SITE_DESCRIPTION, SITE_NAME } from '../../../data/deck/deck';
import { ADMIN_PATH } from '../../../data/deck-entry/deck-entry';
import { AdminSession } from './admin-session';
import { injectPopupMenu } from '../../shared/popup-menu/popup-menu';
import { ThemeService } from '../theme/theme';
import type { ThemeSetting } from '../theme/theme-setting';
import { ThemeIcon } from '../theme/theme-icon';

const THEME_OPTIONS: readonly { value: ThemeSetting; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

@Component({
  selector: 'decks-site-header',
  host: {
    '(document:click)': 'closeIfOutside($event)',
    '(document:focusin)': 'closeIfOutside($event)',
    // A click or focus inside the cross-origin slide iframe reaches the document as neither.
    '(window:blur)': 'dismissThemeMenu()',
  },
  imports: [NgOptimizedImage, RouterLink, ThemeIcon],
  template: `
    <header class="site-header">
      <div class="container header-row" [class.page-action-expanded]="pageActionExpanded()">
        <div class="site-brand">
          @if (isHome()) {
            <h1 class="site-title">{{ siteName }}</h1>
          } @else {
            <a class="site-title site-title-link" routerLink="/">{{ siteName }}</a>
          }
          <span class="site-tagline">{{ siteDescription }}</span>
        </div>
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
          <div class="theme-menu" #themeMenuArea>
            <button
              type="button"
              class="control icon-button header-action theme-button"
              aria-label="Theme"
              aria-haspopup="menu"
              [attr.aria-expanded]="themeMenu.isOpen()"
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
            @if (themeMenu.isOpen()) {
              <ul
                class="theme-options"
                role="menu"
                tabindex="-1"
                aria-label="Theme"
                (keydown)="themeMenu.onKeydown($event)"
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
                      <decks-theme-icon [setting]="option.value" />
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
  styleUrl: './site-header.css',
})
export class SiteHeader {
  readonly siteName = SITE_NAME;
  readonly siteDescription = SITE_DESCRIPTION;
  readonly theme = inject(ThemeService);
  readonly adminSession = inject(AdminSession);
  readonly adminPath = ADMIN_PATH;
  readonly themeOptions = THEME_OPTIONS;
  readonly themeMenu = injectPopupMenu<true>({
    button: '.theme-button',
    items: '.theme-option',
    initial: '.theme-option[aria-checked="true"]',
  });
  readonly themeMenuArea = viewChild.required<ElementRef<HTMLElement>>('themeMenuArea');
  readonly isHome = input(false);
  /** Set while the projected page action is expanded; on a narrow screen it then takes the whole row. */
  readonly pageActionExpanded = input(false);

  toggleThemeMenu(): void {
    this.themeMenu.toggle(() => true);
  }

  selectTheme(setting: ThemeSetting): void {
    this.theme.select(setting);
    this.themeMenu.close();
  }

  dismissThemeMenu(): void {
    this.themeMenu.dismiss();
  }

  closeIfOutside(event: Event): void {
    this.themeMenu.dismissIfOutside(event, this.themeMenuArea().nativeElement);
  }
}
