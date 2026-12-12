import { validate, type FieldTree, type SchemaPathTree } from '@angular/forms/signals';
import {
  pdfEntryError,
  publishedDateError,
  slidesUrlError,
  slugError,
  titleError,
  type DeckEntryField,
  type DeckSourceKind,
  type PdfChoice,
} from '../../../../data/deck-entry/deck-entry';
import type { DeckRegistrar, RegisterRequest, RegisterResult } from '../api/admin-api';
import { namedFields, type NamedField } from './deck-form-submit';
import { invalid } from './form-helpers';
import type { PdfThumbnailer } from './pdf-thumbnail';

export interface DeckFormModel {
  title: string;
  slug: string;
  publishedDate: string;
  kind: DeckSourceKind;
  slidesUrl: string;
  pdf: File | null;
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

function todayInJapan(): string {
  return new Date(Date.now() + JST_OFFSET_MS).toISOString().slice(0, 10);
}

type SourceModel = Pick<DeckFormModel, 'kind' | 'slidesUrl' | 'pdf'>;

function pdfSource(): SourceModel {
  return { kind: 'pdf', slidesUrl: '', pdf: null };
}

export function emptyDeckModel(): DeckFormModel {
  // Today in Japan, the day a deck is usually added.
  return { title: '', slug: '', publishedDate: todayInJapan(), ...pdfSource() };
}

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

function slidesUrlProblem(kind: DeckSourceKind, url: string) {
  return invalid(kind === 'google-slides' ? slidesUrlError(url) : undefined);
}

/** What the form can tell synchronously: the declared type and name stand in for the bytes the Worker checks. */
function fileChoiceOf(file: File): PdfChoice {
  const { size } = file;
  return { size, isPdf: isPdfFile(file) };
}

function pdfChoiceOf(file: File | null): PdfChoice | null {
  return file === null ? null : fileChoiceOf(file);
}

function pdfProblem(kind: DeckSourceKind, file: File | null) {
  return invalid(kind === 'pdf' ? pdfEntryError(pdfChoiceOf(file)) : undefined);
}

export function validateDeckForm(path: SchemaPathTree<DeckFormModel>): void {
  validate(path.title, ({ value }) => invalid(titleError(value())));
  validate(path.slug, ({ value }) => invalid(slugError(value())));
  validate(path.publishedDate, ({ value }) => invalid(publishedDateError(value())));
  validate(path.slidesUrl, ({ value, valueOf }) => slidesUrlProblem(valueOf(path.kind), value()));
  validate(path.pdf, ({ value, valueOf }) => pdfProblem(valueOf(path.kind), value()));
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

const UNREADABLE_PDF: RegisterResult = {
  ok: false,
  errors: [
    { field: 'pdf', message: 'The first page of this PDF could not be read. Choose another file.' },
  ],
};

async function readableRequest(
  model: DeckFormModel,
  thumbnailer: PdfThumbnailer,
): Promise<RegisterRequest | undefined> {
  try {
    return await requestOf(model, thumbnailer);
  } catch {
    return undefined;
  }
}

/** Sends the deck with the thumbnail of its PDF's first page; a PDF the thumbnailer cannot read is the PDF field's error. */
export async function registerDeck(
  model: DeckFormModel,
  registrar: DeckRegistrar,
  thumbnailer: PdfThumbnailer,
): Promise<RegisterResult> {
  const request = await readableRequest(model, thumbnailer);
  return request ? registrar(request) : UNREADABLE_PDF;
}

/** The fields under the names the registration API reports errors with, in the order the screen shows them. */
export function entryFormFields(
  form: FieldTree<DeckFormModel>,
  focusPdf: () => void,
): NamedField<DeckEntryField>[] {
  const { title, slug, publishedDate, slidesUrl, pdf } = form;
  const named = namedFields({ title, slug, publishedDate, slidesUrl });
  return [...named, { name: 'pdf', field: pdf, focus: focusPdf }];
}
