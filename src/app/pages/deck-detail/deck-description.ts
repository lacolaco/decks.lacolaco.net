import { Component, ViewEncapsulation, computed, input } from '@angular/core';
import { renderDescription } from '../../../data/deck-description';

/** A deck description written in Markdown. The rendered elements come from innerHTML, so the styles are not encapsulated. */
@Component({
  selector: 'deck-description',
  template: `<div [innerHTML]="html()"></div>`,
  styles: `
    deck-description {
      display: block;
    }

    deck-description p,
    deck-description ul,
    deck-description ol {
      margin: 0 0 var(--space-sm);
    }

    deck-description > div > :last-child {
      margin-bottom: 0;
    }

    deck-description :is(ul, ol) {
      padding-left: 1.5em;
    }

    deck-description code {
      font-family: ui-monospace, monospace;
      font-size: 0.9em;
    }
  `,
  encapsulation: ViewEncapsulation.None,
})
export class DeckDescription {
  readonly source = input.required<string>();

  protected readonly html = computed(() => renderDescription(this.source()));
}
