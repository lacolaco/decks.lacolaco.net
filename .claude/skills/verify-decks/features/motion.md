# Motion

A visitor sees small movements that answer an action: a deck's thumbnail grows into its viewer when a card is opened and shrinks back into the card on the way back, a pressed button shrinks slightly, a pressed card sinks into the surface, and the theme menu fades in. With `prefers-reduced-motion: reduce` none of them runs.

`src/app/core/view-transition/view-transition.ts` holds the route segment of the deck that the running navigation enters or leaves; the router's `onViewTransitionCreated` (`withDeckTransitions()`) sets it and clears it when the transition finishes. The list card of that deck carries `view-transition-name: deck-media` on `.thumbnail-frame` only during the transition (`injectDeckCardTransition()`); `.viewer-frame` of the deck page carries it always. The router restores the scroll position on back navigation (`withInMemoryScrolling`, part of `withDeckTransitions()`), so the card is on screen when the viewer shrinks into it.

## Sub-features

- `motion-morph` list to deck and deck to list (history back, the site title link, and after a direct visit of the deck page) animate `::view-transition-group(deck-media)` with both an old and a new image; the page itself cross-fades in 150ms.
- `motion-scroll` going back to a list that was scrolled restores the position before the animation starts; arriving by the site title link scrolls the list to the deck's card when it is off screen.
- `motion-press` a pressed `.control` scales to 0.94 and a pressed deck card shows an inset shadow.
- `motion-menu` the theme menu runs one animation when it opens.
- `motion-reduced` with reduced motion: no view-transition animation, no scale on press, no menu animation.

## How to get to it (user POV)

- Open the list, click a card, then go back with the browser or the site title. Press and hold a header button. Open the theme menu.

## Driving it with Chrome

- `node .claude/skills/verify-decks/browser-motion.mjs` (needs a running instance, and Google Chrome). It records the view-transition pseudo-elements that animate during each navigation, the scroll position while they run, the computed `transform` of a pressed control and card, and the animations of the open menu, then repeats the essentials with `reducedMotion: 'reduce'`. Evidence: `.verify/evidence/<stamp>-browser-motion.json`.

## Gotchas

- Do not run it against the live site: every visit stores `page_view` events.
- The name must be on exactly one element per snapshot. Two cards with `deck-media` at once make the browser skip the whole transition.
- The Google Slides embed logs warnings of its own origin; the script counts only messages of the site's origin. A published embed also throws uncaught errors (`Unexpected token '>'`, seen 2026-12-09) that reach `pageerror` with no source, so the script serves `docs.google.com` blank; the morph moves the viewer's frame, not the embed's content.
- A PDF page that is still loading is captured as it is; the morph then ends on the viewer's placeholder.
