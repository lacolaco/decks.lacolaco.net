import { inject } from '@angular/core';
import type { ActivatedRouteSnapshot, ViewTransitionInfo } from '@angular/router';
import { DeckTransition } from './deck-transition';

function deckSegment(root: ActivatedRouteSnapshot): string | null {
  return root.firstChild?.paramMap.get('deckSlugId') ?? null;
}

/** `onViewTransitionCreated` of the router: names the deck of the navigation, in either direction. */
export function trackDeckTransition({ transition, from, to }: ViewTransitionInfo): void {
  const state = inject(DeckTransition);
  state.segment.set(deckSegment(to) ?? deckSegment(from));
  void transition.finished.finally(() => {
    state.segment.set(null);
  });
}
