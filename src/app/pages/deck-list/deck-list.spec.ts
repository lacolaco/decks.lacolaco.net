import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { formatDeckDate, getDeckThumbnailPath, sortDecksNewestFirst } from '../../../data/deck';
import { DECKS } from '../../../data/decks';
import { DeckList } from './deck-list';

describe('DeckList', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DeckList],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('renders all decks ordered newest first with thumbnails and YYYY-MM-DD dates', async () => {
    const fixture = TestBed.createComponent(DeckList);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent.trim()).toBe('deck.lacolaco.net');

    const cards = element.querySelectorAll('a.deck-card');
    const sorted = sortDecksNewestFirst(DECKS);
    expect(cards).toHaveLength(sorted.length);

    const firstCard = cards[0];
    expect(firstCard.querySelector('h2')?.textContent.trim()).toBe(sorted[0].title);
    expect(firstCard.querySelector('time')?.textContent.trim()).toBe(
      formatDeckDate(sorted[0].publishedAt),
    );
    const firstImg = firstCard.querySelector('img');
    expect(firstImg?.getAttribute('alt')).toBe(sorted[0].title);
    expect(firstImg?.getAttribute('src')).toBe(getDeckThumbnailPath(sorted[0]));

    const lastCard = cards[cards.length - 1];
    const last = sorted[sorted.length - 1];
    expect(lastCard.querySelector('h2')?.textContent.trim()).toBe(last.title);
    expect(lastCard.querySelector('time')?.textContent.trim()).toBe(
      formatDeckDate(last.publishedAt),
    );
    const lastImg = lastCard.querySelector('img');
    expect(lastImg?.getAttribute('src')).toBe(getDeckThumbnailPath(last));
  });
});
