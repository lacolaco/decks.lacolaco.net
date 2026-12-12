import { ElementRef, Service, type Signal, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  type ActivatedRouteSnapshot,
  Router,
  type RouterFeatures,
  Scroll,
  type ViewTransitionInfo,
  withInMemoryScrolling,
  withViewTransitions,
} from '@angular/router';
import { filter } from 'rxjs';

/** `view-transition-name` shared by a deck's thumbnail on the list and its viewer on the deck page (deck-detail.css). */
const DECK_MEDIA_TRANSITION_NAME = 'deck-media';

@Service()
class DeckTransition {
  /** Route segment of the deck the running navigation enters or leaves; its list card carries the shared name. */
  readonly segment = signal<string | null>(null);
  /** The list card's link path of that deck. */
  readonly path = computed(() => {
    const segment = this.segment();
    return segment === null ? null : `/${segment}`;
  });
}

function deckSegment(root: ActivatedRouteSnapshot): string | null {
  return root.firstChild?.paramMap.get('deckSlugId') ?? null;
}

/** `onViewTransitionCreated` of the router: names the deck of the navigation, in either direction. */
function trackDeckTransition({ transition, from, to }: ViewTransitionInfo): void {
  const state = inject(DeckTransition);
  state.segment.set(deckSegment(to) ?? deckSegment(from));
  void transition.finished.finally(() => {
    state.segment.set(null);
  });
}

/**
 * Router features of the list and deck morph. Going back restores the list's scroll position,
 * so the viewer morphs into a thumbnail that is on screen.
 */
export function withDeckTransitions(): RouterFeatures[] {
  return [
    withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
    withViewTransitions({ onViewTransitionCreated: trackDeckTransition }),
  ];
}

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
function keepTransitionCardVisible(host: HTMLElement, path: Signal<string | null>): void {
  inject(Router)
    .events.pipe(takeUntilDestroyed(), filter(isScrollToTop))
    .subscribe(() => {
      centerCard(host, path());
    });
}

/**
 * The list side of the morph for the list component being created, whose cards are its `a.deck-card` links.
 * Returns the `view-transition-name` of the thumbnail of the card linking to `path`: the shared name while a
 * navigation enters or leaves that deck, otherwise null.
 */
export function injectDeckCardTransition(): (path: string) => string | null {
  const transitionPath = inject(DeckTransition).path;
  keepTransitionCardVisible(
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement,
    transitionPath,
  );
  return (path) => (path === transitionPath() ? DECK_MEDIA_TRANSITION_NAME : null);
}
