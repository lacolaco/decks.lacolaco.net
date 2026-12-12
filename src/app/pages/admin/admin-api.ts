import { InjectionToken } from '@angular/core';
import type { Deck } from '../../../data/deck';
import {
  ADMIN_DECKS_API_PATH,
  adminDeckApiPath,
  type DeckEditField,
  type DeckEditFields,
  type DeckEntryField,
  type DeckEntryFields,
} from '../../../data/deck-entry';

export interface EntryFieldError {
  field: DeckEntryField;
  message: string;
}

export type RegisterResult =
  | { ok: true; path: string; cachePurged: boolean }
  | { ok: false; errors: readonly EntryFieldError[] };

export interface RegisterRequest {
  fields: DeckEntryFields;
  /** Set for a PDF deck: the file and the PNG of its first page. */
  pdf?: { file: File; thumbnail: Blob };
}

/** Sends a deck to the registration API. It resolves with the API's field errors and rejects only when the API cannot be reached. */
export type DeckRegistrar = (request: RegisterRequest) => Promise<RegisterResult>;

export interface UpdateFieldError {
  field: DeckEditField;
  message: string;
}

/** On success, `deck` is the deck as the Worker stored it. */
export type UpdateResult =
  | { ok: true; deck: Deck; path: string; cachePurged: boolean }
  | { ok: false; errors: readonly UpdateFieldError[] };

export interface UpdateRequest {
  id: string;
  fields: DeckEditFields;
}

/** Sends updated metadata for an existing deck to the update API. */
export type DeckUpdater = (request: UpdateRequest) => Promise<UpdateResult>;

interface MutationError<F extends string> {
  field: F;
  message: string;
}

interface Saved {
  path: string;
  cachePurged: boolean;
}

interface Updated extends Saved {
  deck: Deck;
}

type MutationResult<F extends string, S> =
  ({ ok: true } & S) | { ok: false; errors: readonly MutationError<F>[] };

interface MutationBody<F extends string> {
  path?: string;
  cachePurged?: boolean;
  deck?: Deck;
  errors?: MutationError<F>[];
}

/** The success a 2xx body reports, or `undefined` when it lacks what the caller reads. */
type SavedOf<S> = (body: MutationBody<string>) => S | undefined;

const SESSION_ENDED = 'Your session has ended. Reload the page and sign in.';

const formErrors = <F extends string>(message: string): MutationError<F>[] => [
  { field: 'form' as F, message },
];

function failed<F extends string, S>(
  status: number,
  errors?: MutationError<F>[],
): MutationResult<F, S> {
  const unexpected = formErrors<F>(`The server answered HTTP ${status}.`);
  return { ok: false, errors: errors ?? unexpected };
}

function registered({ path, cachePurged }: MutationBody<string>): Saved | undefined {
  return path ? { path, cachePurged: cachePurged === true } : undefined;
}

function updated({ deck, ...rest }: MutationBody<string>): Updated | undefined {
  const saved = registered(rest);
  return saved && deck ? { ...saved, deck } : undefined;
}

function savedBody<S>(ok: boolean, body: MutationBody<string> | null, savedOf: SavedOf<S>) {
  return ok && body ? savedOf(body) : undefined;
}

function resultOf<F extends string, S>(
  status: number,
  body: MutationBody<F> | null,
  saved: S | undefined,
): MutationResult<F, S> {
  return saved ? { ok: true, ...saved } : failed(status, body?.errors);
}

async function readMutationBody<F extends string, S>(
  response: Response,
  savedOf: SavedOf<S>,
): Promise<MutationResult<F, S>> {
  const { ok, status } = response;
  const body = (await response.json().catch(() => null)) as MutationBody<F> | null;
  return resultOf(status, body, savedBody(ok, body, savedOf));
}

async function parseMutationResponse<F extends string, S>(
  response: Response,
  savedOf: SavedOf<S>,
): Promise<MutationResult<F, S>> {
  const { status } = response;
  return status === 403
    ? { ok: false, errors: formErrors<F>(SESSION_ENDED) }
    : readMutationBody<F, S>(response, savedOf);
}

const REGISTER_FIELDS = ['title', 'slug', 'publishedDate', 'kind', 'slidesUrl'] as const;

function entryForm(fields: DeckEntryFields): FormData {
  const form = new FormData();
  for (const name of REGISTER_FIELDS) {
    form.set(name, fields[name]);
  }
  return form;
}

function attachPdf(form: FormData, pdf: RegisterRequest['pdf']): void {
  if (pdf) {
    form.set('pdf', pdf.file, 'deck.pdf');
    form.set('thumbnail', pdf.thumbnail, 'thumbnail.png');
  }
}

function registrationForm({ fields, pdf }: RegisterRequest): FormData {
  const form = entryForm(fields);
  attachPdf(form, pdf);
  return form;
}

async function postDeck(request: RegisterRequest): Promise<RegisterResult> {
  const body = registrationForm(request);
  const response = await fetch(ADMIN_DECKS_API_PATH, { method: 'POST', body });
  return parseMutationResponse<DeckEntryField, Saved>(response, registered);
}

async function putDeck({ id, fields }: UpdateRequest): Promise<UpdateResult> {
  const response = await fetch(adminDeckApiPath(id), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  });
  return parseMutationResponse<DeckEditField, Updated>(response, updated);
}

export const DECK_REGISTRAR = new InjectionToken<DeckRegistrar>('DECK_REGISTRAR', {
  providedIn: 'root',
  factory: () => postDeck,
});

export const DECK_UPDATER = new InjectionToken<DeckUpdater>('DECK_UPDATER', {
  providedIn: 'root',
  factory: () => putDeck,
});
