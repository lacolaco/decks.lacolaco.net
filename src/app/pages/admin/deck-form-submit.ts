import { DOCUMENT } from '@angular/common';
import { computed, inject, signal } from '@angular/core';
import { submit, type FieldTree, type ValidationError } from '@angular/forms/signals';
import type { FieldError, Saved, SaveResult } from './admin-api';

/** The address of the deck saved last, and whether the cached public pages were purged. */
export interface SavedDeck {
  url: string;
  cachePurged: boolean;
}

/** A form field under the name the API reports its errors with. `focus` stands in when no control is bound to it. */
export interface NamedField<F extends string> {
  name: F;
  field: FieldTree<unknown>;
  focus?: () => void;
}

export interface DeckFormSubmitOptions<M, F extends string, S extends Saved> {
  form: FieldTree<M>;
  /** The fields in the order the screen shows them. An error under any other name shows under the fields. */
  fields: (form: FieldTree<M>) => readonly NamedField<F>[];
  /** Sends the form's value. It rejects only when the server cannot be reached. */
  send: (value: M) => Promise<SaveResult<F, S>>;
  /** Runs once the deck is saved, before the saved notice shows. */
  onSaved: (saved: S) => void;
}

/** Fields named by their keys, in the order of the keys. */
export function namedFields<F extends string>(
  fields: Record<F, FieldTree<unknown>>,
): NamedField<F>[] {
  return Object.entries<FieldTree<unknown>>(fields).map(([name, field]) => ({
    name: name as F,
    field,
  }));
}

const UNREACHABLE = 'The server could not be reached. Try again.';

type ServerErrors = ValidationError.WithFieldTree[];

/** What the submit action gives Signal Forms: the errors to put on the fields, or none. */
type Outcome = ServerErrors | undefined;

type Stored<S> = { ok: true } & S;

interface Rejected<F extends string> {
  errors: readonly FieldError<F>[];
}

const isStored = <F extends string, S extends Saved>(
  result: SaveResult<F, S>,
): result is Stored<S> => result.ok;

function namedOf<F extends string>(fields: readonly NamedField<F>[], name: F) {
  return fields.find((entry) => entry.name === name);
}

function serverErrorsOn(named: NamedField<string> | undefined, message: string): ServerErrors {
  return named ? [{ kind: 'server', message, fieldTree: named.field }] : [];
}

function serverErrorsOf<F extends string>(
  errors: readonly FieldError<F>[],
  fields: readonly NamedField<F>[],
): ServerErrors {
  return errors.flatMap(({ field, message }) => serverErrorsOn(namedOf(fields, field), message));
}

function formWideMessage<F extends string>(
  errors: readonly FieldError<F>[],
  fields: readonly NamedField<F>[],
): string | null {
  const unnamed = errors.filter(({ field }) => !namedOf(fields, field));
  return unnamed.length > 0 ? unnamed.map(({ message }) => message).join(' ') : null;
}

const isTouchedInvalid = ({ field }: NamedField<string>): boolean =>
  field().touched() && field().invalid();

function focusOf({ field, focus }: NamedField<string>): () => void {
  return (
    focus ??
    (() => {
      field().focusBoundControl();
    })
  );
}

function focusField(named: NamedField<string> | undefined): void {
  if (named) {
    focusOf(named)();
  }
}

const savedDeckOf = (origin: string, { path, cachePurged }: Saved): SavedDeck => ({
  url: `${origin}${path}`,
  cachePurged,
});

/** Sends a deck form, puts the API's errors on its fields, focuses the first invalid one and keeps the result to show. */
export class DeckFormSubmit<M, F extends string, S extends Saved> {
  private readonly origin = inject(DOCUMENT).location.origin;
  private readonly savedDeck = signal<SavedDeck | null>(null);
  private readonly error = signal<string | null>(null);
  private readonly options: DeckFormSubmitOptions<M, F, S>;

  /** Set after a save; cleared by the next submit. */
  readonly saved = this.savedDeck.asReadonly();
  /** The errors no field shows, or the unreachable server; cleared by the next submit. */
  readonly formError = this.error.asReadonly();
  readonly pending = computed(() => this.options.form().submitting());

  constructor(options: DeckFormSubmitOptions<M, F, S>) {
    this.options = options;
  }

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    this.clearNotices();
    const submitted = await submit(this.options.form, () => this.action());
    this.focusFirstInvalidUnless(submitted);
  }

  private clearNotices(): void {
    this.savedDeck.set(null);
    this.error.set(null);
  }

  private async action(): Promise<Outcome> {
    const result = await this.sent();
    return result ? this.applied(result) : this.unreachable();
  }

  private async sent(): Promise<SaveResult<F, S> | undefined> {
    const { form, send } = this.options;
    try {
      return await send(form().value());
    } catch {
      return undefined;
    }
  }

  private applied(result: SaveResult<F, S>): Outcome {
    return isStored(result) ? this.stored(result) : this.rejected(result);
  }

  private stored(result: Stored<S>): Outcome {
    this.options.onSaved(result);
    this.savedDeck.set(savedDeckOf(this.origin, result));
    return undefined;
  }

  private rejected({ errors }: Rejected<F>): ServerErrors {
    const fields = this.fields();
    this.error.set(formWideMessage(errors, fields));
    return serverErrorsOf(errors, fields);
  }

  private unreachable(): Outcome {
    this.error.set(UNREACHABLE);
    return undefined;
  }

  private fields(): readonly NamedField<F>[] {
    const { form, fields } = this.options;
    return fields(form);
  }

  private focusFirstInvalidUnless(submitted: boolean): void {
    if (!submitted) {
      focusField(this.fields().find(isTouchedInvalid));
    }
  }
}
