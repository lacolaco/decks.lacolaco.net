import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  formatDeckDate,
  getDeckPath,
  getDeckUrlId,
  sortDecksNewestFirst,
  type Deck,
} from '../../../../data/deck/deck';
import { FIXTURE_DECKS } from '../../../../data/deck/deck.fixture';
import { DECKS } from '../../../core/decks/decks';
import { AdminDeckList } from './admin-deck-list';

async function render(decks: readonly Deck[]): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    imports: [AdminDeckList],
    providers: [provideRouter([]), { provide: DECKS, useValue: decks }],
  });
  const fixture = TestBed.createComponent(AdminDeckList);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('AdminDeckList', () => {
  it('lists every deck newest first with its edit page and public page', async () => {
    const unsorted = [FIXTURE_DECKS[4], FIXTURE_DECKS[0], FIXTURE_DECKS[2]];
    const element = await render(unsorted);

    const rows = Array.from(element.querySelectorAll('.deck-row')).map((row) => ({
      title: row.querySelector('.deck-title')?.textContent.trim(),
      date: row.querySelector('.deck-date')?.textContent.trim(),
      actions: Array.from(row.querySelectorAll('.row-action')).map((link) => [
        link.textContent.trim(),
        link.getAttribute('href'),
      ]),
    }));
    expect(rows).toEqual(
      sortDecksNewestFirst(unsorted).map((deck) => ({
        title: deck.title,
        date: formatDeckDate(deck.publishedAt),
        actions: [
          ['Edit', `/admin/decks/${getDeckUrlId(deck)}`],
          ['View', getDeckPath(deck)],
        ],
      })),
    );
  });

  it('offers the registration screen', async () => {
    const element = await render(FIXTURE_DECKS);
    const add = element.querySelector('.add-button');
    expect(add?.textContent.trim()).toBe('Add deck');
    expect(add?.getAttribute('href')).toBe('/admin/decks/new');
  });

  it('says so when there is no deck', async () => {
    const element = await render([]);
    expect(element.querySelector('.deck-rows')).toBeNull();
    expect(element.querySelector('.empty')?.textContent.trim()).toBe('No decks yet.');
  });
});
