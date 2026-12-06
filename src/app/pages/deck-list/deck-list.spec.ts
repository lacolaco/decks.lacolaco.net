import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { formatDeckDate, getDeckThumbnailPath, sortDecksNewestFirst } from '../../../data/deck';
import { DECKS } from '../../../data/decks';
import { LIST_DESCRIPTION } from '../../social-tags';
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

    expect(element.querySelector('h1')?.textContent.trim()).toBe('laco²decks');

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

  it('shows the site description as a paragraph under the header, before the search box', async () => {
    const fixture = TestBed.createComponent(DeckList);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const description = element.querySelector('p.site-description');

    expect(description?.textContent.trim()).toBe(LIST_DESCRIPTION);
    const search = element.querySelector('.search');
    expect(
      description &&
        search &&
        description.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('filters the cards as the visitor types and announces the count', async () => {
    const fixture = TestBed.createComponent(DeckList);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const input = element.querySelector<HTMLInputElement>('input[type="search"]');
    const status = element.querySelector('[role="status"]');
    if (!input || !status) {
      throw new Error('search input or status region missing');
    }
    const total = DECKS.length;

    expect(input.labels?.[0]?.textContent.trim()).toBe('Search decks by title');
    expect(status.textContent.trim()).toBe(`${total} decks`);

    const type = async (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 300));
      await fixture.whenStable();
    };

    await type('anguler');
    const typo = element.querySelectorAll('a.deck-card');
    expect(typo.length).toBeGreaterThan(0);
    expect(typo.length).toBeLessThan(total);
    expect(status.textContent.trim()).toBe(`${typo.length} decks`);

    await type('zzzzzzzz');
    expect(element.querySelectorAll('a.deck-card')).toHaveLength(0);
    expect(element.querySelector('.no-results')?.textContent.trim()).toBe(
      'No decks match your search.',
    );
    expect(status.textContent.trim()).toBe('0 decks');

    await type('');
    expect(element.querySelectorAll('a.deck-card')).toHaveLength(total);
    expect(element.querySelector('.no-results')).toBeNull();
  });

  it('settles the announced count 250ms after the last input while the cards filter at once', async () => {
    vi.useFakeTimers();
    try {
      const fixture = TestBed.createComponent(DeckList);
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;
      const input = element.querySelector<HTMLInputElement>('input[type="search"]');
      const status = element.querySelector('[role="status"]');
      if (!input || !status) {
        throw new Error('search input or status region missing');
      }
      const total = DECKS.length;
      const observer = new MutationObserver(() => undefined);
      observer.observe(status, {
        childList: true,
        characterData: true,
        subtree: true,
      });

      for (const value of ['s', 'st', 'sta', 'stat', 'state']) {
        input.value = value;
        input.dispatchEvent(new Event('input'));
        await vi.advanceTimersByTimeAsync(100);
        fixture.detectChanges();
      }
      const shown = element.querySelectorAll('a.deck-card').length;
      expect(shown).toBeLessThan(total);
      expect(status.textContent.trim()).toBe(`${total} decks`);

      await vi.advanceTimersByTimeAsync(150);
      fixture.detectChanges();
      expect(status.textContent.trim()).toBe(`${shown} decks`);
      expect(observer.takeRecords()).toHaveLength(1);
      observer.disconnect();
    } finally {
      vi.useRealTimers();
    }
  });
});
