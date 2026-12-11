import type { ElementRef, Signal, WritableSignal } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import type { DeckEntryField } from '../../../data/deck-entry';
import type { DeckRegistrar, EntryFieldError, RegisterRequest, RegisterResult } from './admin-api';
import { emptyDeckModel, type DeckFormModel } from './admin-entry-form';
import {
  formWideMessage,
  isTouchedInvalid,
  serverError,
  serverErrorsOf,
  unreachable,
  type Outcome,
  type SavedDeck,
  type ServerErrors,
} from './admin-form-flow';
import type { PdfThumbnailer } from './pdf-thumbnail';

/** What the Add screen's submit works on: the form, the services that send it, and where the result shows. */
export interface DeckFormContext {
  readonly model: Signal<DeckFormModel>;
  readonly form: FieldTree<DeckFormModel>;
  readonly registrar: DeckRegistrar;
  readonly thumbnailer: PdfThumbnailer;
  readonly origin: string;
  readonly created: WritableSignal<SavedDeck | null>;
  readonly formError: WritableSignal<string | null>;
  readonly pdfInput: Signal<ElementRef<HTMLInputElement> | undefined>;
}

type RegisterOutcome = Outcome<DeckFormContext>;

const PDF_UNREADABLE = 'The first page of this PDF could not be read. Choose another file.';

const unreadablePdf: RegisterOutcome = ({ form }) => [serverError(form.pdf, PDF_UNREADABLE)];

function clearFileInput(input: ElementRef<HTMLInputElement> | undefined): void {
  if (input) {
    input.nativeElement.value = '';
  }
}

function added(path: string, cachePurged: boolean): RegisterOutcome {
  return ({ origin, created, form, pdfInput }) => {
    created.set({ url: `${origin}${path}`, cachePurged });
    form().reset(emptyDeckModel());
    clearFileInput(pdfInput());
    return undefined;
  };
}

type EntryFieldTrees = Partial<Record<DeckEntryField, FieldTree<unknown>>>;

function fieldTreesOf({
  title,
  slug,
  publishedDate,
  slidesUrl,
  pdf,
}: FieldTree<DeckFormModel>): EntryFieldTrees {
  return { title, slug, publishedDate, slidesUrl, pdf };
}

function rejected(errors: readonly EntryFieldError[]): RegisterOutcome {
  return ({ form, formError }) => {
    const trees = fieldTreesOf(form);
    const treeOf = (field: DeckEntryField) => trees[field];
    formError.set(formWideMessage(errors, treeOf));
    return serverErrorsOf(errors, treeOf);
  };
}

function outcomeOf(result: RegisterResult): RegisterOutcome {
  return result.ok ? added(result.path, result.cachePurged) : rejected(result.errors);
}

async function pdfPayload(file: File, thumbnailer: PdfThumbnailer) {
  const bytes = await file.arrayBuffer();
  const thumbnail = await thumbnailer(bytes);
  return { file, thumbnail };
}

async function requestOf(
  { pdf, ...fields }: DeckFormModel,
  thumbnailer: PdfThumbnailer,
): Promise<RegisterRequest> {
  return fields.kind === 'pdf' && pdf
    ? { fields, pdf: await pdfPayload(pdf, thumbnailer) }
    : { fields };
}

async function post(registrar: DeckRegistrar, request: RegisterRequest): Promise<RegisterOutcome> {
  try {
    return outcomeOf(await registrar(request));
  } catch {
    return unreachable;
  }
}

async function sendDeck(
  model: DeckFormModel,
  registrar: DeckRegistrar,
  thumbnailer: PdfThumbnailer,
): Promise<RegisterOutcome> {
  try {
    return await post(registrar, await requestOf(model, thumbnailer));
  } catch {
    return unreadablePdf;
  }
}

/** Sends the deck. The API's field errors become the errors of the fields; the form-wide ones show under the fields. */
export async function registerDeck(context: DeckFormContext): Promise<ServerErrors | undefined> {
  const { model, registrar, thumbnailer } = context;
  const outcome = await sendDeck(model(), registrar, thumbnailer);
  return outcome(context);
}

interface Focusable {
  field: FieldTree<unknown>;
  focus(): void;
}

const boundControl = (field: FieldTree<unknown>): Focusable => ({
  field,
  focus: () => {
    field().focusBoundControl();
  },
});

function pdfInputFocusable(
  field: FieldTree<unknown>,
  input: Signal<ElementRef<HTMLInputElement> | undefined>,
): Focusable {
  return {
    field,
    focus: () => {
      input()?.nativeElement.focus();
    },
  };
}

function focusablesOf({ form, pdfInput }: DeckFormContext): Focusable[] {
  const { title, slug, publishedDate, slidesUrl, pdf } = form;
  const bound = [title, slug, publishedDate, slidesUrl].map((field) => boundControl(field));
  return [...bound, pdfInputFocusable(pdf, pdfInput)];
}

function focusFirstInvalid(context: DeckFormContext): void {
  const first = focusablesOf(context).find(({ field }) => isTouchedInvalid(field));
  first?.focus();
}

export function focusFirstInvalidUnlessSubmitted(
  submitted: boolean,
  context: DeckFormContext,
): void {
  if (!submitted) {
    focusFirstInvalid(context);
  }
}
