import { Component, ElementRef, Injector, afterNextRender, inject, model } from '@angular/core';

/** The list page's search control: a button in the site header that turns into the search field in place. */
@Component({
  selector: 'deck-search-box',
  template: `
    @if (open()) {
      <div class="search-field" (focusout)="closeIfLeftEmpty($event)">
        <input
          class="search-input"
          type="search"
          placeholder="Search by title"
          aria-label="Search decks by title"
          autocomplete="off"
          [value]="query()"
          (input)="onInput($event)"
          (keydown.escape)="close()"
        />
        <button
          type="button"
          class="control icon-button search-action"
          aria-label="Close search"
          (click)="close()"
        >
          <!-- Icons: Lucide (ISC), https://lucide.dev -->
          <svg
            aria-hidden="true"
            class="action-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </div>
    } @else {
      <button
        type="button"
        class="control icon-button search-action search-open"
        aria-label="Search decks"
        (click)="openField()"
      >
        <svg
          aria-hidden="true"
          class="action-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
      </button>
    }
  `,
  styleUrl: './deck-search-box.css',
})
export class DeckSearchBox {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  readonly query = model('');
  /** True while the field shows; the page tells the header, which hides what the field covers. */
  readonly open = model(false);

  protected onInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected openField(): void {
    this.open.set(true);
    this.focusAfterRender('.search-input');
  }

  /** Ends the search: the list shows every deck again. */
  protected close(): void {
    this.query.set('');
    this.open.set(false);
    this.focusAfterRender('.search-open');
  }

  /** The focus leaving an empty field and its close button closes it; moving between the two does not. */
  protected closeIfLeftEmpty(event: FocusEvent): void {
    const field = event.currentTarget as HTMLElement;
    if (this.query() === '' && !field.contains(event.relatedTarget as Node | null)) {
      this.open.set(false);
    }
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(
      () => {
        this.host.querySelector<HTMLElement>(selector)?.focus();
      },
      { injector: this.injector },
    );
  }
}
