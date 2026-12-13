import { Component, ViewEncapsulation, computed, input } from '@angular/core';
import { renderDescription } from '../../../../data/deck/deck-description';

/** A deck description written in Markdown. The rendered elements come from innerHTML, so the styles are not encapsulated. */
@Component({
  selector: 'decks-deck-description',
  template: `<div [innerHTML]="html()"></div>`,
  styleUrl: './deck-description.css',
  encapsulation: ViewEncapsulation.None,
})
export class DeckDescription {
  readonly source = input.required<string>();

  readonly html = computed(() => renderDescription(this.source()));
}
