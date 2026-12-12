import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  formatDeckDate,
  getDeckThumbnailPath,
  sortDecksNewestFirst,
} from '../../../data/deck/deck';
import { FIXTURE_DECKS } from '../../../data/deck/deck.fixture';
import { DECKS } from '../../decks';
import { LIST_DESCRIPTION } from '../../social-tags/social-tags';
import { DeckList } from './deck-list';

describe('DeckList', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DeckList],
      providers: [provideRouter([]), { provide: DECKS, useValue: FIXTURE_DECKS }],
    }).compileComponents();
  });

  it('renders all decks ordered newest first with thumbnails and YYYY-MM-DD dates', async () => {
    const fixture = TestBed.createComponent(DeckList);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('h1')?.textContent.trim()).toBe('lacolaco://decks');

    const cards = element.querySelectorAll('a.deck-card');
    const sorted = sortDecksNewestFirst(FIXTURE_DECKS);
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

  it('marks only the cards of decks with a recording', async () => {
    const fixture = TestBed.createComponent(DeckList);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;

    const marked = Array.from(element.querySelectorAll('a.deck-card'))
      .filter((card) => card.querySelector('svg[role="img"][aria-label="Recording on YouTube"]'))
      .map((card) => card.querySelector('h2')?.textContent.trim());
    expect(marked).toEqual(
      FIXTURE_DECKS.filter((deck) => deck.recording !== undefined).map((deck) => deck.title),
    );
    expect(marked).toHaveLength(1);
  });

  /** Opens the header's search field the way a visitor does and returns its input. */
  async function openSearch(fixture: { whenStable: () => Promise<unknown> }, element: HTMLElement) {
    element.querySelector<HTMLButtonElement>('header button[aria-label="Search decks"]')?.click();
    await fixture.whenStable();
    const input = element.querySelector<HTMLInputElement>('header input[type="search"]');
    if (!input) {
      throw new Error('search input missing');
    }
    return input;
  }

  it('shows the site description as the first thing under the header, with no search field in the page body', async () => {
    const fixture = TestBed.createComponent(DeckList);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const main = element.querySelector('main');
    const visible = [...(main?.querySelectorAll('p, ul, input, label') ?? [])].filter(
      (node) => node.getAttribute('role') !== 'status',
    );

    expect(visible[0]?.matches('p.site-description')).toBe(true);
    expect(visible[0]?.textContent.trim()).toBe(LIST_DESCRIPTION);
    expect(visible[1]?.matches('ul.deck-grid')).toBe(true);
    expect(main?.querySelector('input, label')).toBeNull();
  });

  it('keeps the search field closed behind a header button until the visitor opens it', async () => {
    const fixture = TestBed.createComponent(DeckList);
    document.body.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const opener = () =>
      element.querySelector<HTMLButtonElement>('header button[aria-label="Search decks"]');

    expect(opener()).not.toBeNull();
    expect(element.querySelector('input[type="search"]')).toBeNull();

    const input = await openSearch(fixture, element);
    expect(input.getAttribute('aria-label')).toBe('Search decks by title');
    expect(document.activeElement).toBe(input);
    expect(opener()).toBeNull();
    // The header learns that the field is open; on a narrow screen it hides what the field covers.
    expect(element.querySelector('.header-row')?.classList).toContain('page-action-expanded');

    // Tab from the empty field reaches its close button: the field stays, so the focus is not lost.
    const closeButton = element.querySelector<HTMLButtonElement>(
      'button[aria-label="Close search"]',
    );
    input.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: closeButton }));
    await fixture.whenStable();
    expect(element.querySelector('input[type="search"]')).toBe(input);

    // The focus leaving the empty field and its button closes it; a field with a query stays.
    closeButton?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await fixture.whenStable();
    expect(element.querySelector('input[type="search"]')).toBeNull();

    const again = await openSearch(fixture, element);
    again.value = 'angular';
    again.dispatchEvent(new Event('input'));
    again.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await fixture.whenStable();
    expect(element.querySelector('input[type="search"]')).toBe(again);
    (fixture.nativeElement as HTMLElement).remove();
  });

  it('ends the search on the close button and on Escape: every card returns and the focus goes back to the button', async () => {
    const fixture = TestBed.createComponent(DeckList);
    document.body.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const total = FIXTURE_DECKS.length;
    const leave: ((input: HTMLInputElement) => void)[] = [
      () => element.querySelector<HTMLButtonElement>('button[aria-label="Close search"]')?.click(),
      (input) => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })),
    ];
    for (const action of leave) {
      const input = await openSearch(fixture, element);
      input.value = 'zzzzzzzz';
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      expect(element.querySelectorAll('a.deck-card')).toHaveLength(0);

      action(input);
      await fixture.whenStable();
      expect(element.querySelectorAll('a.deck-card')).toHaveLength(total);
      expect(element.querySelector('input[type="search"]')).toBeNull();
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Search decks');
    }
    (fixture.nativeElement as HTMLElement).remove();
  });

  it('filters the cards as the visitor types and announces the count', async () => {
    const fixture = TestBed.createComponent(DeckList);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const input = await openSearch(fixture, element);
    const status = element.querySelector('[role="status"]');
    if (!status) {
      throw new Error('status region missing');
    }
    const total = FIXTURE_DECKS.length;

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
      element.querySelector<HTMLButtonElement>('button[aria-label="Search decks"]')?.click();
      fixture.detectChanges();
      const input = element.querySelector<HTMLInputElement>('input[type="search"]');
      const status = element.querySelector('[role="status"]');
      if (!input || !status) {
        throw new Error('search input or status region missing');
      }
      const total = FIXTURE_DECKS.length;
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
