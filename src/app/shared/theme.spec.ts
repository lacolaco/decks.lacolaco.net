import { TestBed } from '@angular/core/testing';
import { THEME_STORAGE_KEY, ThemeService, parseTheme } from './theme';

function stubSystemTheme(dark: boolean) {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: dark,
      addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.add(listener);
      },
      removeEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.delete(listener);
      },
    })),
  );
  return (matches: boolean) => {
    listeners.forEach((listener) => {
      listener({ matches } as MediaQueryListEvent);
    });
  };
}

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset['theme'];
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('parses only the two themes', () => {
    expect(parseTheme('dark')).toBe('dark');
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('blue')).toBeNull();
    expect(parseTheme(null)).toBeNull();
  });

  it('follows the OS setting while nothing is stored, live', () => {
    const changeSystem = stubSystemTheme(true);
    const service = TestBed.inject(ThemeService);
    expect(service.theme()).toBe('dark');
    changeSystem(false);
    expect(service.theme()).toBe('light');
  });

  it('prefers the stored choice over the OS setting and ignores later OS changes', () => {
    const changeSystem = stubSystemTheme(true);
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    const service = TestBed.inject(ThemeService);
    expect(service.theme()).toBe('light');
    changeSystem(true);
    expect(service.theme()).toBe('light');
  });

  it('ignores an unknown stored value', () => {
    stubSystemTheme(true);
    localStorage.setItem(THEME_STORAGE_KEY, 'blue');
    expect(TestBed.inject(ThemeService).theme()).toBe('dark');
  });

  it('toggle flips the effective theme, stores it and sets the attribute', () => {
    stubSystemTheme(true);
    const service = TestBed.inject(ThemeService);
    service.toggle();
    expect(service.theme()).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(document.documentElement.dataset['theme']).toBe('light');
    service.toggle();
    expect(service.theme()).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('keeps working when storage throws', () => {
    stubSystemTheme(false);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    const service = TestBed.inject(ThemeService);
    expect(service.theme()).toBe('light');
    service.toggle();
    expect(service.theme()).toBe('dark');
  });
});
