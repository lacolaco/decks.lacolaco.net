import { isPlatformBrowser } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  InjectionToken,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  canGoNext,
  canGoPrevious,
  formatPageIndicator,
  getNextPage,
  getFitScale,
  getPreviousPage,
} from './pdf-viewer-state';

export interface PdfRenderTaskHandle {
  promise: Promise<void>;
  cancel(): void;
}

export interface PdfPageHandle {
  getViewport(params: { scale: number }): { width: number; height: number };
  render(params: { canvas: HTMLCanvasElement; viewport: unknown }): PdfRenderTaskHandle;
}

export interface PdfDocumentHandle {
  readonly numPages: number;
  getPage(pageNumber: number): Promise<PdfPageHandle>;
  destroy(): Promise<void>;
}

export type PdfLoader = (url: string) => Promise<PdfDocumentHandle>;

async function loadPdfWithPdfJs(url: string): Promise<PdfDocumentHandle> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
  // A PDF from another producer can hold syntax pdfjs repairs with a console warning; only errors are reported.
  const loadingTask = pdfjs.getDocument({ url, verbosity: pdfjs.VerbosityLevel.ERRORS });
  try {
    const doc = await loadingTask.promise;
    return {
      numPages: doc.numPages,
      getPage: (pageNumber: number) => doc.getPage(pageNumber) as unknown as Promise<PdfPageHandle>,
      destroy: () => loadingTask.destroy(),
    };
  } catch (error) {
    await loadingTask.destroy();
    throw error;
  }
}

export const PDF_LOADER = new InjectionToken<PdfLoader>('PDF_LOADER', {
  providedIn: 'root',
  factory: () => loadPdfWithPdfJs,
});

function isCancelledError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name: string }).name === 'RenderingCancelledException'
  );
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  ) {
    return true;
  }
  return target instanceof HTMLElement && target.isContentEditable;
}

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
          [attr.aria-label]="canvasAriaLabel()"
        ></canvas>
        @if (status() === 'loading') {
          <p class="pdf-status">Loading slides...</p>
        } @else if (status() === 'error') {
          <p class="pdf-status" role="alert">Failed to load PDF slides.</p>
        }
        <!-- Pointer shortcuts for the toolbar buttons, which keyboard and assistive technology users already have. -->
        <button
          type="button"
          class="stage-zone stage-zone-previous"
          tabindex="-1"
          aria-hidden="true"
          [disabled]="!previousEnabled()"
          (click)="previousPage()"
        ></button>
        <button
          type="button"
          class="stage-zone stage-zone-next"
          tabindex="-1"
          aria-hidden="true"
          [disabled]="!nextEnabled()"
          (click)="nextPage()"
        ></button>
      </div>

      <div class="pdf-controls" role="toolbar" [attr.aria-label]="toolbarAriaLabel()">
        <div class="nav-group">
          <button
            type="button"
            class="control nav-button"
            aria-label="Previous slide"
            [disabled]="!previousEnabled()"
            (click)="previousPage()"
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
            [disabled]="!nextEnabled()"
            (click)="nextPage()"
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
            {{ pageIndicator() }}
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
  styles: `
    .pdf-viewer {
      display: flex;
      flex-direction: column;
    }

    .pdf-stage {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      /* Fixed whatever the deck's page shape, so the page does not jump between decks; a narrower slide gets side margins. */
      aspect-ratio: 16 / 9;
      max-height: calc(100dvh - var(--viewer-reserve));
      background-color: var(--surface-subtle);
      overflow: hidden;
    }

    .pdf-canvas {
      display: block;
      max-width: 100%;
      max-height: 100%;
      width: 100%;
      height: 100%;
      object-fit: contain;
    }

    .stage-zone {
      position: absolute;
      inset-block: 0;
      width: 50%;
      padding: 0;
      border: 0;
      background: none;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }

    .stage-zone:disabled {
      cursor: default;
    }

    .stage-zone-previous {
      left: 0;
    }

    .stage-zone-next {
      right: 0;
    }

    .pdf-status {
      position: absolute;
      margin: 0;
      padding: var(--space-sm) var(--space-md);
      font-size: var(--font-size-sm);
      color: var(--text-muted);
    }

    .pdf-controls {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-sm);
      padding: 6px;
      border-top: 1px solid var(--border);
      background-color: var(--bg);
    }

    .nav-group {
      display: flex;
      align-items: center;
      gap: 2px;
    }

    .nav-button {
      min-height: 40px;
      min-width: 44px;
      padding: 0;
      transition:
        border-color var(--transition-fast),
        background-color var(--transition-fast),
        transform var(--transition-press);
    }

    /* Drawn inside the button: the viewer frame clips whatever falls outside it. */
    .nav-button:focus-visible {
      outline-offset: -2px;
    }

    .nav-icon {
      width: var(--icon-size);
      height: var(--icon-size);
      flex-shrink: 0;
    }

    .page-indicator {
      min-width: 5.5rem;
      padding-inline: var(--space-sm);
      font-family: var(--font-sans);
      font-size: var(--font-size-sm);
    }

    @media (prefers-reduced-motion: reduce) {
      .nav-button {
        transition: none;
      }
    }
  `,
})
export class PdfViewer {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly pdfLoader = inject(PDF_LOADER);

  readonly pdfUrl = input.required<string>();
  readonly title = input.required<string>();
  readonly pdfDownload = output();

  private readonly stageRef = viewChild<ElementRef<HTMLElement>>('stage');
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('slideCanvas');

  protected readonly status = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly currentPage = signal(1);
  protected readonly totalPages = signal(0);

  private readonly stageSize = signal({ width: 0, height: 0 });
  private readonly loadedDocument = signal<PdfDocumentHandle | null>(null);
  private activeRenderTask: PdfRenderTaskHandle | null = null;
  private renderGeneration = 0;

  protected readonly previousEnabled = computed(
    () => this.status() === 'ready' && canGoPrevious(this.currentPage(), this.totalPages()),
  );

  protected readonly nextEnabled = computed(
    () => this.status() === 'ready' && canGoNext(this.currentPage(), this.totalPages()),
  );

  protected readonly pageIndicator = computed(() =>
    formatPageIndicator(this.currentPage(), this.totalPages()),
  );

  protected readonly toolbarAriaLabel = computed(() => `${this.title()} slide controls`);

  protected readonly canvasAriaLabel = computed(() => {
    const total = this.totalPages();
    if (total <= 0) {
      return `${this.title()} slide`;
    }
    return `${this.title()} — Slide ${this.currentPage()} of ${total}`;
  });

  constructor() {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    this.destroyRef.onDestroy(() => {
      this.activeRenderTask?.cancel();
      const doc = untracked(this.loadedDocument);
      if (doc) {
        void doc.destroy();
      }
    });

    effect((onCleanup) => {
      const stage = this.stageRef()?.nativeElement;
      if (!stage) {
        return;
      }
      this.stageSize.set({ width: stage.clientWidth, height: stage.clientHeight });
      if (typeof ResizeObserver === 'undefined') {
        return;
      }
      const observer = new ResizeObserver((entries) => {
        const width = entries[0]?.contentRect.width ?? stage.clientWidth;
        const height = entries[0]?.contentRect.height ?? stage.clientHeight;
        const current = untracked(this.stageSize);
        if (Math.abs(width - current.width) >= 1 || Math.abs(height - current.height) >= 1) {
          this.stageSize.set({ width, height });
        }
      });
      observer.observe(stage);
      onCleanup(() => {
        observer.disconnect();
      });
    });

    effect((onCleanup) => {
      const url = this.pdfUrl();
      let cancelled = false;
      this.status.set('loading');
      this.currentPage.set(1);
      this.totalPages.set(0);

      const previousDoc = untracked(this.loadedDocument);
      if (previousDoc) {
        this.loadedDocument.set(null);
        void previousDoc.destroy();
      }

      void this.pdfLoader(url)
        .then((doc) => {
          if (cancelled) {
            void doc.destroy();
            return;
          }
          this.loadedDocument.set(doc);
          this.totalPages.set(doc.numPages);
          this.status.set('ready');
        })
        .catch(() => {
          if (!cancelled) {
            this.status.set('error');
          }
        });

      onCleanup(() => {
        cancelled = true;
      });
    });

    effect(() => {
      const doc = this.loadedDocument();
      const pageNumber = this.currentPage();
      const stageSize = this.stageSize();
      const canvas = this.canvasRef()?.nativeElement;
      if (!doc || !canvas) {
        return;
      }
      void this.renderPage(doc, pageNumber, canvas, stageSize);
    });
  }

  previousPage(): void {
    if (!this.previousEnabled()) {
      return;
    }
    this.currentPage.update((page) => getPreviousPage(page, this.totalPages()));
  }

  nextPage(): void {
    if (!this.nextEnabled()) {
      return;
    }
    this.currentPage.update((page) => getNextPage(page, this.totalPages()));
  }

  protected onWindowKeydown(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    if (isEditableTarget(event.target)) {
      return;
    }
    if (event.key === 'ArrowLeft') {
      if (this.previousEnabled()) {
        event.preventDefault();
        this.previousPage();
      }
    } else if (event.key === 'ArrowRight') {
      if (this.nextEnabled()) {
        event.preventDefault();
        this.nextPage();
      }
    }
  }

  private async renderPage(
    doc: PdfDocumentHandle,
    pageNumber: number,
    canvas: HTMLCanvasElement,
    stageSize: { width: number; height: number },
  ): Promise<void> {
    const generation = ++this.renderGeneration;
    this.activeRenderTask?.cancel();
    this.activeRenderTask = null;

    try {
      const page = await doc.getPage(pageNumber);
      if (generation !== this.renderGeneration) {
        return;
      }

      const baseViewport = page.getViewport({ scale: 1 });
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const scale =
        getFitScale(stageSize.width, stageSize.height, baseViewport.width, baseViewport.height) *
        dpr;
      const viewport = page.getViewport({ scale });

      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));

      const renderTask = page.render({ canvas, viewport });
      this.activeRenderTask = renderTask;
      await renderTask.promise;
      if (this.activeRenderTask === renderTask) {
        this.activeRenderTask = null;
      }
    } catch (error) {
      if (!isCancelledError(error) && generation === this.renderGeneration) {
        this.status.set('error');
      }
    }
  }
}
