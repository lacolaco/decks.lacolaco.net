import { DOCUMENT, PLATFORM_ID, Service, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { Theme, ThemeSetting } from './theme-setting';
import { readStoredTheme, writeStoredTheme } from './theme-storage';

function setDataTheme(dataset: DOMStringMap, setting: ThemeSetting): void {
  dataset['theme'] = setting;
}

function clearDataTheme(dataset: DOMStringMap): void {
  delete dataset['theme'];
}

/** `system` leaves `data-theme` off so CSS follows the OS; a theme is set as it is. */
const DATASET_WRITERS: Record<
  ThemeSetting,
  (dataset: DOMStringMap, setting: ThemeSetting) => void
> = {
  system: clearDataTheme,
  light: setDataTheme,
  dark: setDataTheme,
};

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
      this.stored.set(readStoredTheme());
    }
  }

  select(setting: ThemeSetting): void {
    this.stored.set(setting === 'system' ? null : setting);
    DATASET_WRITERS[setting](this.document.documentElement.dataset, setting);
    writeStoredTheme(setting);
  }
}
