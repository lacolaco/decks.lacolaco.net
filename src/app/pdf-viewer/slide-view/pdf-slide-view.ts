import { DestroyRef, ElementRef, Signal, effect, inject, signal } from '@angular/core';
import { PdfDocumentSession } from './pdf-document-session';
import { PdfSlideRenderer, RenderTarget } from './pdf-slide-renderer';
import { StageSize, trackStageSize } from './pdf-stage-size';
import { PdfLoader } from '../loader/pdf-types';

export interface PdfSlideSlots {
  loader: PdfLoader;
  pdfUrl: Signal<string>;
  title: Signal<string>;
  stage: Signal<ElementRef<HTMLElement> | undefined>;
  canvas: Signal<ElementRef<HTMLCanvasElement> | undefined>;
}

/** Wires the loaded document, the stage size and the canvas together; browser-only effects start in `start`. */
export class PdfSlideView {
  readonly session: PdfDocumentSession;
  private readonly renderer: PdfSlideRenderer;
  private readonly stageSize = signal<StageSize>({ width: 0, height: 0 });

  constructor(private readonly slots: PdfSlideSlots) {
    this.session = new PdfDocumentSession(slots.loader, slots.title);
    this.renderer = new PdfSlideRenderer(() => {
      this.session.status.set('error');
    });
  }

  /** Must run in an injection context. */
  start(): void {
    inject(DestroyRef).onDestroy(() => {
      this.dispose();
    });
    trackStageSize(this.slots.stage, this.stageSize);
    this.startLoading();
    this.startRendering();
  }

  private dispose(): void {
    this.renderer.cancel();
    this.session.close();
  }

  private startLoading(): void {
    effect((onCleanup) => {
      onCleanup(this.session.open(this.slots.pdfUrl()));
    });
  }

  private startRendering(): void {
    effect(() => {
      this.renderer.draw(this.renderTarget());
    });
  }

  private renderTarget(): RenderTarget {
    return {
      doc: this.session.document(),
      pageNumber: this.session.currentPage(),
      canvas: this.slots.canvas()?.nativeElement,
      stageSize: this.stageSize(),
    };
  }
}
