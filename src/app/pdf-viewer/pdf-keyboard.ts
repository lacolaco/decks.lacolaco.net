/** One direction of page navigation, as the keyboard handler sees it. */
export interface Pager {
  enabled: () => boolean;
  go: () => void;
}

const NO_PAGER: Pager = { enabled: () => false, go: () => undefined };

function isFormField(target: Element): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  );
}

function isContentEditable(target: Element): boolean {
  return target instanceof HTMLElement && target.isContentEditable;
}

function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof Element && (isFormField(target) || isContentEditable(target));
}

function hasModifier(event: KeyboardEvent): boolean {
  return event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
}

function isEditingKeydown(event: KeyboardEvent): boolean {
  return isEditableTarget(event.target);
}

function isPlainKeydown(event: KeyboardEvent): boolean {
  return !hasModifier(event) && !isEditingKeydown(event);
}

function activateIfEnabled(pager: Pager, event: KeyboardEvent): void {
  if (pager.enabled()) {
    event.preventDefault();
    pager.go();
  }
}

function pressKey(pagerByKey: ReadonlyMap<string, Pager>, event: KeyboardEvent): void {
  const { key } = event;
  activateIfEnabled(pagerByKey.get(key) ?? NO_PAGER, event);
}

/** Turns the page for a plain arrow key, unless focus is in an editable element or the page cannot turn. */
export function handleKeydown(pagerByKey: ReadonlyMap<string, Pager>, event: KeyboardEvent): void {
  if (isPlainKeydown(event)) {
    pressKey(pagerByKey, event);
  }
}
