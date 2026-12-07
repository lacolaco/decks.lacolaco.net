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
import { DECKS } from '../../../data/decks';
import { DECK_MEDIA_TRANSITION_NAME, DeckTransition } from '../../shared/deck-transition';
import { SiteFooter } from '../../shared/site-footer';
import { SiteHeader } from '../../shared/site-header';
import { LIST_DESCRIPTION } from '../../social-tags';

const ANNOUNCE_DELAY_MS = 250;

interface DeckCardView {
  id: string;
  title: string;
  path: string;
  thumbnailPath: string;
  publishedDate: string;
  priority: boolean;
}

@Component({
  selector: 'deck-list',
  imports: [NgOptimizedImage, RouterLink, SiteFooter, SiteHeader],
  template: `
    <div class="page-shell">
      <deck-site-header [isHome]="true" />
      <main class="main">
        <div class="container">
          <p class="site-description">{{ description }}</p>
          <div class="search">
            <label class="search-label" for="deck-search">Search decks by title</label>
            <input
              id="deck-search"
              class="search-input"
              type="search"
              autocomplete="off"
              [value]="query()"
              (input)="onQueryInput($event)"
            />
            <p class="search-status" role="status">
              {{ announcedCount() === 1 ? '1 deck' : announcedCount() + ' decks' }}
            </p>
          </div>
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
                    <time class="card-date" [attr.datetime]="deck.publishedDate">
                      {{ deck.publishedDate }}
                    </time>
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
      padding-block: clamp(1.5rem, 3vw, 2.5rem);
    }

    .site-description {
      margin: 0 0 var(--space-md);
      font-size: var(--font-size-sm);
      color: var(--text-muted);
    }

    .search {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
      max-width: 28rem;
      margin-bottom: var(--space-xl);
    }

    .search-label {
      font-size: var(--font-size-sm);
      font-weight: var(--font-weight-strong);
    }

    .search-input {
      width: 100%;
      padding: var(--space-xs) var(--space-sm);
      font: inherit;
      color: var(--text);
      background-color: var(--surface);
      border: 1px solid var(--border-control);
      border-radius: var(--radius-lg);
    }

    .search-status {
      margin: 0;
      font-size: var(--font-size-xs);
      color: var(--text-muted);
    }

    .no-results {
      margin: 0;
      color: var(--text-muted);
    }

    .deck-grid {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr));
      gap: var(--space-xl);
    }

    .deck-card {
      display: flex;
      flex-direction: column;
      height: 100%;
      text-decoration: none;
      background-color: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      overflow: hidden;
      transition:
        border-color var(--transition-fast),
        transform var(--transition-press);
    }

    .deck-card:hover {
      border-color: var(--border-hover);
    }

    .thumbnail-frame {
      position: relative;
      aspect-ratio: 16 / 9;
      background-color: var(--surface-subtle);
      border-bottom: 1px solid var(--border);
      overflow: hidden;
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
      gap: var(--space-xs);
      padding: 0.875rem var(--space-md) var(--space-md);
      flex: 1;
    }

    .card-title {
      margin: 0;
      font-size: var(--font-size-md);
      font-weight: var(--font-weight-strong);
      line-height: 1.45;
    }

    .card-date {
      margin-top: auto;
      font-size: var(--font-size-xs);
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }

    @media (prefers-reduced-motion: no-preference) {
      .deck-card:active {
        transform: scale(0.985);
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
  protected readonly description = LIST_DESCRIPTION;
  protected readonly query = signal('');
  protected readonly mediaTransitionName = DECK_MEDIA_TRANSITION_NAME;
  private readonly deckTransition = inject(DeckTransition);
  protected readonly transitionPath = computed(() => {
    const segment = this.deckTransition.segment();
    return segment === null ? null : `/${segment}`;
  });

  protected onQueryInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected readonly cards = computed<readonly DeckCardView[]>(() =>
    sortDecksNewestFirst(DECKS).map((deck: Deck, index) => ({
      id: deck.id,
      title: deck.title,
      path: getDeckPath(deck),
      thumbnailPath: getDeckThumbnailPath(deck),
      publishedDate: formatDeckDate(deck.publishedAt),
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
