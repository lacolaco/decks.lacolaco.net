import type { WritableSignal } from '@angular/core';
import type { FieldTree, ValidationError } from '@angular/forms/signals';

/** The address of the deck saved last, and whether the cached public pages were purged. */
export interface SavedDeck {
  url: string;
  cachePurged: boolean;
}

interface FieldMessage<F> {
  field: F;
  message: string;
}

type FieldTreeOf<F> = (field: F) => FieldTree<unknown> | undefined;

export type ServerErrors = readonly ValidationError.WithFieldTree[];

/** What came back from the API, as the change it makes to a form `C`; it returns the field errors to show. */
export type Outcome<C> = (context: C) => ServerErrors | undefined;

const UNREACHABLE = 'The server could not be reached. Try again.';

export const unreachable: Outcome<{ formError: WritableSignal<string | null> }> = ({
  formError,
}) => {
  formError.set(UNREACHABLE);
  return undefined;
};

export function serverError(
  fieldTree: FieldTree<unknown>,
  message: string,
): ValidationError.WithFieldTree {
  return { kind: 'server', message, fieldTree };
}

function serverErrorsFor(fieldTree: FieldTree<unknown> | undefined, message: string) {
  return fieldTree ? [serverError(fieldTree, message)] : [];
}

/** The API's errors on fields that have a control, as the errors of those fields. */
export function serverErrorsOf<F>(
  errors: readonly FieldMessage<F>[],
  treeOf: FieldTreeOf<F>,
): ServerErrors {
  return errors.flatMap(({ field, message }) => serverErrorsFor(treeOf(field), message));
}

function formWideMessages<F>(errors: readonly FieldMessage<F>[], treeOf: FieldTreeOf<F>) {
  return errors.filter(({ field }) => !treeOf(field)).map(({ message }) => message);
}

/** The API's errors on no field with a control, joined to show under the fields. */
export function formWideMessage<F>(
  errors: readonly FieldMessage<F>[],
  treeOf: FieldTreeOf<F>,
): string | null {
  const messages = formWideMessages(errors, treeOf);
  return messages.length > 0 ? messages.join(' ') : null;
}

export function clearNotices(...notices: { set(value: null): void }[]): void {
  notices.forEach((notice) => {
    notice.set(null);
  });
}

export const isTouchedInvalid = (field: FieldTree<unknown>): boolean =>
  field().touched() && field().invalid();
