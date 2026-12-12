import type { Deck, DeckLink } from '../../../src/data/deck/deck';
import {
  validateEditFields,
  type DeckEditError,
  type DeckEditFields,
} from '../../../src/data/deck-entry/deck-entry';
import {
  assertContentType,
  contentTypeOf,
  fieldRejection,
  listRejection,
  readBody,
} from '../admin-http';
import { publishedAtOf } from './admin-entry';

type JsonObject = Record<string, unknown>;
type OptionalDeckFields = Pick<Deck, 'description' | 'links' | 'recording'>;

const MAX_EDIT_REQUEST_BYTES = 64 * 1024;

const isText = (value: unknown): value is string => typeof value === 'string';
const isList = (value: unknown): value is unknown[] => Array.isArray(value);
const isJsonObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const trimmedText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const plainText = (value: unknown): string => (typeof value === 'string' ? value : '');
const hasItems = ({ length }: readonly unknown[]): boolean => length > 0;

function parseJson(body: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    throw fieldRejection('form', 'The request body must be valid JSON.', 400);
  }
}

function assertJsonObject(value: unknown): asserts value is JsonObject {
  if (!isJsonObject(value)) {
    throw fieldRejection('form', 'Send a JSON object.', 400);
  }
}

/** Reads the JSON object a PUT request carries. */
export async function readEditBody(request: Request): Promise<JsonObject> {
  const contentType = contentTypeOf(request).toLowerCase();
  assertContentType(contentType, 'application/json', 'Send the update as JSON.');
  const parsed = parseJson(await readBody(request, MAX_EDIT_REQUEST_BYTES));
  assertJsonObject(parsed);
  return parsed;
}

function assertOptionalType(
  value: unknown,
  isExpected: (value: unknown) => boolean,
  field: string,
  message: string,
): void {
  if (value !== undefined && value !== null && !isExpected(value)) {
    throw fieldRejection(field, message, 400);
  }
}

function assertFieldTypes({ description, links, recording }: JsonObject): void {
  assertOptionalType(description, isText, 'description', 'Description must be text.');
  assertOptionalType(links, isList, 'links', 'Links must be a list.');
  assertOptionalType(recording, isText, 'recording', 'Recording must be a URL.');
}

function assertLinkObject(item: unknown, index: number): asserts item is JsonObject {
  if (!isJsonObject(item)) {
    throw fieldRejection(`links.${index}.title`, 'Each link must have a title and URL.', 400);
  }
}

function linkOf({ title, url }: JsonObject): DeckLink {
  return { title: trimmedText(title), url: trimmedText(url) };
}

function toLink(item: unknown, index: number): DeckLink {
  assertLinkObject(item, index);
  return linkOf(item);
}

function linksOf({ links }: JsonObject): DeckLink[] {
  const items: unknown[] = isList(links) ? links : [];
  return items.map(toLink);
}

function identityOf({ title, slug, publishedDate }: JsonObject) {
  return {
    title: trimmedText(title),
    slug: plainText(slug),
    publishedDate: plainText(publishedDate),
  };
}

function notesOf({ description, recording }: JsonObject) {
  return { description: trimmedText(description), recording: trimmedText(recording) };
}

function assertValidEdit(errors: readonly DeckEditError[]): void {
  if (hasItems(errors)) {
    throw listRejection(errors, 400);
  }
}

/** The edit form's fields of a request body, trimmed, or the errors the form shows. */
export function editFields(body: JsonObject): DeckEditFields {
  assertFieldTypes(body);
  const fields = { ...identityOf(body), ...notesOf(body), links: linksOf(body) };
  assertValidEdit(validateEditFields(fields));
  return fields;
}

function optionalFields({ description, links, recording }: DeckEditFields): OptionalDeckFields {
  return {
    ...(description.length > 0 ? { description } : {}),
    ...(links.length > 0 ? { links: [...links] } : {}),
    ...(recording.length > 0 ? { recording } : {}),
  };
}

/** `existing` with the validated `fields` applied; its id and source never change. */
export function editedDeck({ id, source }: Deck, fields: DeckEditFields): Deck {
  const { slug, title } = fields;
  const publishedAt = publishedAtOf(fields);
  return { id, slug, title, publishedAt, source, ...optionalFields(fields) };
}
