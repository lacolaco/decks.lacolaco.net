import { Signal, computed, signal, untracked } from '@angular/core';
import { PdfDocumentHandle, PdfLoader } from '../loader/pdf-types';

export type LoadStatus = 'loading' | 'ready' | 'error';

function discard(doc: PdfDocumentHandle | null): void {
  if (doc) {
    void doc.destroy();
  }
}

/** The document being shown, its load status and the page the reader is on, kept within 1..total. */
export class PdfDocumentSession {
  readonly status = signal<LoadStatus>('loading');
  readonly document = signal<PdfDocumentHandle | null>(null);
  private readonly page = signal(1);
  private readonly total = signal(0);
  readonly currentPage = this.page.asReadonly();

  readonly canGoPrevious = computed(() => this.status() === 'ready' && this.page() > 1);
  readonly canGoNext = computed(() => this.status() === 'ready' && this.page() < this.total());

  readonly pageIndicator = computed(() =>
    this.total() > 0 ? `${this.page()} / ${this.total()}` : '',
  );

  readonly canvasLabel = computed(() =>
    this.total() > 0
      ? `${this.title()} — Slide ${this.page()} of ${this.total()}`
      : `${this.title()} slide`,
  );

  constructor(
    private readonly loader: PdfLoader,
    private readonly title: Signal<string>,
  ) {}

  previous(): void {
    if (this.canGoPrevious()) {
      this.page.update((page) => page - 1);
    }
  }

  next(): void {
    if (this.canGoNext()) {
      this.page.update((page) => page + 1);
    }
  }

  /** Starts loading the document at `url`; the returned function cancels the load. */
  open(url: string): () => void {
    const abort = new AbortController();
    this.reset();
    this.run(url, abort.signal);
    return () => {
      abort.abort();
    };
  }

  close(): void {
    discard(untracked(this.document));
  }

  private reset(): void {
    this.status.set('loading');
    this.page.set(1);
    this.total.set(0);
    this.discardLoaded();
  }

  private discardLoaded(): void {
    const previous = untracked(this.document);
    this.document.set(null);
    discard(previous);
  }

  private run(url: string, cancel: AbortSignal): void {
    void this.loader(url)
      .then((doc) => {
        this.settle(doc, cancel);
      })
      .catch(() => {
        this.fail(cancel);
      });
  }

  private settle(doc: PdfDocumentHandle, cancel: AbortSignal): void {
    this.discardIfCancelled(doc, cancel);
    this.readyUnlessCancelled(doc, cancel);
  }

  private discardIfCancelled(doc: PdfDocumentHandle, cancel: AbortSignal): void {
    if (cancel.aborted) {
      discard(doc);
    }
  }

  private readyUnlessCancelled(doc: PdfDocumentHandle, cancel: AbortSignal): void {
    if (!cancel.aborted) {
      this.ready(doc);
    }
  }

  private ready(doc: PdfDocumentHandle): void {
    const { numPages } = doc;
    this.document.set(doc);
    this.total.set(numPages);
    this.status.set('ready');
  }

  private fail(cancel: AbortSignal): void {
    if (!cancel.aborted) {
      this.status.set('error');
    }
  }
}
