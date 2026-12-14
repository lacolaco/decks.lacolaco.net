import { ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';

/** Where a popup menu lives inside its component. */
export interface PopupMenuSelectors {
  /** The button that opens the menu and takes the focus back when it closes. */
  readonly button: string;
  /** Every item of the menu, for the arrow keys. */
  readonly items: string;
  /** The item that takes the focus when the menu opens. */
  readonly initial: string;
}

/** Focuses the first match of `selector` in `host` once the next render has put it in the DOM. */
export function focusAfterRender(injector: Injector, host: HTMLElement, selector: string): void {
  afterNextRender(
    () => {
      host.querySelector<HTMLElement>(selector)?.focus();
    },
    { injector },
  );
}

type MenuKeyHandler = (event: KeyboardEvent, items: HTMLElement[], close: () => void) => void;

const leaveMenu: MenuKeyHandler = (event, _items, close) => {
  // The menu stays in the DOM until the next render; inert takes it out of the tab order,
  // so Tab moves on from the button to what follows the menu.
  (event.currentTarget as HTMLElement).inert = true;
  close();
};

/** Moves the focus to the item at the index `indexFor` gives for the focused item's index and the item count. */
function focusItem(indexFor: (current: number, count: number) => number): MenuKeyHandler {
  return (event, items) => {
    event.preventDefault();
    items[indexFor(items.indexOf(event.target as HTMLElement), items.length)].focus();
  };
}

const MENU_KEY_HANDLERS: Record<string, MenuKeyHandler> = {
  Escape: leaveMenu,
  Tab: leaveMenu,
  ArrowDown: focusItem((current, count) => (current + 1) % count),
  ArrowUp: focusItem((current, count) => (current - 1 + count) % count),
  Home: focusItem(() => 0),
  End: focusItem((_current, count) => count - 1),
};

function keyHandlerFor(event: KeyboardEvent): MenuKeyHandler | undefined {
  return MENU_KEY_HANDLERS[event.key];
}

function claimKey(event: KeyboardEvent): void {
  event.stopPropagation();
}

function runKeyHandler(
  handler: MenuKeyHandler | undefined,
  event: KeyboardEvent,
  items: HTMLElement[],
  close: () => void,
): void {
  if (handler) {
    handler(event, items, close);
  }
}

/** Keys pressed in the menu belong to it; the PDF viewer turns pages on arrow keys at the window. */
function handleMenuKeydown(event: KeyboardEvent, items: HTMLElement[], close: () => void): void {
  claimKey(event);
  runKeyHandler(keyHandlerFor(event), event, items, close);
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

  /** Arrow keys, Home and End move between the items and wrap; Escape and Tab close the menu. */
  onKeydown(event: KeyboardEvent): void {
    handleMenuKeydown(
      event,
      [...this.host.querySelectorAll<HTMLElement>(this.selectors.items)],
      () => {
        this.close();
      },
    );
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
