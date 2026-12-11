import { ElementRef, Injector, computed, inject, signal } from '@angular/core';
import { focusAfterRender } from './focus-after-render';
import { handleMenuKeydown, menuItems } from './menu-keyboard';

/** Where a popup menu lives inside its component. */
export interface PopupMenuSelectors {
  /** The button that opens the menu and takes the focus back when it closes. */
  readonly button: string;
  /** Every item of the menu, for the arrow keys. */
  readonly items: string;
  /** The item that takes the focus when the menu opens. */
  readonly initial: string;
}

/** The open state of a component's popup menu and the focus moves that go with opening and closing it. */
export class PopupMenu<T> {
  /** The open menu's content, or null while it is closed. */
  readonly content = signal<T | null>(null);
  readonly isOpen = computed(() => this.content() !== null);

  constructor(
    private readonly host: HTMLElement,
    private readonly injector: Injector,
    private readonly selectors: PopupMenuSelectors,
  ) {}

  /** Opens the menu with what `open` gives, or closes it when it is open. */
  toggle(open: () => T): void {
    this.content.update((content) => (content === null ? open() : null));
    this.focusInitialItem();
  }

  /** Closes the menu and gives the focus back to its button. */
  close(): void {
    this.content.set(null);
    this.host.querySelector<HTMLElement>(this.selectors.button)?.focus();
  }

  /** Closes the menu and leaves the focus where the visitor moved it. */
  dismiss(): void {
    this.content.set(null);
  }

  /** Closes the menu when a click or focus lands outside `area`. */
  dismissIfOutside(event: Event, area: HTMLElement): void {
    if (this.isOpen() && !area.contains(event.target as Node)) {
      this.dismiss();
    }
  }

  onKeydown(event: KeyboardEvent): void {
    handleMenuKeydown(event, menuItems(this.host, this.selectors.items), () => {
      this.close();
    });
  }

  private focusInitialItem(): void {
    if (this.isOpen()) {
      focusAfterRender(this.injector, this.host, this.selectors.initial);
    }
  }
}

/** A popup menu of the component being created. */
export function injectPopupMenu<T>(selectors: PopupMenuSelectors): PopupMenu<T> {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  return new PopupMenu<T>(host, inject(Injector), selectors);
}
