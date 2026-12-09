import { Component, afterNextRender, input, signal } from '@angular/core';

@Component({
  selector: 'deck-share-button',
  template: `
    @if (supported()) {
      <!-- Keys pressed on the button belong to it; the PDF viewer turns pages on arrow keys at the window. -->
      <button
        type="button"
        class="control share-button"
        aria-label="Share"
        (click)="share()"
        (keydown)="$event.stopPropagation()"
      >
        <!-- Icon: Lucide (ISC), https://lucide.dev -->
        <svg
          aria-hidden="true"
          class="share-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M12 2v13" />
          <path d="m16 6-4-4-4 4" />
          <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
        </svg>
      </button>
    }
  `,
  styles: `
    .share-button {
      width: var(--control-size);
      height: var(--control-size);
      padding: 0;
    }

    .share-icon {
      width: var(--icon-size);
      height: var(--icon-size);
    }
  `,
})
export class ShareButton {
  readonly title = input.required<string>();

  // False on the server and until the first browser render, so both render the same markup.
  protected readonly supported = signal(false);

  constructor() {
    afterNextRender(() => {
      this.supported.set(typeof navigator.share === 'function');
    });
  }

  protected async share(): Promise<void> {
    try {
      await navigator.share({
        title: this.title(),
        url: location.origin + location.pathname,
      });
    } catch (error) {
      // Closing the share sheet rejects with AbortError; it is not a failure.
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        throw error;
      }
    }
  }
}
