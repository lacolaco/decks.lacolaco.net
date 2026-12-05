import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DeckList } from './deck-list';

describe('DeckList', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DeckList],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('renders all 53 decks ordered newest first with thumbnails and YYYY-MM-DD dates', async () => {
    const fixture = TestBed.createComponent(DeckList);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent?.trim()).toBe('deck.lacolaco.net');

    const cards = element.querySelectorAll('a.deck-card');
    expect(cards).toHaveLength(53);

    const firstCard = cards[0];
    expect(firstCard.querySelector('h2')?.textContent?.trim()).toBe('なぜテストを書くか？');
    expect(firstCard.querySelector('time')?.textContent?.trim()).toBe('2026-09-12');
    const firstImg = firstCard.querySelector('img');
    expect(firstImg?.getAttribute('alt')).toBe('なぜテストを書くか？');
    expect(firstImg?.getAttribute('src')).toMatch(/^\/thumbnails\/[0-9a-z]{8}\.png$/);

    const lastCard = cards[cards.length - 1];
    expect(lastCard.querySelector('h2')?.textContent?.trim()).toBe('A Way for Happy Angular Days');
    expect(lastCard.querySelector('time')?.textContent?.trim()).toBe('2016-03-21');
    const lastImg = lastCard.querySelector('img');
    expect(lastImg?.getAttribute('src')).toBe('/pdf/a-way-for-happy-angular-days.png');
  });
});
