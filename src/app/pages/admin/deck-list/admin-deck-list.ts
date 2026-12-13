import { NgOptimizedImage } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  formatDeckDate,
  type Deck,
  getDeckPath,
  getDeckThumbnailPath,
  sortDecksNewestFirst,
} from '../../../../data/deck/deck';
import { ADMIN_NEW_DECK_PATH, getAdminDeckEditPath } from '../../../../data/deck-entry/deck-entry';
import { SiteFooter } from '../../../shared/site-footer/site-footer';
import { SiteHeader } from '../../../shared/site-header/site-header';
import { AdminDecks } from '../api/admin-decks';
import { applyAdminNoindex } from '../form/form-helpers';

function pathsOf(deck: Deck) {
  return {
    thumbnail: getDeckThumbnailPath(deck),
    editPath: getAdminDeckEditPath(deck),
    publicPath: getDeckPath(deck),
  };
}

function rowOf(deck: Deck) {
  const { id, title, publishedAt } = deck;
  return { id, title, publishedDate: formatDeckDate(publishedAt), ...pathsOf(deck) };
}

/** The admin home: every registered deck, with the way to add one and to edit each. */
@Component({
  selector: 'decks-admin-deck-list',
  imports: [NgOptimizedImage, RouterLink, SiteFooter, SiteHeader],
  template: `
    <div class="page-shell">
      <decks-site-header />
      <main class="main">
        <div class="container">
          <div class="toolbar">
            <h1 class="heading">Decks</h1>
            <a class="add-button" [href]="newDeckPath">Add deck</a>
          </div>
          @if (decks().length === 0) {
            <p class="empty">No decks yet.</p>
          } @else {
            <ul class="deck-rows">
              @for (deck of decks(); track deck.id) {
                <li class="deck-row">
                  <img
                    class="deck-thumb"
                    [ngSrc]="deck.thumbnail"
                    alt=""
                    width="128"
                    height="72"
                    loading="lazy"
                  />
                  <div class="deck-meta">
                    <a class="deck-title" [routerLink]="deck.editPath">{{ deck.title }}</a>
                    <time class="deck-date" [attr.datetime]="deck.publishedDate">{{
                      deck.publishedDate
                    }}</time>
                  </div>
                  <div class="deck-actions">
                    <a class="row-action" [routerLink]="deck.editPath">Edit</a>
                    <a class="row-action" [href]="deck.publicPath" target="_blank" rel="noopener"
                      >View</a
                    >
                  </div>
                </li>
              }
            </ul>
          }
        </div>
      </main>
      <decks-site-footer />
    </div>
  `,
  styleUrl: './admin-deck-list.css',
})
export class AdminDeckList {
  readonly adminDecks = inject(AdminDecks);

  readonly newDeckPath = ADMIN_NEW_DECK_PATH;
  readonly decks = computed(() =>
    sortDecksNewestFirst(this.adminDecks.decks()).map((deck) => rowOf(deck)),
  );

  constructor() {
    applyAdminNoindex();
  }
}
