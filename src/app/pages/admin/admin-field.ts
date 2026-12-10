import { booleanAttribute, Component, computed, input } from '@angular/core';
import { FormField, type FieldTree } from '@angular/forms/signals';
import { errorOf } from './form-helpers';

type FieldType = 'text' | 'url' | 'date' | 'textarea';

/** A labelled text control bound to one form field, with its hint and its error message. */
@Component({
  selector: 'deck-admin-field',
  imports: [FormField],
  template: `
    <label class="label" [for]="fieldId()">{{ label() }}</label>
    @if (type() === 'textarea') {
      <textarea
        class="input textarea"
        rows="4"
        [id]="fieldId()"
        [formField]="field()"
        [attr.aria-invalid]="message() ? 'true' : null"
        [attr.aria-describedby]="describedBy()"
      ></textarea>
    } @else {
      <input
        class="input"
        [id]="fieldId()"
        [type]="type()"
        [formField]="field()"
        [attr.autocomplete]="autocomplete()"
        [attr.autocapitalize]="verbatim() ? 'none' : null"
        [attr.spellcheck]="verbatim() ? 'false' : null"
        [attr.placeholder]="placeholder()"
        [attr.aria-invalid]="message() ? 'true' : null"
        [attr.aria-describedby]="describedBy()"
      />
    }
    @if (hint(); as text) {
      <p class="hint" [id]="fieldId() + '-hint'">{{ text }}</p>
    }
    @if (message(); as text) {
      <p class="error" [id]="fieldId() + '-error'">{{ text }}</p>
    }
  `,
  styleUrl: './admin-form.css',
})
export class AdminField {
  readonly fieldId = input.required<string>();
  readonly label = input.required<string>();
  readonly field = input.required<FieldTree<string>>();
  readonly type = input<FieldType>('text');
  readonly hint = input<string>();
  readonly placeholder = input<string>();
  readonly autocomplete = input<'off'>();
  /** Typed exactly as entered: no automatic capitalization or spelling correction. */
  readonly verbatim = input(false, { transform: booleanAttribute });

  protected readonly message = computed(() => errorOf(this.field()));

  protected readonly describedBy = computed(() => {
    const ids = [
      this.hint() === undefined ? null : `${this.fieldId()}-hint`,
      this.message() === null ? null : `${this.fieldId()}-error`,
    ].filter((id) => id !== null);
    return ids.length === 0 ? null : ids.join(' ');
  });
}
