import { NgOptimizedImage } from '@angular/common';
import { Component, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  formatDeckDate,
  getDeckPath,
  getDeckThumbnailPath,
  sortDecksNewestFirst,
  type Deck,
} from '../../../data/deck';
import { DECKS } from '../../../data/decks';
import { SiteHeader } from '../../shared/site-header';

interface DeckCardView {
  id: string;
  title: string;
  path: string;
  thumbnailPath: string;
  publishedDate: string;
}

@Component({
  selector: 'deck-list',
  imports: [NgOptimizedImage, RouterLink, SiteHeader],
  template: `
    <div class="page-shell">
      <deck-site-header [isHome]="true" />
      <main class="main">
        <div class="container">
          <ul class="deck-grid">
            @for (deck of cards(); track deck.id; let i = $index) {
              <li>
                <a class="deck-card" [routerLink]="deck.path">
                  <div class="thumbnail-frame">
                    <img
                      [ngSrc]="deck.thumbnailPath"
                      [alt]="deck.title"
                      width="800"
                      height="450"
                      [priority]="i < 4"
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
    </div>
  `,
  styles: `
    .main {
      flex: 1;
      padding-block: clamp(1.5rem, 3vw, 2.5rem);
    }

    .deck-grid {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr));
      gap: 1.5rem;
    }

    .deck-card {
      display: flex;
      flex-direction: column;
      height: 100%;
      text-decoration: none;
      background-color: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow: hidden;
      transition: border-color 150ms ease;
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
      object-fit: cover;
    }

    .card-body {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      padding: 0.875rem 1rem 1rem;
      flex: 1;
    }

    .card-title {
      margin: 0;
      font-size: 0.9375rem;
      font-weight: 600;
      line-height: 1.45;
    }

    .card-date {
      margin-top: auto;
      font-size: 0.8125rem;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }

    @media (prefers-reduced-motion: reduce) {
      .deck-card {
        transition: none;
      }
    }
  `,
})
export class DeckList {
  protected readonly cards = computed<readonly DeckCardView[]>(() =>
    sortDecksNewestFirst(DECKS).map((deck: Deck) => ({
      id: deck.id,
      title: deck.title,
      path: getDeckPath(deck),
      thumbnailPath: getDeckThumbnailPath(deck),
      publishedDate: formatDeckDate(deck.publishedAt),
    })),
  );
}
