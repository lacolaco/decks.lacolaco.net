import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { formatDeckDate, getDeckUrlId, sortDecksNewestFirst, type Deck } from '../../../data/deck';
import { FIXTURE_DECKS } from '../../../data/deck.fixture';
import { DECKS } from '../../decks';
import { Admin } from './admin';
import {
  DECK_REGISTRAR,
  type DeckRegistrar,
  type RegisterRequest,
  type RegisterResult,
} from './admin-api';
import { PDF_THUMBNAILER } from './pdf-thumbnail';

const THUMBNAIL = new Blob(['png'], { type: 'image/png' });

function setup(
  result: RegisterResult = { ok: true, path: '/new-deck-abcd1234', cachePurged: true },
  decks: readonly Deck[] = FIXTURE_DECKS,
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
      { provide: PDF_THUMBNAILER, useValue: () => Promise.resolve(THUMBNAIL) },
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

function selectPdf(element: HTMLElement, file: File): void {
  const input = field(element, 'pdf');
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.dispatchEvent(new Event('change'));
}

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
});

describe('Admin deck list', () => {
  it('lists every registered deck newest first, each linking to its edit page', async () => {
    const unsorted = [FIXTURE_DECKS[4], FIXTURE_DECKS[0], FIXTURE_DECKS[2]];
    const { fixture, element } = setup(undefined, unsorted);
    await fixture.whenStable();

    const items = Array.from(element.querySelectorAll('.deck-list .deck-link'));
    const expected = sortDecksNewestFirst(unsorted);
    expect(
      items.map((link) => ({
        href: link.getAttribute('href'),
        title: link.querySelector('.deck-item-title')?.textContent.trim(),
        date: link.querySelector('.deck-item-date')?.textContent.trim(),
      })),
    ).toEqual(
      expected.map((deck) => ({
        href: `/admin/decks/${getDeckUrlId(deck)}`,
        title: deck.title,
        date: formatDeckDate(deck.publishedAt),
      })),
    );
  });

  it('shows an empty message when no decks exist', async () => {
    const { fixture, element } = setup(undefined, []);
    await fixture.whenStable();
    expect(element.querySelector('.deck-list')).toBeNull();
    expect(element.querySelector('.empty')?.textContent.trim()).toBe('No decks yet.');
  });
});
