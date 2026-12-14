import { DOCUMENT, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form, submit, validate, type FieldTree } from '@angular/forms/signals';
import type { SaveResult } from '../api/admin-api';
import { DeckFormSubmit, namedFields, type NamedField } from './deck-form-submit';

interface Model {
  title: string;
  slug: string;
  links: { url: string }[];
}

type Field = 'title' | 'slug' | `links.${number}.url` | 'links' | 'form';

const MODEL: Model = { title: 'Deck', slug: 'deck', links: [{ url: 'https://example.com' }] };

function setup(answer: () => Promise<SaveResult<Field>>, model: Model = MODEL) {
  const sent: Model[] = [];
  const saved: unknown[] = [];
  const focused: string[] = [];
  const focusing = (named: NamedField<Field>[]) =>
    named.map((entry) => ({ ...entry, focus: () => focused.push(entry.name) }));
  const fields = ({ title, slug, links }: FieldTree<Model>) =>
    focusing([
      ...namedFields({ title, slug }),
      ...[...links].map(({ url }, i) => ({ name: `links.${i}.url` as const, field: url })),
    ]);
  const submission = TestBed.runInInjectionContext(
    () =>
      new DeckFormSubmit<Model, Field, { path: string; cachePurged: boolean }>({
        fields,
        send: (value) => {
          sent.push(value);
          return answer();
        },
        onSaved: (result) => saved.push(result),
      }),
  );
  const deckForm = TestBed.runInInjectionContext(() =>
    form(
      signal(model),
      (path) => {
        validate(path.title, ({ value }) =>
          value() ? undefined : { kind: 'invalid', message: 'Enter a title.' },
        );
      },
      { submission: submission.submission },
    ),
  );
  /** Submits the way `[formRoot]` does, then renders, as the browser would after the submit. */
  const submitForm = async () => {
    await submit(deckForm);
    TestBed.tick();
  };
  return { deckForm, submission, submit: submitForm, sent, saved, focused };
}

const rejected = (errors: { field: Field; message: string }[]) => () =>
  Promise.resolve<SaveResult<Field>>({ ok: false, errors });

describe('DeckFormSubmit', () => {
  it('puts an error under a field name on that field and focuses the first such field', async () => {
    const { deckForm, submission, submit, focused } = setup(
      rejected([
        { field: 'links.0.url', message: 'Use an https:// URL.' },
        { field: 'slug', message: 'This slug is taken.' },
      ]),
    );
    await submit();

    expect(deckForm.slug().errors()).toEqual([
      expect.objectContaining({ kind: 'server', message: 'This slug is taken.' }),
    ]);
    expect(deckForm.links[0].url().errors()).toEqual([
      expect.objectContaining({ kind: 'server', message: 'Use an https:// URL.' }),
    ]);
    expect(deckForm.title().errors()).toEqual([]);
    expect(submission.formError()).toBeNull();
    expect(focused).toEqual(['slug']);
  });

  it('joins the errors under no named field, out-of-range rows included, under the fields', async () => {
    const { deckForm, submission, submit, focused } = setup(
      rejected([
        { field: 'form', message: 'The deck could not be saved.' },
        { field: 'links', message: 'Use at most 10 links.' },
        { field: 'links.3.url', message: 'Use an https:// URL.' },
      ]),
    );
    await submit();

    expect(submission.formError()).toBe(
      'The deck could not be saved. Use at most 10 links. Use an https:// URL.',
    );
    expect(deckForm().errorSummary()).toEqual([]);
    expect(focused).toEqual([]);
  });

  it('sends nothing while a field is invalid and focuses that field', async () => {
    const { submit, sent, focused } = setup(rejected([]), { ...MODEL, title: '' });
    await submit();

    expect(sent).toEqual([]);
    expect(focused).toEqual(['title']);
  });

  it('says so when the server cannot be reached', async () => {
    const { deckForm, submission, submit, focused } = setup(() =>
      Promise.reject(new TypeError('Failed to fetch')),
    );
    await submit();

    expect(submission.formError()).toBe('The server could not be reached. Try again.');
    expect(deckForm().errorSummary()).toEqual([]);
    expect(focused).toEqual([]);
  });

  it('hands the saved deck over and links it, until the next submit', async () => {
    const answers = [
      Promise.resolve<SaveResult<Field>>({ ok: true, path: '/deck-abcd1234', cachePurged: false }),
      new Promise<SaveResult<Field>>(() => undefined),
    ];
    const { submission, submit, sent, saved } = setup(() => answers[sent.length - 1]);
    await submit();

    const origin = TestBed.inject(DOCUMENT).location.origin;
    expect(saved).toEqual([{ ok: true, path: '/deck-abcd1234', cachePurged: false }]);
    expect(submission.saved()).toEqual({ url: `${origin}/deck-abcd1234`, cachePurged: false });

    void submit();
    expect(submission.saved()).toBeNull();
  });

  it('clears the saved deck and the error under the fields when the next submit is invalid', async () => {
    const answers = [
      () =>
        Promise.resolve<SaveResult<Field>>({
          ok: true,
          path: '/deck-abcd1234',
          cachePurged: false,
        }),
      () => Promise.reject<SaveResult<Field>>(new TypeError('Failed to fetch')),
    ];
    const { deckForm, submission, submit, sent } = setup(() => answers[sent.length - 1]());
    await submit();
    deckForm.title().value.set('');
    await submit();
    expect(submission.saved()).toBeNull();

    deckForm.title().value.set('Deck');
    await submit();
    expect(submission.formError()).not.toBeNull();
    deckForm.title().value.set('');
    await submit();
    expect(submission.formError()).toBeNull();
  });

  it('focuses nothing after a save, even when a field turned invalid while it was sent', async () => {
    let answer: (result: SaveResult<Field>) => void = () => undefined;
    const { deckForm, submit, focused } = setup(
      () => new Promise<SaveResult<Field>>((resolve) => (answer = resolve)),
    );
    const submitted = submit();
    deckForm.title().value.set('');
    answer({ ok: true, path: '/deck-abcd1234', cachePurged: true });
    await submitted;

    expect(deckForm.title().invalid()).toBe(true);
    expect(focused).toEqual([]);
  });
});
