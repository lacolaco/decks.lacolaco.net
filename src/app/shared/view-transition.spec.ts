import { Location } from '@angular/common';
import { ApplicationRef, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, RouterLink, RouterOutlet, Scroll, provideRouter } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { injectDeckCardTransition, withDeckTransitions } from './view-transition';

const PATHS = ['/deck-a', '/deck-b', '/deck-c'] as const;

@Component({
  imports: [RouterLink],
  template: `
    @for (path of paths; track path) {
      <a class="deck-card" [routerLink]="path" [attr.data-transition]="transitionName(path)">
        {{ path }}
      </a>
    }
  `,
})
class ListStub {
  readonly paths = PATHS;
  readonly transitionName = injectDeckCardTransition();
}

@Component({ template: 'deck' })
class DeckStub {}

@Component({ template: 'about' })
class AboutStub {}

@Component({ selector: 'decks-test-root', imports: [RouterOutlet], template: '<router-outlet />' })
class Root {}

interface StartedTransition {
  readonly update: () => Promise<void>;
  readonly finished: Promise<undefined>;
  readonly finish: (value: undefined) => void;
}

/** A stand-in for `document.startViewTransition`, which jsdom lacks; the test decides when each step runs. */
function stubViewTransitions(): StartedTransition[] {
  const started: StartedTransition[] = [];
  const startViewTransition = vi.fn((update: () => Promise<void>) => {
    let finish: StartedTransition['finish'] = () => undefined;
    const finished = new Promise<undefined>((resolve) => {
      finish = resolve;
    });
    started.push({ update, finished, finish });
    return {
      finished,
      ready: Promise.resolve(),
      updateCallbackDone: Promise.resolve(),
      skipTransition: finish,
    };
  });
  Object.assign(document, { startViewTransition });
  return started;
}

/** The card links the list shows, with the transition name each thumbnail carries. */
function cardNames(): Record<string, string | null> {
  return Object.fromEntries(
    [...document.querySelectorAll('a.deck-card')].map((card): [string, string | null] => [
      card.getAttribute('href') ?? '',
      card.getAttribute('data-transition'),
    ]),
  );
}

function names(named: string | null): Record<string, string | null> {
  return Object.fromEntries(PATHS.map((path) => [path, path === named ? 'deck-media' : null]));
}

function card(path: string): Element | null {
  return document.querySelector(`a.deck-card[href="${path}"]`);
}

describe('deck view transition', () => {
  let started: StartedTransition[];
  const scrollIntoView = vi.fn();
  /** The window's vertical scroll position. */
  let scrollY: number;
  /** Every scroll of the window in order: to a position from the top, or to centre a card. */
  let scrolls: string[];

  beforeEach(() => {
    started = stubViewTransitions();
    scrollY = 0;
    scrolls = [];
    // jsdom implements neither; the router scrolls the window and the list scrolls a card.
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => scrollY);
    Object.assign(window, {
      scrollTo: vi.fn(({ top = 0 }: ScrollToOptions) => {
        scrollY = top;
        scrolls.push(`top ${top}`);
      }),
    });
    scrollIntoView.mockReset().mockImplementation(function (this: Element) {
      scrolls.push(`card ${this.getAttribute('href')}`);
    });
    Element.prototype.scrollIntoView = scrollIntoView;
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: '', component: ListStub },
            { path: 'about', component: AboutStub },
            { path: ':deckSlugId', component: DeckStub },
          ],
          ...withDeckTransitions(),
        ),
      ],
    });
  });

  afterEach(() => {
    delete (document as { startViewTransition?: unknown }).startViewTransition;
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  /** Waits until the navigation `start` begins has created its view transition, before the new page renders. */
  async function startNavigation(start: () => void) {
    const count = started.length;
    start();
    await vi.waitFor(() => {
      expect(started).toHaveLength(count + 1);
    });
    const transition = started[count];
    const app = TestBed.inject(ApplicationRef);
    // The running navigation keeps the app unstable, so render without waiting for it.
    app.tick();
    return {
      async render() {
        // Resolves after the next render, when the browser takes the new snapshot.
        await transition.update();
        await app.whenStable();
      },
      async finish() {
        transition.finish(undefined);
        await transition.finished;
        await app.whenStable();
      },
    };
  }

  async function navigate(url: string) {
    const navigation = await startNavigation(() => {
      void TestBed.inject(Router).navigateByUrl(url);
    });
    await navigation.render();
    return navigation;
  }

  /** Bootstraps the app at `url`, as a visitor arriving there; the router's initial navigation runs. */
  async function open(url: string): Promise<void> {
    TestBed.inject(Location).replaceState(url);
    document.body.append(document.createElement('decks-test-root'));
    const navigation = await startNavigation(() => {
      TestBed.inject(ApplicationRef).bootstrap(Root);
    });
    await navigation.render();
    await navigation.finish();
  }

  it('names the thumbnail of the deck being opened while the list is captured', async () => {
    await open('/');
    expect(cardNames()).toEqual(names(null));

    const navigation = await startNavigation(() => {
      void TestBed.inject(Router).navigateByUrl('/deck-b');
    });

    expect(cardNames()).toEqual(names('/deck-b'));
    await navigation.render();
    expect(document.querySelector('decks-test-root')?.textContent).toBe('deck');
  });

  it('names the thumbnail of the deck being left on the way back, until the transition finishes', async () => {
    await open('/deck-c');

    const navigation = await navigate('/');
    expect(cardNames()).toEqual(names('/deck-c'));

    await navigation.finish();
    expect(cardNames()).toEqual(names(null));
  });

  it('names no thumbnail when the navigation neither enters nor leaves a deck', async () => {
    await open('/');

    const navigation = await startNavigation(() => {
      void TestBed.inject(Router).navigateByUrl('/about');
    });

    expect(cardNames()).toEqual(names(null));
    await navigation.render();
  });

  describe('scroll', () => {
    /** Lays out 100px-high cards at the top of the viewport, except the card linking to `path`, placed at `top`. */
    function placeCard(path: string, top: number): void {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        const y = this.getAttribute('href') === path ? top : 0;
        return DOMRect.fromRect({ x: 0, y, width: 100, height: 100 });
      });
    }

    function placeCards(offScreen: string): void {
      placeCard(offScreen, window.innerHeight + 100);
    }

    /** The router's next Scroll event, once the list has answered it. */
    async function nextScroll(): Promise<Scroll> {
      const scroll = await firstValueFrom(
        TestBed.inject(Router).events.pipe(filter((event) => event instanceof Scroll)),
      );
      await new Promise((resolve) => setTimeout(resolve));
      return scroll;
    }

    it('centres the card of the deck left by a link when it is off screen', async () => {
      await open('/deck-c');
      placeCards('/deck-c');

      const scrolled = nextScroll();
      await navigate('/');
      expect((await scrolled).position).toBeNull();

      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
      expect(scrollIntoView.mock.contexts[0]).toBe(card('/deck-c'));
    });

    it('centres the card after the router has scrolled the list to the top', async () => {
      await open('/deck-c');
      placeCards('/deck-c');
      scrolls = [];

      const scrolled = nextScroll();
      await navigate('/');
      await scrolled;

      expect(scrolls).toEqual(['top 0', 'card /deck-c']);
    });

    it('leaves the list at the top when the card is on screen', async () => {
      await open('/deck-c');
      placeCards('/elsewhere');

      const scrolled = nextScroll();
      await navigate('/');
      await scrolled;

      expect(scrollIntoView).not.toHaveBeenCalled();
    });

    it('leaves the list at the top when the card ends exactly at the bottom of the screen', async () => {
      await open('/deck-c');
      placeCard('/deck-c', window.innerHeight - 100);

      const scrolled = nextScroll();
      await navigate('/');
      await scrolled;

      expect(scrollIntoView).not.toHaveBeenCalled();
    });

    it('restores the list position on history back and leaves it alone', async () => {
      await open('/');
      scrollY = 1200;
      const toDeck = nextScroll();
      await navigate('/deck-c');
      await toDeck;
      expect(scrollY).toBe(0);
      placeCards('/deck-c');

      const scrolled = nextScroll();
      const navigation = await startNavigation(() => {
        TestBed.inject(Location).back();
      });
      await navigation.render();
      expect((await scrolled).position).not.toBeNull();
      expect(cardNames()).toEqual(names('/deck-c'));

      expect(scrollY).toBe(1200);
      expect(scrollIntoView).not.toHaveBeenCalled();
    });
  });
});
