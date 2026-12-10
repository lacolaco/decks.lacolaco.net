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
import { PdfViewer } from '../../pdf-viewer';
import { SiteEvents } from '../../shared/site-events';
import { DeckDescription } from './deck-description';
import { ShareButton } from './share-button';
import { YOUTUBE_ICON_PATH } from '../../shared/youtube-icon';

@Component({
  selector: 'deck-detail',
  imports: [SiteFooter, SiteHeader, PdfViewer, ShareButton, DeckDescription],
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
                <deck-share-button class="share-edge" [title]="current.title" />
                <time class="deck-date" [attr.datetime]="publishedDate()">
                  {{ publishedDate() }}
                </time>
              </header>
              @if (current.description; as description) {
                <deck-description class="deck-description" [source]="description" />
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
      /* How far the share button's box reaches past the viewer's right edge: the button's padding and the icon's own
         blank margin (3 of its 24 units), which puts the drawn stroke on that edge. */
      --share-overhang: calc(
        (var(--control-size) - var(--icon-size)) / 2 + var(--icon-size) * 3 / 24
      );
      --action-top: calc((1.35 * var(--font-size-title) - var(--control-size)) / 2);
      position: relative;
      display: flex;
      flex-direction: column;
      gap: var(--space-xs);
      margin-top: var(--space-xl);
    }

    /* Out of the flow, so showing the button after hydration moves nothing; the title stops short of the box.
       The share menu reads the overhang to keep its edge on the viewer's. */
    .share-edge {
      position: absolute;
      top: var(--action-top);
      right: calc(-1 * var(--share-overhang));
    }

    /* Left of the share button's box, at a place fixed before hydration shows that button. */
    .recording-link {
      position: absolute;
      top: var(--action-top);
      right: calc(var(--control-size) - var(--share-overhang));
      display: grid;
      place-items: center;
      width: var(--control-size);
      height: var(--control-size);
    }

    .recording-icon {
      width: var(--icon-size);
      height: var(--icon-size);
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

    .has-recording .deck-title {
      max-width: min(46rem, calc(100% - 2 * var(--control-size)));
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
      /* The edge-to-edge slide starts below the well's rounded top corners. */
      .main {
        padding-top: var(--radius-well);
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
  protected readonly youtubeIconPath = YOUTUBE_ICON_PATH;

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
