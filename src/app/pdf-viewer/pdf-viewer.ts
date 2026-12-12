import { isPlatformBrowser } from '@angular/common';
import {
  Component,
  ElementRef,
  PLATFORM_ID,
  computed,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { handleKeydown, Pager } from './pdf-keyboard';
import { PDF_LOADER } from './pdf-loader';
import { PdfSlideView } from './pdf-slide-view';

@Component({
  selector: 'deck-pdf-viewer',
  host: {
    '(window:keydown)': 'onWindowKeydown($event)',
  },
  template: `
    <div class="pdf-viewer">
      <div #stage class="pdf-stage">
        <canvas
          #slideCanvas
          class="pdf-canvas"
          role="img"
          [attr.aria-label]="session.canvasLabel()"
        ></canvas>
        @if (session.status() === 'loading') {
          <p class="pdf-status">Loading slides...</p>
        } @else if (session.status() === 'error') {
          <p class="pdf-status" role="alert">Failed to load PDF slides.</p>
        }
        <!-- Pointer shortcuts for the toolbar buttons, which keyboard and assistive technology users already have. -->
        <button
          type="button"
          class="stage-zone stage-zone-previous"
          tabindex="-1"
          aria-hidden="true"
          [disabled]="!session.canGoPrevious()"
          (click)="session.previous()"
        ></button>
        <button
          type="button"
          class="stage-zone stage-zone-next"
          tabindex="-1"
          aria-hidden="true"
          [disabled]="!session.canGoNext()"
          (click)="session.next()"
        ></button>
      </div>

      <div class="pdf-controls" role="toolbar" [attr.aria-label]="toolbarAriaLabel()">
        <div class="nav-group">
          <button
            type="button"
            class="control nav-button"
            aria-label="Previous slide"
            [disabled]="!session.canGoPrevious()"
            (click)="session.previous()"
          >
            <svg aria-hidden="true" class="nav-icon" viewBox="0 0 20 20" fill="currentColor">
              <path
                fill-rule="evenodd"
                d="M12.79 5.23a.75.75 0 0 1-.02 1.06L8.832 10l3.938 3.71a.75.75 0 1 1-1.04 1.08l-4.5-4.25a.75.75 0 0 1 0-1.08l4.5-4.25a.75.75 0 0 1 1.06.02Z"
                clip-rule="evenodd"
              />
            </svg>
          </button>

          <button
            type="button"
            class="control nav-button"
            aria-label="Next slide"
            [disabled]="!session.canGoNext()"
            (click)="session.next()"
          >
            <svg aria-hidden="true" class="nav-icon" viewBox="0 0 20 20" fill="currentColor">
              <path
                fill-rule="evenodd"
                d="M7.21 14.77a.75.75 0 0 1 .02-1.06L11.168 10 7.23 6.29a.75.75 0 1 1 1.04-1.08l4.5 4.25a.75.75 0 0 1 0 1.08l-4.5 4.25a.75.75 0 0 1-1.06-.02Z"
                clip-rule="evenodd"
              />
            </svg>
          </button>

          <span class="page-indicator" aria-live="polite" aria-atomic="true">
            {{ session.pageIndicator() }}
          </span>
        </div>

        <a
          class="control nav-button"
          [href]="pdfUrl()"
          download
          aria-label="Download PDF"
          (click)="pdfDownload.emit()"
        >
          <!-- Icon: Lucide (ISC), https://lucide.dev -->
          <svg
            aria-hidden="true"
            class="nav-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M12 15V3" />
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <path d="m7 10 5 5 5-5" />
          </svg>
        </a>
      </div>
    </div>
  `,
  styleUrl: './pdf-viewer.css',
})
export class PdfViewer {
  private readonly platformId = inject(PLATFORM_ID);

  readonly pdfUrl = input.required<string>();
  readonly title = input.required<string>();
  readonly pdfDownload = output();

  private readonly stageRef = viewChild<ElementRef<HTMLElement>>('stage');
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('slideCanvas');

  private readonly view = new PdfSlideView({
    loader: inject(PDF_LOADER),
    pdfUrl: this.pdfUrl,
    title: this.title,
    stage: this.stageRef,
    canvas: this.canvasRef,
  });

  protected readonly session = this.view.session;

  protected readonly toolbarAriaLabel = computed(() => `${this.title()} slide controls`);

  private readonly previousPager: Pager = {
    enabled: this.session.canGoPrevious,
    go: () => {
      this.session.previous();
    },
  };

  private readonly nextPager: Pager = {
    enabled: this.session.canGoNext,
    go: () => {
      this.session.next();
    },
  };

  private readonly pagerByKey = new Map([
    ['ArrowLeft', this.previousPager],
    ['ArrowRight', this.nextPager],
  ]);

  constructor() {
    if (isPlatformBrowser(this.platformId)) {
      this.view.start();
    }
  }

  protected onWindowKeydown(event: KeyboardEvent): void {
    handleKeydown(this.pagerByKey, event);
  }
}
