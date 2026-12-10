import { NgOptimizedImage } from '@angular/common';
import {
  Component,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink, Scroll } from '@angular/router';
import {
  formatDeckDate,
  getDeckPath,
  getDeckThumbnailPath,
  sortDecksNewestFirst,
  type Deck,
} from '../../../data/deck';
import { searchDecks } from '../../../data/deck-search';
import { DECKS } from '../../decks';
import { DECK_MEDIA_TRANSITION_NAME, DeckTransition } from '../../shared/deck-transition';
import { SiteFooter } from '../../shared/site-footer';
import { SiteHeader } from '../../shared/site-header';
import { YOUTUBE_ICON_PATH } from '../../shared/youtube-icon';
import { DeckSearchBox } from './deck-search-box';
import { LIST_DESCRIPTION } from '../../social-tags';

const ANNOUNCE_DELAY_MS = 250;

/**
 * Gives a thumbnail's box the slide's own aspect, so a 4:3 slide shows its own rounded corners. A lazy image gets
 * `sizes="auto"` from NgOptimizedImage, and the browser then sizes its box as 300x150 whatever the image, so CSS alone
 * cannot.
 */
function fitToSlide(img: HTMLImageElement): void {
  img.style.aspectRatio = `${img.naturalWidth} / ${img.naturalHeight}`;
}

interface DeckCardView {
  id: string;
  title: string;
  path: string;
  thumbnailPath: string;
  publishedDate: string;
  hasRecording: boolean;
  priority: boolean;
}

@Component({
  selector: 'deck-list',
  imports: [DeckSearchBox, NgOptimizedImage, RouterLink, SiteFooter, SiteHeader],
  template: `
    <div class="page-shell">
      <deck-site-header [isHome]="true" [pageActionExpanded]="searchOpen()">
        <deck-search-box [(query)]="query" [(open)]="searchOpen" />
      </deck-site-header>
      <main class="main">
        <div class="container">
          <p class="site-description">{{ description }}</p>
          <p class="search-status" role="status">
            {{ announcedCount() === 1 ? '1 deck' : announcedCount() + ' decks' }}
          </p>
          @if (visibleCards().length === 0) {
            <p class="no-results">No decks match your search.</p>
          }
          <ul class="deck-grid">
            @for (deck of visibleCards(); track deck.id) {
              <li>
                <a class="deck-card" [routerLink]="deck.path">
                  <div
                    class="thumbnail-frame"
                    [style.view-transition-name]="
                      deck.path === transitionPath() ? mediaTransitionName : null
                    "
                  >
                    <img
                      [ngSrc]="deck.thumbnailPath"
                      [alt]="deck.title"
                      fill
                      [priority]="deck.priority"
                      class="thumbnail-image"
                    />
                  </div>
                  <div class="card-body">
                    <h2 class="card-title">{{ deck.title }}</h2>
                    <div class="card-meta">
                      <time class="card-date" [attr.datetime]="deck.publishedDate">
                        {{ deck.publishedDate }}
                      </time>
                      @if (deck.hasRecording) {
                        <svg
                          class="recording-icon"
                          role="img"
                          aria-label="Recording on YouTube"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                        >
                          <path [attr.d]="youtubeIconPath" />
                        </svg>
                      }
                    </div>
                  </div>
                </a>
              </li>
            }
          </ul>
        </div>
      </main>
      <deck-site-footer />
    </div>
  `,
  styles: `
    .site-description {
      margin: 0 0 var(--space-xl);
      font-size: var(--font-size-sm);
      color: var(--text-muted);
    }

    /* Heard, not seen: the query in the header's search field already shows what the list is filtered by. */
    .search-status {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: 0;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    .no-results {
      margin: 0;
      padding-block: var(--space-xl) 30vh;
      font-size: 1.125rem;
    }

    /* Three columns on a wide screen, two in between; each slide stays large enough to read its title. The gap
       leaves room for the cards' relief shadows. */
    .deck-grid {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 2.5rem;
    }

    /* Masonry where the browser has it: each card goes into the shortest column, so cards of different heights
       pack without row gaps. Other browsers keep the plain grid. */
    @supports (display: grid-lanes) {
      .deck-grid {
        display: grid-lanes;
      }
    }

    @media (max-width: 1023px) {
      .deck-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    /* A card is raised off the well; hover lowers it toward the well and a press sinks it. */
    .deck-card {
      display: block;
      padding: var(--space-md);
      border-radius: var(--radius-card);
      background-color: var(--bg);
      box-shadow: var(--shadow-raised);
      text-decoration: none;
      transition: box-shadow var(--transition-fast);
    }

    .deck-card:hover {
      box-shadow: var(--shadow-raised-sm);
    }

    .deck-card:active {
      box-shadow: var(--shadow-pressed);
    }

    /* A 16:9 box that centres the slide; a 4:3 slide leaves the card surface showing on both sides. */
    .thumbnail-frame {
      position: relative;
      display: flex;
      justify-content: center;
      aspect-ratio: 16 / 9;
    }

    .deck-card:hover .card-title {
      text-decoration: underline;
    }

    /* The image box takes the slide's own aspect (set on load), so its rounded corners are the slide's corners.
       NgOptimizedImage's \`fill\` places the image absolutely; the box is laid out in the frame instead. */
    .thumbnail-image {
      position: static !important;
      display: block;
      width: auto !important;
      max-width: 100%;
      height: 100% !important;
      object-fit: contain;
      border-radius: var(--radius-slide);
    }

    .card-body {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      padding: var(--space-sm) var(--space-2xs) 0;
    }

    .card-title {
      margin: 0;
      font-size: var(--font-size-base);
      font-weight: 700;
      line-height: 1.5;
      /* Proportional kana and punctuation, so a Japanese title sets as tightly as the Latin words in it. */
      font-feature-settings: 'palt';
      text-wrap: pretty;
      /* Breaks a Japanese title between phrases, never inside a word. */
      word-break: auto-phrase;
    }

    .card-meta {
      display: flex;
      align-items: center;
      gap: var(--space-xs);
    }

    /* Ink like the date, not YouTube red: the slides bring the only colour. */
    .recording-icon {
      flex: none;
      width: 1rem;
      height: 1rem;
      color: var(--text-muted);
    }

    .card-date {
      font-family: var(--font-sans);
      font-size: var(--font-size-xs);
      line-height: 1.4;
      color: var(--text-muted);
    }

    /* A phone lists the decks: the thumbnail beside its caption shows several decks per screen
       instead of one slide and a half. */
    @media (max-width: 599px) {
      .deck-grid {
        grid-template-columns: minmax(0, 1fr);
      }

      .deck-card {
        --thumbnail-width: 44%;
        display: grid;
        grid-template-columns: var(--thumbnail-width) minmax(0, 1fr);
        align-items: start;
        gap: var(--space-sm);
      }

      .card-body {
        padding-top: 0;
      }

      .card-title {
        font-size: 0.9375rem;
        line-height: 1.45;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .deck-card {
        transition: none;
      }
    }
  `,
})
export class DeckList {
  private readonly decks = inject(DECKS);
  protected readonly description = LIST_DESCRIPTION;
  protected readonly query = signal('');
  protected readonly searchOpen = signal(false);
  protected readonly mediaTransitionName = DECK_MEDIA_TRANSITION_NAME;
  protected readonly youtubeIconPath = YOUTUBE_ICON_PATH;
  private readonly deckTransition = inject(DeckTransition);
  protected readonly transitionPath = computed(() => {
    const segment = this.deckTransition.segment();
    return segment === null ? null : `/${segment}`;
  });

  protected readonly cards = computed<readonly DeckCardView[]>(() =>
    sortDecksNewestFirst(this.decks).map((deck: Deck, index) => ({
      id: deck.id,
      title: deck.title,
      path: getDeckPath(deck),
      thumbnailPath: getDeckThumbnailPath(deck),
      publishedDate: formatDeckDate(deck.publishedAt),
      hasRecording: deck.recording !== undefined,
      priority: index < 4,
    })),
  );
  protected readonly visibleCards = computed(() => searchDecks(this.cards(), this.query()));

  /** The count the live region announces: settles after typing pauses so a screen reader speaks it once. */
  protected readonly announcedCount = signal(this.visibleCards().length);

  constructor() {
    // Arriving from a deck page by a link starts the list at the top, where the deck's card can be off screen
    // and the viewer would shrink into nothing visible. The router emits Scroll after it has set its own position.
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // Listened for here, not in the template: a template event would change the inline event-dispatch script, whose
    // hash the CSP pins. Load does not bubble but passes the host in the capture phase. A thumbnail that loaded before
    // this ran is fitted at once.
    afterNextRender(() => {
      host.addEventListener(
        'load',
        (event) => {
          if (
            event.target instanceof HTMLImageElement &&
            event.target.classList.contains('thumbnail-image')
          ) {
            fitToSlide(event.target);
          }
        },
        { capture: true },
      );
      host.querySelectorAll<HTMLImageElement>('img.thumbnail-image').forEach((img) => {
        if (img.complete && img.naturalWidth > 0) {
          fitToSlide(img);
        }
      });
    });
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        const path = this.transitionPath();
        if (!(event instanceof Scroll) || event.position !== null || path === null) {
          return;
        }
        // The router's own subscriber scrolls to the top on the same event; a microtask runs after every subscriber.
        queueMicrotask(() => {
          const card = host.querySelector(`a.deck-card[href="${path}"]`);
          const rect = card?.getBoundingClientRect();
          if (rect && (rect.top < 0 || rect.bottom > window.innerHeight)) {
            card?.scrollIntoView({ block: 'center' });
          }
        });
      });
    effect((onCleanup) => {
      const count = this.visibleCards().length;
      const timer = setTimeout(() => {
        this.announcedCount.set(count);
      }, ANNOUNCE_DELAY_MS);
      onCleanup(() => {
        clearTimeout(timer);
      });
    });
  }
}
