import { DOCUMENT, PLATFORM_ID, Service, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export type Theme = 'light' | 'dark';
export type ThemeSetting = 'system' | Theme;

/** localStorage key of the visitor's choice; `src/index.html` reads the same key before first paint. */
export const THEME_STORAGE_KEY = 'theme';

export function parseTheme(value: string | null): Theme | null {
  return value === 'light' || value === 'dark' ? value : null;
}

/**
 * The setting is `system` while nothing is stored; CSS then follows the OS by itself.
 * `light` and `dark` are stored and set `data-theme` on `<html>`.
 * The server cannot read the storage, so the prerendered state is `system`.
 */
@Service()
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly stored = signal<Theme | null>(null);

  readonly setting = computed<ThemeSetting>(() => this.stored() ?? 'system');

  constructor() {
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      this.stored.set(this.readStored());
    }
  }

  select(setting: ThemeSetting): void {
    const theme = setting === 'system' ? null : setting;
    this.stored.set(theme);
    const dataset = this.document.documentElement.dataset;
    if (theme) {
      dataset['theme'] = theme;
    } else {
      delete dataset['theme'];
    }
    try {
      if (theme) {
        localStorage.setItem(THEME_STORAGE_KEY, theme);
      } else {
        localStorage.removeItem(THEME_STORAGE_KEY);
      }
    } catch {
      // Storage can be blocked (private mode); the choice then lasts until the page closes.
    }
  }

  private readStored(): Theme | null {
    try {
      return parseTheme(localStorage.getItem(THEME_STORAGE_KEY));
    } catch {
      return null;
    }
  }
}
