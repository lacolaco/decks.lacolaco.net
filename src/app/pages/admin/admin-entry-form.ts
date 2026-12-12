import { validate, type SchemaPathTree } from '@angular/forms/signals';
import {
  pdfEntryError,
  publishedDateError,
  slidesUrlError,
  slugError,
  titleError,
  type DeckSourceKind,
  type PdfChoice,
} from '../../../data/deck-entry';
import { invalid } from './form-helpers';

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
