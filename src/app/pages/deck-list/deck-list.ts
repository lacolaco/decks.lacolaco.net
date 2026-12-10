import { NgOptimizedImage } from '@angular/common';
import { Component, ElementRef, computed, effect, inject, signal } from '@angular/core';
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
    .main {
      flex: 1;
      padding-block: var(--space-sm) var(--page-padding-block);
    }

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

    /* Three columns on a wide screen, two in between; each slide stays large enough to read its title. */
    .deck-grid {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 3rem 2.5rem;
    }

    @media (max-width: 1023px) {
      .deck-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 2.5rem 1.5rem;
      }

      /* Two columns sit at about 27vw and 73vw. */
      .deck-grid > li:nth-child(odd) {
        --shadow-x: -0.46vw;
      }

      .deck-grid > li:nth-child(even) {
        --shadow-x: 0.46vw;
      }
    }

    .deck-card {
      position: relative;
      isolation: isolate;
      display: block;
      border-radius: var(--radius-sm);
      text-decoration: none;
      transition: transform var(--transition-press);
    }

    /* The slide's shadow from the lamp fixed at (50vw, 62vh). The lamp has a size, so every slide casts an even
       penumbra, wide enough to show under a slide right below the lamp, offset away from the lamp by
       K * (slide centre - lamp) with K = 0.02. On the dark wall the slide lets light leak past its edges instead,
       a bright shadow cast the same way. */
    .deck-card::before {
      content: '';
      position: absolute;
      top: 0;
      left: 0;
      z-index: -1;
      width: var(--thumbnail-width, 100%);
      aspect-ratio: 16 / 9;
      pointer-events: none;
      --shadow-colour: light-dark(oklch(0.3 0.005 70 / 0.28), oklch(0.92 0.004 85 / 0.16));
      background: var(--shadow-colour);
      box-shadow: 0 0 0 var(--penumbra, 12px) var(--shadow-colour);
      filter: blur(14px);
      translate: var(--shadow-x, 0) 0;
    }

    /* x: K * (column centre - 50vw). Three columns sit at about 18.75vw, 50vw and 81.25vw. */
    @media (min-width: 1024px) {
      .deck-grid > li:nth-child(3n + 1) {
        --shadow-x: -0.625vw;
      }

      .deck-grid > li:nth-child(3n) {
        --shadow-x: 0.625vw;
      }
    }

    /* y: over view() the card centre runs from the bottom edge (100vh) to the top edge (0), so K * (centre - 62vh)
       runs from 0.76vh to -1.24vh. Off the lit band, near either edge, the shadow fades. */
    @keyframes cast-shadow {
      from {
        transform: translateY(0.76vh);
        opacity: 0.3;
      }

      15%,
      75% {
        opacity: 1;
      }

      to {
        transform: translateY(-1.24vh);
        opacity: 0.3;
      }
    }

    @media (prefers-reduced-motion: no-preference) {
      @supports (animation-timeline: view()) {
        .deck-card::before {
          animation: cast-shadow linear both;
          animation-timeline: view();
          animation-range: entry 50% exit 50%;
        }
      }
    }

    .thumbnail-frame {
      position: relative;
      aspect-ratio: 16 / 9;
      background-color: var(--surface-subtle);
      /* A hairline drawn outside the image, so the slide keeps every pixel and the frame no layout box. */
      box-shadow: 0 0 0 1px var(--slide-edge);
      overflow: hidden;
      transition: box-shadow var(--transition-fast);
    }

    .deck-card:hover .thumbnail-frame {
      box-shadow: 0 0 0 1px var(--text);
    }

    .deck-card:hover .card-title {
      text-decoration: underline;
    }

    .thumbnail-image {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: contain;
    }

    .card-body {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      padding-top: var(--space-sm);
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
        gap: var(--space-lg);
      }

      .deck-card {
        --thumbnail-width: 44%;
        display: grid;
        grid-template-columns: var(--thumbnail-width) minmax(0, 1fr);
        align-items: start;
        gap: var(--space-sm);
      }

      /* The thumbnails line up at about 25vw. */
      .deck-grid > li:nth-child(n) {
        --shadow-x: -0.5vw;
        --penumbra: 6px;
      }

      .card-body {
        padding-top: 0;
      }

      .card-title {
        font-size: 0.9375rem;
        line-height: 1.45;
      }
    }

    @media (prefers-reduced-motion: no-preference) {
      .deck-card:active {
        transform: scale(0.985);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .deck-card,
      .thumbnail-frame {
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
