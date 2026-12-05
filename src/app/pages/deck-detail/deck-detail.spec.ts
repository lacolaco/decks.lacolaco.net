import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { getDeckRouteSegment } from '../../../data/deck';
import { DECKS } from '../../../data/decks';
import { DeckDetail } from './deck-detail';

describe('DeckDetail', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DeckDetail],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('renders iframe embed, title, and YYYY-MM-DD date for a standard google-slides deck', async () => {
    const deck = DECKS.find((entry) => entry.source.kind === 'google-slides')!;
    const fixture = TestBed.createComponent(DeckDetail);
    fixture.componentRef.setInput('deckSlugId', getDeckRouteSegment(deck));
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('h1')?.textContent?.trim()).toBe(deck.title);
    expect(element.querySelector('time')?.textContent?.trim()).toBe('2026-09-12');

    const iframe = element.querySelector('iframe');
    expect(iframe).toBeTruthy();
    expect(iframe?.getAttribute('title')).toBe(deck.title);
    expect(iframe?.getAttribute('src')).toContain('/embed');
  });

  it('renders iframe embed for a published google-slides deck', async () => {
    const deck = DECKS.find((entry) => entry.source.kind === 'google-slides-published')!;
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
    const deck = DECKS.find(
      (entry) => entry.source.kind === 'google-slides' && entry.source.resourceKey !== undefined,
    )!;
    const fixture = TestBed.createComponent(DeckDetail);
    fixture.componentRef.setInput('deckSlugId', getDeckRouteSegment(deck));
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    const iframe = element.querySelector('iframe');
    expect(iframe?.getAttribute('title')).toBe(deck.title);
    expect(iframe?.getAttribute('src')).toContain('?resourcekey=');
  });
});
