import { DestroyRef, inject } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import { Meta } from '@angular/platform-browser';

/** A validator's message as the error of the field, or no error. */
export const invalid = (message: string | undefined) =>
  message === undefined ? undefined : { kind: 'invalid', message };

/** The message to show next to a field: its first error, once the field was touched or a submit was tried. */
export function errorOf<T>(field: FieldTree<T>): string | null {
  const state = field();
  return state.touched() && state.invalid()
    ? (state.errors()[0].message ?? 'Invalid value.')
    : null;
}

/** Sets `robots=noindex` while the admin component is active; the Worker also sends `X-Robots-Tag`. */
export function applyAdminNoindex(): void {
  const meta = inject(Meta);
  meta.updateTag({ name: 'robots', content: 'noindex' }, 'name="robots"');
  inject(DestroyRef).onDestroy(() => {
    meta.removeTag('name="robots"');
  });
}
