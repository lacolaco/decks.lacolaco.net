import { Component, input } from '@angular/core';

/** The status line after a deck is saved, with a warning when the public pages' cache was not purged. */
@Component({
  selector: 'deck-admin-saved-notice',
  template: `
    {{ verb() }} <a [href]="result().url">{{ result().url }}</a>
    @if (!result().cachePurged) {
      <p class="notice-detail">
        The deck is saved, but public pages may show the old list until the cache is purged.
      </p>
    }
  `,
  styleUrl: './admin-form.css',
})
export class AdminSavedNotice {
  readonly verb = input.required<'Added' | 'Saved'>();
  readonly result = input.required<{ url: string; cachePurged: boolean }>();
}
