import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme';
import { THEME_STORAGE_KEY, parseTheme } from './theme-storage';

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset['theme'];
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('parses only the two themes', () => {
    expect(parseTheme('dark')).toBe('dark');
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('blue')).toBeNull();
    expect(parseTheme(null)).toBeNull();
  });

  it('is system while nothing is stored', () => {
    expect(TestBed.inject(ThemeService).setting()).toBe('system');
  });

  it('reads the stored choice', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    expect(TestBed.inject(ThemeService).setting()).toBe('light');
  });

  it('ignores an unknown stored value', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'blue');
    expect(TestBed.inject(ThemeService).setting()).toBe('system');
  });

  it('select stores light or dark and sets the attribute', () => {
    const service = TestBed.inject(ThemeService);
    service.select('dark');
    expect(service.setting()).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    service.select('light');
    expect(service.setting()).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
    expect(document.documentElement.dataset['theme']).toBe('light');
  });

  it('select system removes the stored choice and the attribute', () => {
    const service = TestBed.inject(ThemeService);
    service.select('dark');
    service.select('system');
    expect(service.setting()).toBe('system');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(document.documentElement.dataset['theme']).toBeUndefined();
  });

  it('keeps working when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    const service = TestBed.inject(ThemeService);
    expect(service.setting()).toBe('system');
    service.select('dark');
    expect(service.setting()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });
});
