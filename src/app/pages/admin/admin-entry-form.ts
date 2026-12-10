import { validate, type SchemaPathTree } from '@angular/forms/signals';
import {
  pdfSizeError,
  publishedDateError,
  slidesUrlError,
  slugError,
  titleError,
  type DeckSourceKind,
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

function pdfFileError(file: File): string | undefined {
  const { size } = file;
  return isPdfFile(file) ? pdfSizeError(size) : 'The file is not a PDF.';
}

function pdfChoiceError(file: File | null): string | undefined {
  return file === null ? 'Choose a PDF file.' : pdfFileError(file);
}

function pdfProblem(kind: DeckSourceKind, file: File | null) {
  return invalid(kind === 'pdf' ? pdfChoiceError(file) : undefined);
}

export function validateDeckForm(path: SchemaPathTree<DeckFormModel>): void {
  validate(path.title, ({ value }) => invalid(titleError(value())));
  validate(path.slug, ({ value }) => invalid(slugError(value())));
  validate(path.publishedDate, ({ value }) => invalid(publishedDateError(value())));
  validate(path.slidesUrl, ({ value, valueOf }) => slidesUrlProblem(valueOf(path.kind), value()));
  validate(path.pdf, ({ value, valueOf }) => pdfProblem(valueOf(path.kind), value()));
}
