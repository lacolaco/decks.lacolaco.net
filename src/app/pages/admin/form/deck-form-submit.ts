import { DOCUMENT } from '@angular/common';
import { afterNextRender, inject, Injector, signal } from '@angular/core';
import type { FieldTree, FormSubmitOptions, ValidationError } from '@angular/forms/signals';
import type { FieldError, Saved, SaveResult } from '../api/admin-api';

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

/**
 * The `submission` option of a deck form, which `[formRoot]` runs on submit: it sends the form, puts the API's errors
 * on its fields, focuses the first invalid one and keeps the result to show.
 */
export class DeckFormSubmit<M, F extends string, S extends Saved> {
  private readonly origin = inject(DOCUMENT).location.origin;
  private readonly injector = inject(Injector);
  private readonly savedDeck = signal<SavedDeck | null>(null);
  private readonly error = signal<string | null>(null);
  private readonly options: DeckFormSubmitOptions<M, F, S>;

  /** Set after a save; cleared by the next submit. */
  readonly saved = this.savedDeck.asReadonly();
  /** The errors no field shows, or the unreachable server; cleared by the next submit. */
  readonly formError = this.error.asReadonly();
  /** Pass as `submission` to `form()`. Signal Forms runs `action` on a valid submit and `onInvalid` otherwise. */
  readonly submission: FormSubmitOptions<M, unknown> = {
    action: (form) => this.action(form),
    onInvalid: (form) => {
      this.clearNotices();
      this.focusFirstInvalid(form);
    },
  };

  constructor(options: DeckFormSubmitOptions<M, F, S>) {
    this.options = options;
  }

  private clearNotices(): void {
    this.savedDeck.set(null);
    this.error.set(null);
  }

  private async action(form: FieldTree<M>): Promise<Outcome> {
    this.clearNotices();
    const result = await this.sent(form);
    const outcome = result ? this.applied(form, result) : this.unreachable();
    this.focusAfterRejection(form, outcome);
    return outcome;
  }

  private async sent(form: FieldTree<M>): Promise<SaveResult<F, S> | undefined> {
    try {
      return await this.options.send(form().value());
    } catch {
      return undefined;
    }
  }

  private applied(form: FieldTree<M>, result: SaveResult<F, S>): Outcome {
    return isStored(result) ? this.stored(result) : this.rejected(form, result);
  }

  private stored(result: Stored<S>): Outcome {
    this.options.onSaved(result);
    this.savedDeck.set(savedDeckOf(this.origin, result));
    return undefined;
  }

  private rejected(form: FieldTree<M>, { errors }: Rejected<F>): ServerErrors {
    const fields = this.options.fields(form);
    this.error.set(formWideMessage(errors, fields));
    return serverErrorsOf(errors, fields);
  }

  private unreachable(): Outcome {
    this.error.set(UNREACHABLE);
    return undefined;
  }

  /** Signal Forms puts the returned errors on the fields after the action ends; the focus waits until they show. */
  private focusAfterRejection(form: FieldTree<M>, outcome: Outcome): void {
    if (outcome?.length) {
      afterNextRender(
        () => {
          this.focusFirstInvalid(form);
        },
        { injector: this.injector },
      );
    }
  }

  private focusFirstInvalid(form: FieldTree<M>): void {
    focusField(this.options.fields(form).find(isTouchedInvalid));
  }
}
