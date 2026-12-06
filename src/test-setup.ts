// jsdom has no matchMedia; ThemeService reads it. Specs that need a dark OS setting stub their own.
window.matchMedia = (query: string) =>
  ({
    media: query,
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }) as unknown as MediaQueryList;
