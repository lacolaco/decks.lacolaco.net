import { Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import {
  formatDeckDate,
  getDeckEmbedUrl,
  getDeckPdfUrl,
  getDeckRouteSegment,
  type Deck,
} from '../../../data/deck/deck';
import { DECKS } from '../../core/decks/decks';
import { SiteFooter } from '../../core/site-footer/site-footer';
import { SiteHeader } from '../../core/site-header/site-header';
import { PdfViewer } from '../../shared/pdf-viewer';
import { SiteEvents } from '../../core/site-events/site-events';
import { DeckDescription } from './deck-description/deck-description';
import { DeckLinks } from './deck-links/deck-links';
import { ShareButton } from './share-button/share-button';
import { YOUTUBE_ICON_PATH } from '../../shared/youtube-icon/youtube-icon';

function embedSourceUrl(deck: Deck | undefined): string | null {
  return deck ? getDeckEmbedUrl(deck.source) : null;
}

@Component({
  selector: 'decks-deck-detail',
  imports: [SiteFooter, SiteHeader, PdfViewer, ShareButton, DeckDescription, DeckLinks],
  template: `
    <div class="page-shell">
      <decks-site-header />
      <main class="main">
        <div class="container deck-container">
          @if (deck(); as current) {
            <article class="deck-article">
              <div class="viewer-frame">
                @if (embedUrl(); as safeUrl) {
                  <div class="viewer-embed-box">
                    <iframe
                      class="viewer-iframe"
                      [src]="safeUrl"
                      [title]="current.title"
                      allowfullscreen
                    ></iframe>
                  </div>
                } @else if (pdfUrl(); as url) {
                  <decks-pdf-viewer
                    [pdfUrl]="url"
                    [title]="current.title"
                    (pdfDownload)="siteEvents.track('pdf_download')"
                  />
                }
              </div>
              <header class="deck-header" [class.has-recording]="current.recording !== undefined">
                <h1 class="deck-title">{{ current.title }}</h1>
                @if (current.recording; as recording) {
                  <a
                    class="control icon-button recording-link"
                    [href]="recording"
                    target="_blank"
                    rel="noopener"
                    aria-label="Watch the recording on YouTube"
                  >
                    <svg
                      aria-hidden="true"
                      class="recording-icon"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                    >
                      <path [attr.d]="youtubeIconPath" />
                    </svg>
                  </a>
                }
                <decks-share-button class="share-edge" [title]="current.title" />
                <time class="deck-date" [attr.datetime]="publishedDate()">
                  {{ publishedDate() }}
                </time>
              </header>
              @if (current.description; as description) {
                <decks-deck-description class="deck-description" [source]="description" />
              }
              @if (current.links; as links) {
                <decks-deck-links class="deck-links" [links]="links" />
              }
            </article>
          }
        </div>
      </main>
      <decks-site-footer />
    </div>
  `,
  styleUrl: './deck-detail.css',
})
export class DeckDetail {
  readonly sanitizer = inject(DomSanitizer);
  readonly decks = inject(DECKS);
  readonly siteEvents = inject(SiteEvents);
  readonly youtubeIconPath = YOUTUBE_ICON_PATH;

  readonly deckSlugId = input.required<string>();

  readonly deck = computed(() =>
    this.decks.find((entry) => getDeckRouteSegment(entry) === this.deckSlugId()),
  );

  readonly publishedDate = computed(() => {
    const current = this.deck();
    return current ? formatDeckDate(current.publishedAt) : '';
  });

  readonly embedUrl = computed(() => {
    const url = embedSourceUrl(this.deck());
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });

  readonly pdfUrl = computed(() => {
    const current = this.deck();
    return current ? getDeckPdfUrl(current.source) : null;
  });
}
