import { DOCUMENT } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  formatDeckDate,
  getDeckPath,
  getDeckThumbnailPath,
  getDeckUrlId,
  type Deck,
} from '../../../data/deck/deck';
import { FIXTURE_DECKS } from '../../../data/deck/deck.fixture';
import { DECKS } from '../../core/decks/decks';
import type { DeckEditField } from '../../../data/deck-entry/deck-entry';
import {
  DECK_UPDATER,
  type DeckUpdater,
  type UpdateRequest,
  type UpdateResult,
} from './api/admin-api';
import { AdminDecks } from './api/admin-decks';
import { AdminEdit } from './admin-edit';

const DECK_WITH_METADATA: Deck = {
  ...FIXTURE_DECKS[0],
  description: 'Line one\nLine two',
  links: [
    { title: 'Repository', url: 'https://github.com/lacolaco/example' },
    { title: 'Notes', url: 'https://lacolaco.net/notes' },
  ],
};

/** The updater answers each request with the next result, and the last one from then on. */
function setup(deck: Deck = DECK_WITH_METADATA, ...results: UpdateResult[]) {
  const answers: UpdateResult[] =
    results.length > 0 ? results : [{ ok: true, deck, path: getDeckPath(deck), cachePurged: true }];
  const requests: UpdateRequest[] = [];
  const updater: DeckUpdater = (request) => {
    requests.push(request);
    return Promise.resolve(answers[Math.min(requests.length, answers.length) - 1]);
  };
  TestBed.configureTestingModule({
    imports: [AdminEdit],
    providers: [
      provideRouter([]),
      { provide: DECKS, useValue: [deck, ...FIXTURE_DECKS.slice(1)] },
      { provide: DECK_UPDATER, useValue: updater },
    ],
  });
  const fixture = TestBed.createComponent(AdminEdit);
  fixture.componentRef.setInput('urlId', getDeckUrlId(deck));
  return { fixture, requests, element: fixture.nativeElement as HTMLElement };
}

function inputOf(element: HTMLElement, id: string): HTMLInputElement | HTMLTextAreaElement {
  const field = element.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`);
  if (!field) {
    throw new Error(`No field #${id}`);
  }
  return field;
}

function type(element: HTMLElement, id: string, value: string): void {
  const field = inputOf(element, id);
  field.value = value;
  field.dispatchEvent(new Event('input'));
}

async function submit(fixture: ComponentFixture<AdminEdit>): Promise<void> {
  const form = (fixture.nativeElement as HTMLElement).querySelector('form');
  form?.dispatchEvent(new Event('submit', { cancelable: true }));
  await fixture.whenStable();
}

function focusedId(): string | undefined {
  return TestBed.inject(DOCUMENT).activeElement?.id;
}

/** Each field under the name the update API reports errors with, in the order the screen shows them. */
const EDIT_FIELDS: readonly (readonly [DeckEditField, string])[] = [
  ['title', 'title'],
  ['slug', 'slug'],
  ['publishedDate', 'published-date'],
  ['description', 'description'],
  ['recording', 'recording'],
  ['links.0.title', 'link-title-0'],
  ['links.0.url', 'link-url-0'],
  ['links.1.title', 'link-title-1'],
  ['links.1.url', 'link-url-1'],
];

describe('AdminEdit', () => {
  it('loads the deck metadata, slug included, and renders no source inputs', async () => {
    const { fixture, element } = setup();
    await fixture.whenStable();

    expect(inputOf(element, 'title').value).toBe(DECK_WITH_METADATA.title);
    expect(inputOf(element, 'published-date').value).toBe(
      formatDeckDate(DECK_WITH_METADATA.publishedAt),
    );
    expect(inputOf(element, 'description').value).toBe('Line one\nLine two');
    expect(inputOf(element, 'link-title-0').value).toBe('Repository');
    expect(inputOf(element, 'link-url-0').value).toBe('https://github.com/lacolaco/example');
    expect(inputOf(element, 'link-title-1').value).toBe('Notes');
    expect(inputOf(element, 'link-url-1').value).toBe('https://lacolaco.net/notes');
    expect(inputOf(element, 'slug').value).toBe(DECK_WITH_METADATA.slug);
    expect(element.querySelector('.deck-thumbnail')?.getAttribute('src')).toBe(
      getDeckThumbnailPath(DECK_WITH_METADATA),
    );
    expect(element.querySelector('#slides-url')).toBeNull();
    expect(element.querySelector('#pdf')).toBeNull();
    expect(element.querySelector('input[type="radio"]')).toBeNull();
  });

  it('sends the typed metadata, then shows the deck the server stored in AdminDecks, the form and the link', async () => {
    const stored: Deck = {
      ...DECK_WITH_METADATA,
      title: 'Updated title',
      slug: 'renamed-deck',
      publishedAt: '2026-10-01T00:00:00+09:00',
      description: 'Updated description',
      links: [
        { title: 'Repo', url: 'https://example.com/repo' },
        { title: 'Notes', url: 'https://lacolaco.net/notes' },
      ],
      recording: 'https://youtu.be/abc?t=20',
    };
    const { fixture, element, requests } = setup(DECK_WITH_METADATA, {
      ok: true,
      deck: stored,
      path: getDeckPath(stored),
      cachePurged: true,
    });
    await fixture.whenStable();

    type(element, 'title', ' Updated title ');
    type(element, 'slug', 'renamed-deck');
    type(element, 'published-date', '2026-10-01');
    type(element, 'description', ' Updated description ');
    type(element, 'link-title-0', ' Repo ');
    type(element, 'link-url-0', 'https://example.com/repo');
    type(element, 'recording', 'https://youtu.be/abc?t=20');
    await fixture.whenStable();
    await submit(fixture);

    expect(requests).toEqual([
      {
        id: DECK_WITH_METADATA.id,
        fields: {
          title: ' Updated title ',
          slug: 'renamed-deck',
          publishedDate: '2026-10-01',
          description: ' Updated description ',
          links: [
            { title: ' Repo ', url: 'https://example.com/repo' },
            { title: 'Notes', url: 'https://lacolaco.net/notes' },
          ],
          recording: 'https://youtu.be/abc?t=20',
        },
      },
    ]);
    const status = element.querySelector('[role=status]');
    expect(status?.querySelector('a')?.getAttribute('href')).toMatch(
      new RegExp(`${getDeckPath(stored)}$`),
    );
    expect(status?.textContent).not.toContain('cache');
    expect(TestBed.inject(AdminDecks).byUrlId(getDeckUrlId(stored))).toEqual(stored);
    expect(inputOf(element, 'title').value).toBe('Updated title');
    expect(inputOf(element, 'description').value).toBe('Updated description');
  });

  it('shows the cache-not-purged note when purge fails', async () => {
    const { fixture, element } = setup(DECK_WITH_METADATA, {
      ok: true,
      deck: DECK_WITH_METADATA,
      path: getDeckPath(DECK_WITH_METADATA),
      cachePurged: false,
    });
    await fixture.whenStable();
    await submit(fixture);

    const status = element.querySelector('[role=status]');
    expect(status?.querySelector('a')?.getAttribute('href')).toMatch(
      new RegExp(`${getDeckPath(DECK_WITH_METADATA)}$`),
    );
    expect(status?.textContent).toContain('public pages may show the old list');
  });

  it('adds and removes link rows', async () => {
    const plainDeck: Deck = { ...FIXTURE_DECKS[0] };
    const { fixture, element, requests } = setup(plainDeck);
    await fixture.whenStable();

    expect(element.querySelectorAll('.link-row')).toHaveLength(0);

    const addButton = Array.from(element.querySelectorAll('button')).find(
      (button) => button.textContent.trim() === 'Add link',
    );
    addButton?.click();
    addButton?.click();
    await fixture.whenStable();
    expect(element.querySelectorAll('.link-row')).toHaveLength(2);

    type(element, 'link-title-0', 'First');
    type(element, 'link-url-0', 'https://example.com/1');
    type(element, 'link-title-1', 'Second');
    type(element, 'link-url-1', 'https://example.com/2');
    await fixture.whenStable();

    element.querySelector<HTMLButtonElement>('button[aria-label="Remove link 1"]')?.click();
    await fixture.whenStable();
    expect(element.querySelectorAll('.link-row')).toHaveLength(1);
    expect(inputOf(element, 'link-title-0').value).toBe('Second');

    await submit(fixture);
    expect(requests).toEqual([
      {
        id: plainDeck.id,
        fields: {
          title: plainDeck.title,
          slug: plainDeck.slug,
          publishedDate: formatDeckDate(plainDeck.publishedAt),
          description: '',
          links: [{ title: 'Second', url: 'https://example.com/2' }],
          recording: '',
        },
      },
    ]);
  });

  it('shows client validation errors next to fields and sends nothing', async () => {
    const { fixture, element, requests } = setup();
    await fixture.whenStable();

    type(element, 'title', ' ');
    type(element, 'published-date', '');
    type(element, 'link-title-0', ' ');
    type(element, 'link-url-0', 'http://example.com/');
    await fixture.whenStable();
    await submit(fixture);

    for (const [id, errorId] of [
      ['title', 'title-error'],
      ['published-date', 'published-date-error'],
      ['link-title-0', 'link-title-0-error'],
      ['link-url-0', 'link-url-0-error'],
    ] as const) {
      const error = element.querySelector(`#${errorId}`);
      expect(error?.textContent.trim().length).toBeGreaterThan(0);
      expect(inputOf(element, id).getAttribute('aria-invalid')).toBe('true');
      expect(inputOf(element, id).getAttribute('aria-describedby')).toContain(errorId);
    }
    expect(requests).toEqual([]);
  });

  it('shows API field and form errors and keeps typed input', async () => {
    const { fixture, element } = setup(DECK_WITH_METADATA, {
      ok: false,
      errors: [
        { field: 'links.0.url', message: 'Use an https:// URL.' },
        { field: 'form', message: 'The deck could not be saved. Try again.' },
      ],
    });
    await fixture.whenStable();

    type(element, 'title', 'Kept title');
    await fixture.whenStable();
    await submit(fixture);

    expect(element.querySelector('#link-url-0-error')?.textContent.trim()).toBe(
      'Use an https:// URL.',
    );
    expect(element.querySelector('[role=alert]')?.textContent.trim()).toBe(
      'The deck could not be saved. Try again.',
    );
    expect(inputOf(element, 'title').value).toBe('Kept title');
  });

  it.each(EDIT_FIELDS.map(([, id], index) => ({ id, index })))(
    'shows each API error next to its field and focuses #$id, the first of them on the screen',
    async ({ id, index }) => {
      const named = EDIT_FIELDS.slice(index);
      const { fixture, element } = setup(DECK_WITH_METADATA, {
        ok: false,
        errors: named.map(([field]) => ({ field, message: `Fix ${field}.` })).reverse(),
      });
      await fixture.whenStable();
      await submit(fixture);

      for (const [field, fieldId] of named) {
        expect(element.querySelector(`#${fieldId}-error`)?.textContent.trim()).toBe(
          `Fix ${field}.`,
        );
      }
      expect(focusedId()).toBe(id);
    },
  );

  it('clears the error under the fields when the next submit starts', async () => {
    const { fixture, element } = setup(
      DECK_WITH_METADATA,
      {
        ok: false,
        errors: [{ field: 'form', message: 'The deck could not be saved. Try again.' }],
      },
      {
        ok: true,
        deck: DECK_WITH_METADATA,
        path: getDeckPath(DECK_WITH_METADATA),
        cachePurged: true,
      },
    );
    await fixture.whenStable();
    await submit(fixture);
    expect(element.querySelector('[role=alert]')).toBeTruthy();

    await submit(fixture);
    expect(element.querySelector('[role=alert]')).toBeNull();
    expect(element.querySelector('[role=status] a')).toBeTruthy();
  });

  it('starts the saved form untouched, so a field emptied afterwards shows no error until submit', async () => {
    const { fixture, element } = setup();
    await fixture.whenStable();
    await submit(fixture);
    expect(element.querySelector('[role=status] a')).toBeTruthy();

    type(element, 'title', '');
    await fixture.whenStable();
    expect(element.querySelector('#title-error')).toBeNull();
  });

  it('sends nothing when the deck went away before the screen updated and says it could not be found', async () => {
    const { fixture, element, requests } = setup();
    await fixture.whenStable();

    // The form stays on screen until the next render, so a valid submit can still reach the screen.
    fixture.componentRef.setInput('urlId', 'missing0');
    type(element, 'title', 'Title');
    type(element, 'slug', 'title');
    type(element, 'published-date', '2026-12-01');
    await submit(fixture);
    expect(requests).toEqual([]);

    fixture.componentRef.setInput('urlId', getDeckUrlId(DECK_WITH_METADATA));
    await fixture.whenStable();
    expect(element.querySelector('[role=alert]')?.textContent.trim()).toBe(
      'The deck could not be found.',
    );
  });

  it('sets robots noindex and removes it on destroy', async () => {
    const { fixture } = setup();
    await fixture.whenStable();
    const doc = TestBed.inject(DOCUMENT);
    expect(doc.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');

    fixture.destroy();
    expect(doc.head.querySelector('meta[name="robots"]')).toBeNull();
  });
});
