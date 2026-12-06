import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type Deck, formatDeckDate, getDeckRouteSegment } from '../../../data/deck';
import { DECKS } from '../../../data/decks';
import { DeckDetail } from './deck-detail';
import { PDF_LOADER, type PdfDocumentHandle } from './pdf-viewer';

function findRequiredDeck(predicate: (deck: Deck) => boolean): Deck {
  const deck = DECKS.find(predicate);
  if (!deck) {
    throw new Error('Expected matching deck in DECKS');
  }
  return deck;
}

describe('DeckDetail', () => {
  beforeEach(async () => {
    const fakeDoc: PdfDocumentHandle = {
      numPages: 1,
      getPage: () =>
        Promise.resolve({
          getViewport: ({ scale }) => ({ width: 800 * scale, height: 600 * scale }),
          render: () => ({ promise: Promise.resolve(), cancel: () => undefined }),
        }),
      destroy: () => Promise.resolve(),
    };

    await TestBed.configureTestingModule({
      imports: [DeckDetail],
      providers: [
        provideRouter([]),
        { provide: PDF_LOADER, useValue: () => Promise.resolve(fakeDoc) },
      ],
    }).compileComponents();
  });

  it('renders iframe embed, title, and YYYY-MM-DD date for a standard google-slides deck', async () => {
    const deck = findRequiredDeck((entry) => entry.source.kind === 'google-slides');
    const fixture = TestBed.createComponent(DeckDetail);
    fixture.componentRef.setInput('deckSlugId', getDeckRouteSegment(deck));
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('h1')?.textContent.trim()).toBe(deck.title);
    expect(element.querySelector('time')?.textContent.trim()).toBe(
      formatDeckDate(deck.publishedAt),
    );

    const iframe = element.querySelector('iframe');
    expect(iframe).toBeTruthy();
    expect(iframe?.getAttribute('title')).toBe(deck.title);
    expect(iframe?.getAttribute('src')).toContain('/embed');
    expect(element.querySelector('deck-pdf-viewer')).toBeNull();
  });

  it('renders iframe embed for a published google-slides deck', async () => {
    const deck = findRequiredDeck((entry) => entry.source.kind === 'google-slides-published');
    const fixture = TestBed.createComponent(DeckDetail);
    fixture.componentRef.setInput('deckSlugId', getDeckRouteSegment(deck));
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    const iframe = element.querySelector('iframe');
    expect(iframe?.getAttribute('title')).toBe(deck.title);
    expect(iframe?.getAttribute('src')).toContain('/presentation/d/e/');
    expect(iframe?.getAttribute('src')).toContain('/embed');
  });

  it('appends resourcekey to iframe src when deck source has a resourceKey', async () => {
    const deck = findRequiredDeck(
      (entry) => entry.source.kind === 'google-slides' && entry.source.resourceKey !== undefined,
    );
    const fixture = TestBed.createComponent(DeckDetail);
    fixture.componentRef.setInput('deckSlugId', getDeckRouteSegment(deck));
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    const iframe = element.querySelector('iframe');
    expect(iframe?.getAttribute('title')).toBe(deck.title);
    expect(iframe?.getAttribute('src')).toContain('?resourcekey=');
  });

  it('renders pdf viewer, title, and YYYY-MM-DD date for a pdf deck', async () => {
    const deck = findRequiredDeck((entry) => entry.source.kind === 'pdf');
    const fixture = TestBed.createComponent(DeckDetail);
    fixture.componentRef.setInput('deckSlugId', getDeckRouteSegment(deck));
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('h1')?.textContent.trim()).toBe(deck.title);
    expect(element.querySelector('iframe')).toBeNull();
    expect(element.querySelector('deck-pdf-viewer')).toBeTruthy();
  });
});
