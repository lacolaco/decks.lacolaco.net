import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type Deck, formatDeckDate, getDeckRouteSegment } from '../../../data/deck/deck';
import { FIXTURE_DECKS } from '../../../data/deck/deck.fixture';
import { DECKS } from '../../core/decks/decks';
import { DeckDetail } from './deck-detail';
import { PDF_LOADER, type PdfDocumentHandle } from '../../shared/pdf-viewer';
import { SiteEvents } from '../../core/site-events/site-events';

function findRequiredDeck(predicate: (deck: Deck) => boolean): Deck {
  const deck = FIXTURE_DECKS.find(predicate);
  if (!deck) {
    throw new Error('Expected matching deck in FIXTURE_DECKS');
  }
  return deck;
}

describe('DeckDetail', () => {
  const track = vi.fn();

  beforeEach(async () => {
    track.mockClear();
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
        { provide: DECKS, useValue: FIXTURE_DECKS },
        { provide: PDF_LOADER, useValue: () => Promise.resolve(fakeDoc) },
        { provide: SiteEvents, useValue: { track } },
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
    expect(element.querySelector('decks-pdf-viewer')).toBeNull();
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
    expect(element.querySelector('decks-pdf-viewer')).toBeTruthy();
  });

  it('records a pdf_download event when the PDF is downloaded', async () => {
    const deck = findRequiredDeck((entry) => entry.source.kind === 'pdf');
    const fixture = TestBed.createComponent(DeckDetail);
    fixture.componentRef.setInput('deckSlugId', getDeckRouteSegment(deck));
    await fixture.whenStable();

    const download = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>(
      'a[aria-label="Download PDF"]',
    );
    if (!download) {
      throw new Error('Expected the Download PDF link');
    }
    download.addEventListener('click', (event) => {
      event.preventDefault();
    });
    download.click();

    expect(track).toHaveBeenCalledWith('pdf_download');
  });

  describe('description and links', () => {
    const base = findRequiredDeck((entry) => entry.source.kind === 'google-slides');
    const described: Deck = {
      ...base,
      id: '01M28FQ3C071G50PVT7FV1RPBE',
      slug: 'fixture-with-extras',
      description: 'First line\nSecond <b>line</b>',
      links: [
        { title: 'Repository', url: 'https://example.com/repo' },
        { title: 'Blog "post" & more', url: 'https://example.com/post?a=1&b=2' },
      ],
      recording: 'https://www.youtube.com/watch?v=abc&t=20',
    };
    const plain: Deck = { ...base, id: '01M28FQ3C071G50PVT7FV1RPBF', slug: 'fixture-plain' };
    const linked: Deck = {
      ...base,
      id: '01M28FQ3C071G50PVT7FV1RPBG',
      slug: 'fixture-linked',
      description: 'See [the docs](https://angular.dev) and **this**.',
    };

    beforeEach(() => {
      TestBed.overrideProvider(DECKS, { useValue: [...FIXTURE_DECKS, described, plain, linked] });
    });

    async function render(deck: Deck): Promise<HTMLElement> {
      const fixture = TestBed.createComponent(DeckDetail);
      fixture.componentRef.setInput('deckSlugId', getDeckRouteSegment(deck));
      await fixture.whenStable();
      return fixture.nativeElement as HTMLElement;
    }

    it('renders the description as Markdown without raw HTML', async () => {
      const element = await render(described);
      const description = element.querySelector('.deck-description');
      if (!description) {
        throw new Error('Expected a description element');
      }
      expect(description.querySelector('br')).not.toBeNull();
      expect(description.textContent.trim()).toBe('First lineSecond line');
      expect(description.querySelector('b')).toBeNull();
    });

    it('renders links in the description', async () => {
      const element = await render(linked);
      const link = element.querySelector<HTMLAnchorElement>('.deck-description a');
      expect(link?.getAttribute('href')).toBe('https://angular.dev');
      expect(link?.textContent).toBe('the docs');
      expect(element.querySelector('.deck-description strong')?.textContent).toBe('this');
    });

    it('lists the links in a named section', async () => {
      const element = await render(described);
      const section = element.querySelector('.deck-links section');
      const heading = section?.querySelector('h2');
      expect(heading?.textContent.trim()).toBe('Related links');
      expect(section?.getAttribute('aria-labelledby')).toBe(heading?.id);
      const anchors = Array.from(section?.querySelectorAll('li > a') ?? []);
      expect(anchors.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
        ['Repository', 'https://example.com/repo'],
        ['Blog "post" & more', 'https://example.com/post?a=1&b=2'],
      ]);
    });

    it('links the recording on YouTube from the title row, before the share button', async () => {
      const element = await render(described);
      const link = element.querySelector<HTMLAnchorElement>(
        '.deck-header a[aria-label="Watch the recording on YouTube"]',
      );
      expect(link?.getAttribute('href')).toBe('https://www.youtube.com/watch?v=abc&t=20');
      expect(link?.getAttribute('target')).toBe('_blank');
      expect(link?.getAttribute('rel')).toBe('noopener');
      const share = element.querySelector('.deck-header decks-share-button');
      expect(
        share && link ? link.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING : 0,
      ).toBeTruthy();
      const links = Array.from(element.querySelectorAll('.deck-links section a'));
      expect(links.map((a) => a.getAttribute('href'))).not.toContain(link?.getAttribute('href'));
    });

    it('shows no description, section, heading or recording link for a deck without the fields', async () => {
      const element = await render(plain);
      expect(element.querySelector('.deck-header a')).toBeNull();
      expect(element.querySelector('.deck-description')).toBeNull();
      expect(element.querySelector('.deck-links section')).toBeNull();
      expect(element.querySelectorAll('h2')).toHaveLength(0);
    });
  });
});
