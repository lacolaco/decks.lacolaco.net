/** The items of the menu inside `host`, in document order. */
export function menuItems(host: HTMLElement, selector: string): HTMLElement[] {
  return [...host.querySelectorAll<HTMLElement>(selector)];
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
export function handleMenuKeydown(
  event: KeyboardEvent,
  items: HTMLElement[],
  close: () => void,
): void {
  claimKey(event);
  runKeyHandler(keyHandlerFor(event), event, items, close);
}
