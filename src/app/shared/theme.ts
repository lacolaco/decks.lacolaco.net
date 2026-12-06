import {
  DestroyRef,
  DOCUMENT,
  PLATFORM_ID,
  Service,
  computed,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export type Theme = 'light' | 'dark';

/** localStorage key of the visitor's choice; `src/index.html` reads the same key before first paint. */
export const THEME_STORAGE_KEY = 'theme';

export function parseTheme(value: string | null): Theme | null {
  return value === 'light' || value === 'dark' ? value : null;
}

/**
 * The stored choice wins; without one the OS setting decides and is tracked live.
 * The server cannot know either, so the prerendered state is `light`.
 */
@Service()
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly stored = signal<Theme | null>(null);
  private readonly systemDark = signal(false);

  readonly theme = computed<Theme>(() => this.stored() ?? (this.systemDark() ? 'dark' : 'light'));

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }
    this.stored.set(this.readStored());
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    this.systemDark.set(query.matches);
    const onChange = (event: MediaQueryListEvent) => {
      this.systemDark.set(event.matches);
    };
    query.addEventListener('change', onChange);
    inject(DestroyRef).onDestroy(() => {
      query.removeEventListener('change', onChange);
    });
  }

  toggle(): void {
    const next: Theme = this.theme() === 'dark' ? 'light' : 'dark';
    this.stored.set(next);
    this.document.documentElement.dataset['theme'] = next;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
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
