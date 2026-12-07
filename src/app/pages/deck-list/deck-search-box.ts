import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  model,
  signal,
} from '@angular/core';

/** The list page's search control: a button in the site header that turns into the search field in place. */
@Component({
  selector: 'deck-search-box',
  template: `
    @if (open()) {
      <div class="search-field">
        <input
          class="search-input"
          type="search"
          placeholder="Search by title"
          aria-label="Search decks by title"
          autocomplete="off"
          [value]="query()"
          (input)="onInput($event)"
          (blur)="closeIfEmpty()"
          (keydown.escape)="close()"
        />
        <button
          type="button"
          class="control search-action"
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
        class="control search-action search-open"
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
  styles: `
    :host {
      display: flex;
    }

    .search-field {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
    }

    .search-input {
      width: 16rem;
      min-width: 0;
      height: 32px;
      padding: 0 var(--space-sm);
      font: inherit;
      font-size: var(--font-size-sm);
      color: var(--text);
      background-color: var(--surface);
      border: 1px solid var(--border-control);
      border-radius: var(--radius-md);
    }

    .search-action {
      flex-shrink: 0;
      width: 32px;
      height: 32px;
      padding: 0;
    }

    .action-icon {
      width: 1.125rem;
      height: 1.125rem;
    }

    @media (max-width: 640px) {
      /* The field takes the whole header row, over the site title and the other actions,
         so opening it never changes the header's height. The row is the positioned ancestor. */
      .search-field {
        position: absolute;
        top: 50%;
        right: var(--page-padding);
        left: var(--page-padding);
        z-index: 2;
        translate: 0 -50%;
        background-color: var(--surface);
      }

      .search-input {
        flex: 1;
        width: auto;
        /* Below 16px iOS Safari zooms the page when the field takes the focus. */
        font-size: 16px;
      }
    }
  `,
})
export class DeckSearchBox {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  readonly query = model('');
  protected readonly open = signal(false);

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

  protected closeIfEmpty(): void {
    if (this.query() === '') {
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
