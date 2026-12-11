import { type Signal, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, Scroll } from '@angular/router';
import { filter } from 'rxjs';

function isScrollToTop(event: unknown): event is Scroll {
  return event instanceof Scroll && event.position === null;
}

function isOffScreen(rect: DOMRect): boolean {
  return rect.top < 0 || rect.bottom > window.innerHeight;
}

function centerIfOffScreen(card: Element | null): void {
  if (card && isOffScreen(card.getBoundingClientRect())) {
    card.scrollIntoView({ block: 'center' });
  }
}

function centerCard(host: HTMLElement, path: string | null): void {
  if (path !== null) {
    // The router's own subscriber scrolls to the top on the same event; a microtask runs after every subscriber.
    queueMicrotask(() => {
      centerIfOffScreen(host.querySelector(`a.deck-card[href="${path}"]`));
    });
  }
}

/**
 * Arriving from a deck page by a link starts the list at the top, where the deck's card can be off screen
 * and the viewer would shrink into nothing visible. The router emits Scroll after it has set its own position.
 */
export function keepTransitionCardVisible(host: HTMLElement, path: Signal<string | null>): void {
  inject(Router)
    .events.pipe(takeUntilDestroyed(), filter(isScrollToTop))
    .subscribe(() => {
      centerCard(host, path());
    });
}
