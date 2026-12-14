import { DOCUMENT } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type Deck } from '../../../data/deck/deck';
import { FIXTURE_DECKS } from '../../../data/deck/deck.fixture';
import type { DeckEntryField } from '../../../data/deck-entry/deck-entry';
import { DECKS } from '../../core/decks/decks';
import { Admin } from './admin';
import {
  DECK_REGISTRAR,
  type DeckRegistrar,
  type RegisterRequest,
  type RegisterResult,
} from './api/admin-api';
import { PDF_THUMBNAILER, type PdfThumbnailer } from './form/pdf-thumbnail';

const THUMBNAIL = new Blob(['png'], { type: 'image/png' });

function setup(
  result: RegisterResult = { ok: true, path: '/new-deck-abcd1234', cachePurged: true },
  decks: readonly Deck[] = FIXTURE_DECKS,
  thumbnailer: PdfThumbnailer = () => Promise.resolve(THUMBNAIL),
) {
  const requests: RegisterRequest[] = [];
  const registrar: DeckRegistrar = (request) => {
    requests.push(request);
    return Promise.resolve(result);
  };
  TestBed.configureTestingModule({
    imports: [Admin],
    providers: [
      provideRouter([]),
      { provide: DECKS, useValue: decks },
      { provide: DECK_REGISTRAR, useValue: registrar },
      { provide: PDF_THUMBNAILER, useValue: thumbnailer },
    ],
  });
  const fixture = TestBed.createComponent(Admin);
  return { fixture, requests, element: fixture.nativeElement as HTMLElement };
}

function field(element: HTMLElement, id: string): HTMLInputElement {
  const input = element.querySelector<HTMLInputElement>(`#${id}`);
  if (!input) {
    throw new Error(`No field #${id}`);
  }
  return input;
}

function type(element: HTMLElement, id: string, value: string): void {
  const input = field(element, id);
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

async function choose(fixture: ComponentFixture<Admin>, kind: 'pdf' | 'google-slides') {
  const element = fixture.nativeElement as HTMLElement;
  const radio = [...element.querySelectorAll<HTMLInputElement>('input[type=radio]')].find(
    (input) => input.value === kind,
  );
  radio?.click();
  await fixture.whenStable();
}

async function submit(fixture: ComponentFixture<Admin>): Promise<void> {
  const form = (fixture.nativeElement as HTMLElement).querySelector('form');
  form?.dispatchEvent(new Event('submit', { cancelable: true }));
  await fixture.whenStable();
}

/** Chooses a file the way a browser does: jsdom cannot set the files of a file input, nor clear them through `value`. */
function selectPdf(element: HTMLElement, file: File): void {
  const input = field(element, 'pdf');
  let files: File[] = [file];
  Object.defineProperty(input, 'files', { get: () => files, configurable: true });
  Object.defineProperty(input, 'value', {
    get: () => (files.length > 0 ? `C:\\fakepath\\${files[0].name}` : ''),
    set: (value: string) => {
      if (value === '') {
        files = [];
      }
    },
    configurable: true,
  });
  input.dispatchEvent(new Event('change'));
}

function focusedId(): string | undefined {
  return TestBed.inject(DOCUMENT).activeElement?.id;
}

/** Each field of a Google Slides deck under the name the registration API reports errors with, in screen order. */
const SLIDES_FIELDS: readonly (readonly [DeckEntryField, string])[] = [
  ['title', 'title'],
  ['slug', 'slug'],
  ['publishedDate', 'published-date'],
  ['slidesUrl', 'slides-url'],
];

const PDF_FILE = new File(['%PDF-1.7'], 'talk.pdf', { type: 'application/pdf' });

describe('Admin', () => {
  it('starts with a PDF source, today as the date and no errors', async () => {
    const { fixture, element } = setup();
    await fixture.whenStable();
    expect(field(element, 'published-date').value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(element.querySelector('#pdf')).toBeTruthy();
    expect(element.querySelector('#slides-url')).toBeNull();
    expect(element.querySelectorAll('.error')).toHaveLength(0);
  });

  it('shows each error next to its field, associated with it, and sends nothing', async () => {
    const { fixture, element, requests } = setup();
    await fixture.whenStable();
    type(element, 'slug', 'Bad Slug');
    type(element, 'published-date', '');
    await fixture.whenStable();
    await submit(fixture);

    for (const [id, error] of [
      ['title', 'title-error'],
      ['slug', 'slug-error'],
      ['published-date', 'published-date-error'],
      ['pdf', 'pdf-error'],
    ] as const) {
      const message = element.querySelector(`#${error}`);
      expect(message?.textContent.trim().length).toBeGreaterThan(0);
      expect(field(element, id).getAttribute('aria-describedby')).toContain(error);
      expect(field(element, id).getAttribute('aria-invalid')).toBe('true');
    }
    expect(requests).toEqual([]);
  });

  it('labels every field', async () => {
    const { fixture, element } = setup();
    await fixture.whenStable();
    await choose(fixture, 'google-slides');
    for (const id of ['title', 'slug', 'published-date', 'slides-url']) {
      expect(element.querySelector(`label[for=${id}]`)).toBeTruthy();
    }
    expect(element.querySelector('fieldset legend')?.textContent.trim()).toBe('Source');
  });

  it('sends a PDF with the thumbnail of its first page, links the new deck and starts over', async () => {
    const { fixture, element, requests } = setup();
    await fixture.whenStable();
    type(element, 'title', ' New deck ');
    type(element, 'slug', 'new-deck');
    type(element, 'published-date', '2026-12-01');
    selectPdf(element, PDF_FILE);
    await fixture.whenStable();
    await submit(fixture);

    expect(requests).toHaveLength(1);
    expect(requests[0].fields).toEqual({
      title: ' New deck ',
      slug: 'new-deck',
      publishedDate: '2026-12-01',
      kind: 'pdf',
      slidesUrl: '',
    });
    expect(requests[0].pdf).toEqual({ file: PDF_FILE, thumbnail: THUMBNAIL });
    const link = element.querySelector<HTMLAnchorElement>('[role=status] a');
    expect(link?.getAttribute('href')).toMatch(/\/new-deck-abcd1234$/);
    expect(field(element, 'title').value).toBe('');
    expect(field(element, 'pdf').value).toBe('');
    expect(element.querySelectorAll('.error')).toHaveLength(0);
  });

  it('says when the public pages may still show the old list', async () => {
    const { fixture, element } = setup({
      ok: true,
      path: '/new-deck-abcd1234',
      cachePurged: false,
    });
    await fixture.whenStable();
    type(element, 'title', 'New deck');
    type(element, 'slug', 'new-deck');
    selectPdf(element, PDF_FILE);
    await fixture.whenStable();
    await submit(fixture);
    const status = element.querySelector('[role=status]');
    expect(status?.querySelector('a')?.getAttribute('href')).toMatch(/\/new-deck-abcd1234$/);
    expect(status?.textContent).toContain('public pages may show the old list');
  });

  it('says nothing about the cache when the purge succeeded', async () => {
    const { fixture, element } = setup();
    await fixture.whenStable();
    type(element, 'title', 'New deck');
    type(element, 'slug', 'new-deck');
    selectPdf(element, PDF_FILE);
    await fixture.whenStable();
    await submit(fixture);
    expect(element.querySelector('[role=status]')?.textContent).not.toContain('cache');
  });

  it('keeps the browser from submitting the form and disables the button while the deck is sent', async () => {
    const { fixture, element } = setup(
      undefined,
      undefined,
      () => new Promise<Blob>(() => undefined),
    );
    await fixture.whenStable();
    type(element, 'title', 'New deck');
    type(element, 'slug', 'new-deck');
    selectPdf(element, PDF_FILE);
    await fixture.whenStable();
    const event = new Event('submit', { cancelable: true });
    element.querySelector('form')?.dispatchEvent(event);
    await fixture.whenStable();

    expect(event.defaultPrevented).toBe(true);
    const button = element.querySelector<HTMLButtonElement>('button[type=submit]');
    expect(button?.disabled).toBe(true);
    expect(button?.textContent.trim()).toBe('Adding…');
  });

  it('sends a Google Slides URL and no file', async () => {
    const { fixture, element, requests } = setup();
    await fixture.whenStable();
    await choose(fixture, 'google-slides');
    type(element, 'title', 'Slides deck');
    type(element, 'slug', 'slides-deck');
    type(element, 'slides-url', 'https://example.com/x');
    await fixture.whenStable();
    await submit(fixture);
    expect(element.querySelector('#slides-url-error')).toBeTruthy();
    expect(requests).toEqual([]);

    type(element, 'slides-url', 'https://docs.google.com/presentation/d/abc/edit');
    await fixture.whenStable();
    await submit(fixture);
    expect(requests).toHaveLength(1);
    expect(requests[0].pdf).toBeUndefined();
    expect(requests[0].fields.kind).toBe('google-slides');
  });

  it('shows an error of the API next to its field and keeps what was typed', async () => {
    const { fixture, element } = setup({
      ok: false,
      errors: [{ field: 'slug', message: 'This slug is taken.' }],
    });
    await fixture.whenStable();
    type(element, 'title', 'New deck');
    type(element, 'slug', 'new-deck');
    selectPdf(element, PDF_FILE);
    await fixture.whenStable();
    await submit(fixture);
    expect(element.querySelector('#slug-error')?.textContent.trim()).toBe('This slug is taken.');
    expect(field(element, 'slug').value).toBe('new-deck');
    expect(element.querySelector('[role=status] a')).toBeNull();
  });

  it('shows an error that belongs to no field above the button', async () => {
    const { fixture, element } = setup({
      ok: false,
      errors: [{ field: 'form', message: 'The deck could not be saved. Try again.' }],
    });
    await fixture.whenStable();
    type(element, 'title', 'New deck');
    type(element, 'slug', 'new-deck');
    selectPdf(element, PDF_FILE);
    await fixture.whenStable();
    await submit(fixture);
    expect(element.querySelector('[role=alert]')?.textContent.trim()).toBe(
      'The deck could not be saved. Try again.',
    );
  });

  it.each(SLIDES_FIELDS.map(([, id], index) => ({ id, index })))(
    'shows each API error next to its field and focuses #$id, the first of them on the screen',
    async ({ id, index }) => {
      const named = SLIDES_FIELDS.slice(index);
      const { fixture, element } = setup({
        ok: false,
        errors: [
          { field: 'pdf', message: 'Fix pdf.' },
          ...named.map(([name]) => ({ field: name, message: `Fix ${name}.` })).reverse(),
        ],
      });
      await fixture.whenStable();
      await choose(fixture, 'google-slides');
      type(element, 'title', 'Slides deck');
      type(element, 'slug', 'slides-deck');
      type(element, 'slides-url', 'https://docs.google.com/presentation/d/abc/edit');
      await fixture.whenStable();
      await submit(fixture);

      for (const [name, fieldId] of named) {
        expect(element.querySelector(`#${fieldId}-error`)?.textContent.trim()).toBe(`Fix ${name}.`);
      }
      expect(focusedId()).toBe(id);
    },
  );

  it('focuses the file input when the API rejects the PDF', async () => {
    const { fixture, element } = setup({
      ok: false,
      errors: [{ field: 'pdf', message: 'This file is not a PDF.' }],
    });
    await fixture.whenStable();
    type(element, 'title', 'New deck');
    type(element, 'slug', 'new-deck');
    selectPdf(element, PDF_FILE);
    await fixture.whenStable();
    await submit(fixture);

    expect(element.querySelector('#pdf-error')?.textContent.trim()).toBe('This file is not a PDF.');
    expect(focusedId()).toBe('pdf');
  });

  it('sends nothing when the first page of the PDF cannot be read and says so at the file', async () => {
    const { fixture, element, requests } = setup(undefined, undefined, () =>
      Promise.reject(new Error('Invalid PDF structure')),
    );
    await fixture.whenStable();
    type(element, 'title', 'New deck');
    type(element, 'slug', 'new-deck');
    selectPdf(element, PDF_FILE);
    await fixture.whenStable();
    await submit(fixture);

    expect(requests).toEqual([]);
    expect(element.querySelector('#pdf-error')?.textContent.trim()).toBe(
      'The first page of this PDF could not be read. Choose another file.',
    );
    expect(focusedId()).toBe('pdf');
  });
});
