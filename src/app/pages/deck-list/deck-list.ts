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
  styleUrl: './deck-list.css',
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
