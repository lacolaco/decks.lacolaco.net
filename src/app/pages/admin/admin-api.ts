import { InjectionToken } from '@angular/core';
import {
  ADMIN_DECKS_API_PATH,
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

async function postDeck({ fields, pdf }: RegisterRequest): Promise<RegisterResult> {
  const form = new FormData();
  for (const name of ['title', 'slug', 'publishedDate', 'kind', 'slidesUrl'] as const) {
    form.set(name, fields[name]);
  }
  if (pdf) {
    form.set('pdf', pdf.file, 'deck.pdf');
    form.set('thumbnail', pdf.thumbnail, 'thumbnail.png');
  }
  const response = await fetch(ADMIN_DECKS_API_PATH, { method: 'POST', body: form });
  if (response.status === 403) {
    return {
      ok: false,
      errors: [{ field: 'form', message: 'Your session has ended. Reload the page and sign in.' }],
    };
  }
  const body = (await response.json().catch(() => null)) as {
    path?: string;
    cachePurged?: boolean;
    errors?: EntryFieldError[];
  } | null;
  if (response.ok && body?.path) {
    return { ok: true, path: body.path, cachePurged: body.cachePurged === true };
  }
  return {
    ok: false,
    errors: body?.errors ?? [
      { field: 'form', message: `The server answered HTTP ${response.status}.` },
    ],
  };
}

export const DECK_REGISTRAR = new InjectionToken<DeckRegistrar>('DECK_REGISTRAR', {
  providedIn: 'root',
  factory: () => postDeck,
});
