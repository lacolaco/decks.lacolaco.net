import type { Theme, ThemeSetting } from './theme-setting';

/** localStorage key of the visitor's choice; `src/index.html` reads the same key before first paint. */
export const THEME_STORAGE_KEY = 'theme';

export function parseTheme(value: string | null): Theme | null {
  return value === 'light' || value === 'dark' ? value : null;
}

export function readStoredTheme(): Theme | null {
  try {
    return parseTheme(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return null;
  }
}

function storeTheme(setting: ThemeSetting): void {
  localStorage.setItem(THEME_STORAGE_KEY, setting);
}

function clearStoredTheme(): void {
  localStorage.removeItem(THEME_STORAGE_KEY);
}

/** `system` is the absence of a stored choice; a theme is stored as it is. */
const STORAGE_WRITERS: Record<ThemeSetting, (setting: ThemeSetting) => void> = {
  system: clearStoredTheme,
  light: storeTheme,
  dark: storeTheme,
};

export function writeStoredTheme(setting: ThemeSetting): void {
  try {
    STORAGE_WRITERS[setting](setting);
  } catch {
    // Storage can be blocked (private mode); the choice then lasts until the page closes.
  }
}
