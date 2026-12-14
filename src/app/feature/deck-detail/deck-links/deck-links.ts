import { Component, input } from '@angular/core';
import type { DeckLink } from '../../../../data/deck/deck';

/** The deck's related links, as a titled list. */
@Component({
  selector: 'decks-deck-links',
  template: `
    <section aria-labelledby="deck-links-heading">
      <h2 id="deck-links-heading" class="deck-links-heading">Related links</h2>
      <ul class="deck-links-list">
        @for (link of links(); track link.url) {
          <li>
            <a [href]="link.url">{{ link.title }}</a>
          </li>
        }
      </ul>
    </section>
  `,
  styleUrl: './deck-links.css',
})
export class DeckLinks {
  readonly links = input.required<readonly DeckLink[]>();
}
