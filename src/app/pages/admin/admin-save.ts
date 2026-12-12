import type { Signal, WritableSignal } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import type { Deck, DeckLink } from '../../../data/deck';
import type { DeckEditField, DeckEditFields } from '../../../data/deck-entry';
import type { DeckUpdater, UpdateFieldError, UpdateResult } from './admin-api';
import type { AdminDecks } from './admin-decks';
import { editModelOf, type EditFormModel } from './admin-edit-form';
import {
  formWideMessage,
  isTouchedInvalid,
  serverErrorsOf,
  unreachable,
  type Outcome,
  type SavedDeck,
  type ServerErrors,
} from './admin-form-flow';

/** What the Edit screen's submit works on: the form, the services that send it, and where the result shows. */
export interface EditFormContext {
  readonly model: Signal<EditFormModel>;
  readonly form: FieldTree<EditFormModel>;
  readonly deck: Signal<Deck | undefined>;
  readonly updater: DeckUpdater;
  readonly adminDecks: AdminDecks;
  readonly origin: string;
  readonly saved: WritableSignal<SavedDeck | null>;
  readonly formError: WritableSignal<string | null>;
}

type SaveOutcome = Outcome<EditFormContext>;

type LinkPart = 'title' | 'url';

const LINK_FIELD = /^links\.(\d+)\.(title|url)$/;

const deckNotFound: SaveOutcome = ({ formError }) => {
  formError.set('The deck could not be found.');
  return undefined;
};

type EditFieldTrees = Partial<Record<DeckEditField, FieldTree<unknown>>>;

function scalarTreesOf({
  title,
  slug,
  publishedDate,
  description,
  recording,
}: FieldTree<EditFormModel>): EditFieldTrees {
  return { title, slug, publishedDate, description, recording };
}

function scalarTreeOf(form: FieldTree<EditFormModel>, field: DeckEditField) {
  return scalarTreesOf(form)[field];
}

function linkRowTreeOf(
  form: FieldTree<EditFormModel>,
  index: number,
  part: LinkPart,
): FieldTree<unknown> | undefined {
  return index < form.links.length ? form.links[index][part] : undefined;
}

function linkTreeOf(
  form: FieldTree<EditFormModel>,
  field: DeckEditField,
): FieldTree<unknown> | undefined {
  const match = LINK_FIELD.exec(field);
  return match ? linkRowTreeOf(form, Number(match[1]), match[2] as LinkPart) : undefined;
}

function editFieldTreeOf(form: FieldTree<EditFormModel>, field: DeckEditField) {
  return scalarTreeOf(form, field) ?? linkTreeOf(form, field);
}

function savedOutcome(stored: Deck, path: string, cachePurged: boolean): SaveOutcome {
  return ({ adminDecks, form, origin, saved }) => {
    adminDecks.replace(stored);
    form().reset(editModelOf(stored));
    saved.set({ url: `${origin}${path}`, cachePurged });
    return undefined;
  };
}

function rejected(errors: readonly UpdateFieldError[]): SaveOutcome {
  return ({ form, formError }) => {
    const treeOf = (field: DeckEditField) => editFieldTreeOf(form, field);
    formError.set(formWideMessage(errors, treeOf));
    return serverErrorsOf(errors, treeOf);
  };
}

function outcomeOf(result: UpdateResult): SaveOutcome {
  return result.ok
    ? savedOutcome(result.deck, result.path, result.cachePurged)
    : rejected(result.errors);
}

/** Plain link objects: the form's link rows carry the keys Signal Forms tracks them by. The Worker trims the values. */
function editFieldsOf({ links, ...rest }: EditFormModel): DeckEditFields {
  return { ...rest, links: links.map(({ title, url }) => ({ title, url })) };
}

async function putUpdate(
  { id }: Deck,
  fields: DeckEditFields,
  updater: DeckUpdater,
): Promise<SaveOutcome> {
  try {
    return outcomeOf(await updater({ id, fields }));
  } catch {
    return unreachable;
  }
}

/** What saving the form does: update the deck the page edits, or report that there is none. */
interface SaveTarget {
  save: (raw: EditFormModel, updater: DeckUpdater) => Promise<SaveOutcome>;
}

const MISSING_DECK: SaveTarget = { save: () => Promise.resolve(deckNotFound) };

function existingDeck(current: Deck): SaveTarget {
  return { save: (raw, updater) => putUpdate(current, editFieldsOf(raw), updater) };
}

function saveTargetOf(current: Deck | undefined): SaveTarget {
  return current ? existingDeck(current) : MISSING_DECK;
}

export async function saveDeck(context: EditFormContext): Promise<ServerErrors | undefined> {
  const { deck, model, updater } = context;
  const outcome = await saveTargetOf(deck()).save(model(), updater);
  return outcome(context);
}

function linkFieldsOf(links: FieldTree<DeckLink[]>): FieldTree<unknown>[] {
  return [...links].flatMap(({ title, url }) => [title, url]);
}

function fieldsInOrder(form: FieldTree<EditFormModel>): FieldTree<unknown>[] {
  const { title, slug, publishedDate, description, recording, links } = form;
  return [title, slug, publishedDate, description, recording, ...linkFieldsOf(links)];
}

function focusFirstInvalid(form: FieldTree<EditFormModel>): void {
  const first = fieldsInOrder(form).find((field) => isTouchedInvalid(field));
  first?.().focusBoundControl();
}

export function focusFirstInvalidUnlessSubmitted(
  submitted: boolean,
  form: FieldTree<EditFormModel>,
): void {
  if (!submitted) {
    focusFirstInvalid(form);
  }
}
