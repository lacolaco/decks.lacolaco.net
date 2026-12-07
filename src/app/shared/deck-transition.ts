import { Service, inject, signal } from '@angular/core';
import type { ActivatedRouteSnapshot, ViewTransitionInfo } from '@angular/router';

/** `view-transition-name` shared by a deck's thumbnail on the list and its viewer on the deck page. */
export const DECK_MEDIA_TRANSITION_NAME = 'deck-media';

function deckSegment(root: ActivatedRouteSnapshot): string | null {
  return root.firstChild?.paramMap.get('deckSlugId') ?? null;
}

@Service()
export class DeckTransition {
  /** Route segment of the deck the running navigation enters or leaves; its list card carries the shared name. */
  readonly segment = signal<string | null>(null);
}

/** `onViewTransitionCreated` of the router: names the deck of the navigation, in either direction. */
export function trackDeckTransition({ transition, from, to }: ViewTransitionInfo): void {
  const state = inject(DeckTransition);
  state.segment.set(deckSegment(to) ?? deckSegment(from));
  void transition.finished.finally(() => {
    state.segment.set(null);
  });
}
