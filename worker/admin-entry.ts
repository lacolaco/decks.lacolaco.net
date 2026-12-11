import {
  DECK_SOURCE_KINDS,
  MAX_PDF_BYTES,
  MAX_THUMBNAIL_BYTES,
  isPdf,
  isPng,
  pdfSizeError,
  publishedAtOfDate,
  validateEntryFields,
  type DeckEntryField,
  type DeckEntryFields,
  type DeckSourceKind,
} from '../src/data/deck-entry';
import {
  assertContentType,
  contentTypeOf,
  fieldRejection,
  listRejection,
  readBody,
  type FieldError,
} from './admin-http';

type Bytes = Uint8Array<ArrayBuffer>;
type FieldErrors = Partial<Record<DeckEntryField, string>>;

/** The files of a PDF deck; both are `null` for any other kind. */
export interface Upload {
  pdf: Bytes | null;
  thumbnail: Bytes | null;
}

/** A registration the form sent and that passed every check of the fields. */
export interface Entry {
  fields: DeckEntryFields;
  upload: Upload;
  publishedAt: string;
}

// The fields of a request are a few hundred bytes next to the files.
const MAX_REQUEST_BYTES = MAX_PDF_BYTES + MAX_THUMBNAIL_BYTES + 64 * 1024;
const NO_UPLOAD: Upload = { pdf: null, thumbnail: null };

async function parseForm(body: Bytes, contentType: string): Promise<FormData> {
  try {
    return await new Response(body, { headers: { 'Content-Type': contentType } }).formData();
  } catch {
    throw fieldRejection('form', 'The form could not be read.', 400);
  }
}

async function readForm(request: Request): Promise<FormData> {
  const contentType = contentTypeOf(request);
  assertContentType(contentType, 'multipart/form-data', 'Send the form as multipart/form-data.');
  const body = await readBody(request, MAX_REQUEST_BYTES);
  return parseForm(body, contentType);
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

async function fileBytes(form: FormData, name: string): Promise<Bytes | null> {
  const value = form.get(name);
  return value instanceof File ? new Uint8Array(await value.arrayBuffer()) : null;
}

function assertSourceKind(kind: string): asserts kind is DeckSourceKind {
  if (!(DECK_SOURCE_KINDS as readonly string[]).includes(kind)) {
    throw fieldRejection('form', 'Choose Google Slides or PDF.', 400);
  }
}

function sourceKind(form: FormData): DeckSourceKind {
  const kind = text(form, 'kind');
  assertSourceKind(kind);
  return kind;
}

function textFields(form: FormData): Omit<DeckEntryFields, 'kind'> {
  return {
    title: text(form, 'title').trim(),
    slug: text(form, 'slug'),
    publishedDate: text(form, 'publishedDate'),
    slidesUrl: text(form, 'slidesUrl').trim(),
  };
}

async function readUpload(form: FormData, kind: DeckSourceKind): Promise<Upload> {
  return kind === 'pdf'
    ? { pdf: await fileBytes(form, 'pdf'), thumbnail: await fileBytes(form, 'thumbnail') }
    : NO_UPLOAD;
}

function reportField(errors: FieldErrors, field: DeckEntryField, message: string | undefined) {
  if (message !== undefined) {
    errors[field] = message;
  }
}

function reportMissingPdf(problems: string[], pdf: Bytes | null): void {
  if (pdf === null) {
    problems.push('Choose a PDF file.');
  }
}

function reportPdfSize(problems: string[], pdf: Bytes | null): void {
  if (pdf !== null) {
    reportProblem(problems, pdfSizeError(pdf.byteLength));
  }
}

function reportProblem(problems: string[], message: string | undefined): void {
  if (message !== undefined) {
    problems.push(message);
  }
}

function reportNotPdf(problems: string[], pdf: Bytes | null): void {
  if (pdf !== null && !isPdf(pdf)) {
    problems.push('The file is not a PDF.');
  }
}

function fitsThumbnail({ byteLength }: Bytes): boolean {
  return byteLength <= MAX_THUMBNAIL_BYTES;
}

function isThumbnail(thumbnail: Bytes | null): boolean {
  return thumbnail !== null && isPng(thumbnail) && fitsThumbnail(thumbnail);
}

function reportThumbnail(problems: string[], pdf: Bytes | null, thumbnail: Bytes | null): void {
  if (pdf !== null && !isThumbnail(thumbnail)) {
    problems.push('The first page of the PDF could not be turned into a thumbnail.');
  }
}

function reportPdfFile(problems: string[], pdf: Bytes | null): void {
  reportPdfSize(problems, pdf);
  reportNotPdf(problems, pdf);
}

function pdfProblems({ pdf, thumbnail }: Upload): string[] {
  const problems: string[] = [];
  reportMissingPdf(problems, pdf);
  reportPdfFile(problems, pdf);
  reportThumbnail(problems, pdf, thumbnail);
  return problems;
}

function reportPdfUpload(errors: FieldErrors, kind: DeckSourceKind, upload: Upload): void {
  if (kind === 'pdf') {
    reportField(errors, 'pdf', pdfProblems(upload)[0]);
  }
}

function entryErrors(fields: DeckEntryFields, upload: Upload): FieldErrors {
  const { kind } = fields;
  const errors = validateEntryFields(fields);
  reportPdfUpload(errors, kind, upload);
  return errors;
}

function toFieldErrors(errors: FieldErrors): FieldError[] {
  return Object.entries(errors).map(([field, message]) => ({ field, message }));
}

function assertNoErrors(errors: FieldErrors): void {
  if (Object.keys(errors).length > 0) {
    throw listRejection(toFieldErrors(errors), 400);
  }
}

function assertPublishedAt(publishedAt: string | null): asserts publishedAt is string {
  if (publishedAt === null) {
    throw new Error('A validated date has a published time.');
  }
}

/** The instant a validated `publishedDate` stands for. */
export function publishedAtOf({ publishedDate }: Pick<DeckEntryFields, 'publishedDate'>): string {
  const publishedAt = publishedAtOfDate(publishedDate);
  assertPublishedAt(publishedAt);
  return publishedAt;
}

async function entryOf(form: FormData): Promise<Entry> {
  const kind = sourceKind(form);
  const fields = { ...textFields(form), kind };
  const upload = await readUpload(form, kind);
  assertNoErrors(entryErrors(fields, upload));
  return { fields, upload, publishedAt: publishedAtOf(fields) };
}

/** Reads the registration the multipart form of `request` carries, or rejects it with the errors the form shows. */
export async function readEntry(request: Request): Promise<Entry> {
  return entryOf(await readForm(request));
}
