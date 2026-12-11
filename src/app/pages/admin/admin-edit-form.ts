import { applyEach, validate, type SchemaPathTree } from '@angular/forms/signals';
import { formatDeckDate, type Deck, type DeckLink } from '../../../data/deck';
import {
  linkTitleError,
  linkUrlError,
  publishedDateError,
  recordingUrlError,
  slugError,
  titleError,
} from '../../../data/deck-entry';
import { invalid } from './form-helpers';

export interface EditFormModel {
  title: string;
  slug: string;
  publishedDate: string;
  description: string;
  links: DeckLink[];
  recording: string;
}

function emptyEditModel(): EditFormModel {
  return { title: '', slug: '', publishedDate: '', description: '', links: [], recording: '' };
}

function optionalFieldsOf({ description, links, recording }: Deck) {
  return {
    description: description ?? '',
    links: (links ?? []).map((link) => ({ ...link })),
    recording: recording ?? '',
  };
}

function filledEditModel(deck: Deck): EditFormModel {
  const { title, slug, publishedAt } = deck;
  return { title, slug, publishedDate: formatDeckDate(publishedAt), ...optionalFieldsOf(deck) };
}

/** The form's values for a deck, or empty values while the deck is not known. */
export function editModelOf(deck: Deck | undefined): EditFormModel {
  return deck ? filledEditModel(deck) : emptyEditModel();
}

function validateLink(link: SchemaPathTree<DeckLink>): void {
  validate(link.title, ({ value }) => invalid(linkTitleError(value())));
  validate(link.url, ({ value }) => invalid(linkUrlError(value())));
}

export function validateEditForm(path: SchemaPathTree<EditFormModel>): void {
  validate(path.title, ({ value }) => invalid(titleError(value())));
  validate(path.slug, ({ value }) => invalid(slugError(value())));
  validate(path.publishedDate, ({ value }) => invalid(publishedDateError(value())));
  validate(path.recording, ({ value }) => invalid(recordingUrlError(value())));
  applyEach(path.links, validateLink);
}
