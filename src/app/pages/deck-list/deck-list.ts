import { NgOptimizedImage } from '@angular/common';
import { Component, ElementRef, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { sortDecksNewestFirst } from '../../../data/deck';
import { searchDecks } from '../../../data/deck-search';
import { DECKS } from '../../decks';
import { DECK_MEDIA_TRANSITION_NAME } from '../../shared/deck-media-transition-name';
import { DeckTransition } from '../../shared/deck-transition';
import { SiteFooter } from '../../shared/site-footer';
import { SiteHeader } from '../../shared/site-header';
import { YOUTUBE_ICON_PATH } from '../../shared/youtube-icon';
import { LIST_DESCRIPTION } from '../../social-tags';
import { settleAnnouncedCount } from './announced-count';
import { type DeckCardView, toCardView } from './deck-card-view';
import { DeckSearchBox } from './deck-search-box';
import { fitThumbnails } from './thumbnail-fit';
import { keepTransitionCardVisible } from './transition-scroll';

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
    sortDecksNewestFirst(this.decks).map(toCardView),
  );
  protected readonly visibleCards = computed(() => searchDecks(this.cards(), this.query()));

  /** The count the live region announces: settles after typing pauses so a screen reader speaks it once. */
  protected readonly announcedCount = signal(this.visibleCards().length);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => {
      fitThumbnails(host);
    });
    keepTransitionCardVisible(host, this.transitionPath);
    settleAnnouncedCount(this.visibleCards, this.announcedCount);
  }
}
