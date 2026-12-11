import { signal, untracked } from '@angular/core';
import { PdfDocumentHandle, PdfLoader } from './pdf-types';

export type LoadStatus = 'loading' | 'ready' | 'error';

function discard(doc: PdfDocumentHandle | null): void {
  if (doc) {
    void doc.destroy();
  }
}

/** The document being shown, its load status and the page the reader is on. */
export class PdfDocumentSession {
  readonly status = signal<LoadStatus>('loading');
  readonly currentPage = signal(1);
  readonly totalPages = signal(0);
  readonly document = signal<PdfDocumentHandle | null>(null);

  constructor(private readonly loader: PdfLoader) {}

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
    this.currentPage.set(1);
    this.totalPages.set(0);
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
    this.totalPages.set(numPages);
    this.status.set('ready');
  }

  private fail(cancel: AbortSignal): void {
    if (!cancel.aborted) {
      this.status.set('error');
    }
  }
}
