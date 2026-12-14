import { applyEach, validate, type FieldTree, type SchemaPathTree } from '@angular/forms/signals';
import { formatDeckDate, type Deck, type DeckLink } from '../../../../data/deck/deck';
import {
  linkTitleError,
  linkUrlError,
  publishedDateError,
  recordingUrlError,
  slugError,
  titleError,
  type DeckEditField,
  type DeckEditFields,
} from '../../../../data/deck-entry/deck-entry';
import { namedFields, type NamedField } from './deck-form-submit';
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

/** Plain link objects: the form's link rows carry the keys Signal Forms tracks them by. The Worker trims the values. */
export function editFieldsOf({ links, ...rest }: EditFormModel): DeckEditFields {
  return { ...rest, links: links.map(({ title, url }) => ({ title, url })) };
}

function linkFields(
  { title, url }: FieldTree<DeckLink>,
  index: number,
): NamedField<DeckEditField>[] {
  return [
    { name: `links.${index}.title`, field: title },
    { name: `links.${index}.url`, field: url },
  ];
}

/** The fields under the names the update API reports errors with, in the order the screen shows them. */
export function editFormFields(form: FieldTree<EditFormModel>): NamedField<DeckEditField>[] {
  const { title, slug, publishedDate, description, recording, links } = form;
  const named = namedFields({ title, slug, publishedDate, description, recording });
  return [...named, ...[...links].flatMap(linkFields)];
}
