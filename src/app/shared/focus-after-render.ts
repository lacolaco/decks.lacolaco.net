import { type Injector, afterNextRender } from '@angular/core';

/** Focuses the first match of `selector` in `host` once the next render has put it in the DOM. */
export function focusAfterRender(injector: Injector, host: HTMLElement, selector: string): void {
  afterNextRender(
    () => {
      host.querySelector<HTMLElement>(selector)?.focus();
    },
    { injector },
  );
}
