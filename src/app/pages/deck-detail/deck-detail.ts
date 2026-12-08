import { Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import {
  formatDeckDate,
  getDeckEmbedUrl,
  getDeckPdfUrl,
  getDeckRouteSegment,
} from '../../../data/deck';
import { DECKS } from '../../decks';
import { SiteFooter } from '../../shared/site-footer';
import { SiteHeader } from '../../shared/site-header';
import { PdfViewer } from './pdf-viewer';

@Component({
  selector: 'deck-detail',
  imports: [SiteFooter, SiteHeader, PdfViewer],
  template: `
    <div class="page-shell">
      <deck-site-header />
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
                  <deck-pdf-viewer [pdfUrl]="url" [title]="current.title" />
                }
              </div>
              <header class="deck-header">
                <h1 class="deck-title">{{ current.title }}</h1>
                <time class="deck-date" [attr.datetime]="publishedDate()">
                  {{ publishedDate() }}
                </time>
              </header>
              @if (current.description; as description) {
                <p class="deck-description">{{ description }}</p>
              }
              @if (current.links; as links) {
                <section class="deck-links" aria-labelledby="deck-links-heading">
                  <h2 id="deck-links-heading" class="deck-links-heading">Related links</h2>
                  <ul class="deck-links-list">
                    @for (link of links; track link.url) {
                      <li>
                        <a [href]="link.url">{{ link.title }}</a>
                      </li>
                    }
                  </ul>
                </section>
              }
            </article>
          }
        </div>
      </main>
      <deck-site-footer />
    </div>
  `,
  styles: `
    .main {
      flex: 1;
      padding-block: clamp(1.25rem, 3vw, 2.25rem);
    }

    .main {
      padding-top: 0;
    }

    /* As wide as the slide can be while the whole slide and its controls stay inside the window. */
    .deck-article {
      display: flex;
      flex-direction: column;
      gap: var(--space-lg);
      width: min(100%, max(20rem, calc((100dvh - var(--viewer-reserve)) * 16 / 9)));
    }

    .deck-header,
    .deck-description,
    .deck-links {
      max-width: 44rem;
    }

    .viewer-frame {
      border: 1px solid var(--border);
      overflow: hidden;
      /* Same name as the deck's thumbnail on the list (DECK_MEDIA_TRANSITION_NAME). */
      view-transition-name: deck-media;
    }

    /* Google Slides embed places a 36px control bar below the 16:9 slide viewport. */
    .viewer-embed-box {
      position: relative;
      width: 100%;
      height: 0;
      padding-top: calc(56.25% + 36px);
    }

    .viewer-iframe {
      position: absolute;
      inset: 0;
      display: block;
      width: 100%;
      height: 100%;
      border: 0;
    }

    .deck-header {
      display: flex;
      flex-direction: column;
      gap: var(--space-2xs);
    }

    .deck-title {
      margin: 0;
      font-size: var(--font-size-title);
      font-weight: var(--font-weight-strong);
      line-height: 1.35;
      letter-spacing: -0.015em;
    }

    .deck-description {
      margin: 0;
      white-space: pre-line;
      overflow-wrap: anywhere;
      line-height: 1.7;
    }

    .deck-links {
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
    }

    .deck-links-heading {
      margin: 0;
      font-size: var(--font-size-base);
      font-weight: var(--font-weight-strong);
    }

    .deck-links-list {
      margin: 0;
      padding-left: var(--space-lg);
      overflow-wrap: anywhere;
    }

    @media (max-width: 640px) {
      .viewer-frame {
        margin-inline: calc(-1 * var(--page-padding));
      }
    }

    .deck-date {
      font-size: var(--font-size-sm);
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class DeckDetail {
  private readonly sanitizer = inject(DomSanitizer);
  private readonly decks = inject(DECKS);

  readonly deckSlugId = input.required<string>();

  protected readonly deck = computed(() =>
    this.decks.find((entry) => getDeckRouteSegment(entry) === this.deckSlugId()),
  );

  protected readonly publishedDate = computed(() => {
    const current = this.deck();
    return current ? formatDeckDate(current.publishedAt) : '';
  });

  protected readonly embedUrl = computed(() => {
    const current = this.deck();
    if (!current) {
      return null;
    }
    const url = getDeckEmbedUrl(current.source);
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });

  protected readonly pdfUrl = computed(() => {
    const current = this.deck();
    return current ? getDeckPdfUrl(current.source) : null;
  });
}
