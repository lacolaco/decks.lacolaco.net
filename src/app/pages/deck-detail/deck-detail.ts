import { Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import {
  formatDeckDate,
  getDeckEmbedUrl,
  getDeckPdfUrl,
  getDeckRouteSegment,
} from '../../../data/deck';
import { renderDescription } from '../../../data/deck-description';
import { DECKS } from '../../decks';
import { SiteFooter } from '../../shared/site-footer';
import { SiteHeader } from '../../shared/site-header';
import { PdfViewer } from '../../pdf-viewer';
import { SiteEvents } from '../../shared/site-events';
import { ShareButton } from './share-button';

@Component({
  selector: 'deck-detail',
  imports: [SiteFooter, SiteHeader, PdfViewer, ShareButton],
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
                  <deck-pdf-viewer
                    [pdfUrl]="url"
                    [title]="current.title"
                    (pdfDownload)="siteEvents.track('pdf_download')"
                  />
                }
              </div>
              <header class="deck-header">
                <h1 class="deck-title">{{ current.title }}</h1>
                <deck-share-button class="share-edge" [title]="current.title" />
                <time class="deck-date" [attr.datetime]="publishedDate()">
                  {{ publishedDate() }}
                </time>
              </header>
              @if (descriptionHtml(); as description) {
                <div class="deck-description" [innerHTML]="description"></div>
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
      padding-block: var(--space-lg) var(--page-padding-block);
    }

    /* As wide as the slide can be while the whole slide and its controls stay inside the window. */
    .deck-article {
      display: flex;
      flex-direction: column;
      width: min(100%, max(20rem, calc((100dvh - var(--viewer-reserve)) * 16 / 9)));
    }

    .deck-description,
    .deck-links {
      max-width: 46rem;
    }

    .viewer-frame {
      box-shadow: 0 0 0 1px var(--slide-edge);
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
      position: relative;
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      margin-top: var(--space-xl);
    }

    /* Out of the flow, so showing the button after hydration moves nothing. Its box reaches past the viewer's right
       edge by the button's padding and the icon's own blank margin (3 of its 24 units), which puts the drawn stroke
       on that edge; the title stops short of the box. The share menu reads the overhang to keep its edge on the viewer's. */
    .share-edge {
      --share-overhang: calc(
        (var(--control-size) - var(--icon-size)) / 2 + var(--icon-size) * 3 / 24
      );
      position: absolute;
      top: calc((1.35 * var(--font-size-title) - var(--control-size)) / 2);
      right: calc(-1 * var(--share-overhang));
    }

    .deck-title {
      max-width: min(46rem, calc(100% - var(--control-size)));
      margin: 0;
      font-size: var(--font-size-title);
      font-weight: 500;
      line-height: 1.35;
      letter-spacing: -0.01em;
      font-feature-settings: 'palt';
      text-wrap: balance;
      /* Breaks a Japanese title between phrases, never inside a word. */
      word-break: auto-phrase;
    }

    .deck-date {
      font-family: var(--font-sans);
      font-size: var(--font-size-sm);
      color: var(--text-muted);
    }

    .deck-description {
      margin: var(--space-lg) 0 0;
      overflow-wrap: anywhere;
      line-height: 1.8;
    }

    .deck-description > :first-child {
      margin-top: 0;
    }

    .deck-description > :last-child {
      margin-bottom: 0;
    }

    .deck-description :is(ul, ol) {
      padding-left: 1.5em;
    }

    .deck-description code {
      font-family: ui-monospace, monospace;
      font-size: 0.9em;
    }

    .deck-links {
      margin-top: var(--space-xl);
      padding-top: var(--space-lg);
      border-top: 1px solid var(--border);
    }

    .deck-links-heading {
      margin: 0 0 var(--space-xs);
      font-size: var(--font-size-sm);
      font-weight: var(--font-weight-strong);
    }

    .deck-links-list {
      margin: 0;
      padding-left: var(--space-lg);
      overflow-wrap: anywhere;
      line-height: 1.9;
    }

    .deck-links-list a:hover {
      text-decoration-thickness: 2px;
    }

    @media (max-width: 640px) {
      .main {
        padding-top: 0;
      }

      /* Edge to edge on a phone: every pixel of the narrow screen goes to the slide. */
      .viewer-frame {
        margin-inline: calc(-1 * var(--page-padding));
      }

      .deck-header {
        margin-top: var(--space-lg);
      }
    }
  `,
})
export class DeckDetail {
  private readonly sanitizer = inject(DomSanitizer);
  private readonly decks = inject(DECKS);
  protected readonly siteEvents = inject(SiteEvents);

  readonly deckSlugId = input.required<string>();

  protected readonly deck = computed(() =>
    this.decks.find((entry) => getDeckRouteSegment(entry) === this.deckSlugId()),
  );

  protected readonly descriptionHtml = computed(() => {
    const description = this.deck()?.description;
    return description ? renderDescription(description) : null;
  });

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
