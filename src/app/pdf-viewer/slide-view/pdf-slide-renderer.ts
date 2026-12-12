import { StageSize } from './pdf-stage-size';
import { PdfDocumentHandle, PdfPageHandle, PdfRenderTaskHandle } from '../loader/pdf-types';

export interface RenderTarget {
  doc: PdfDocumentHandle | null;
  pageNumber: number;
  canvas: HTMLCanvasElement | undefined;
  stageSize: StageSize;
}

type Viewport = ReturnType<PdfPageHandle['getViewport']>;

function isCancelledError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name: string }).name === 'RenderingCancelledException'
  );
}

function hasSize(size: StageSize): boolean {
  return size.width > 0 && size.height > 0;
}

function tighterRatio(stageSize: StageSize, page: Viewport): number {
  return Math.min(stageSize.width / page.width, stageSize.height / page.height);
}

/** Scale that fits the whole page inside the stage; 1 while the stage has no size yet. */
function fitScale(stageSize: StageSize, page: Viewport): number {
  return hasSize(stageSize) ? tighterRatio(stageSize, page) : 1;
}

function fitViewport(page: PdfPageHandle, stageSize: StageSize): Viewport {
  const base = page.getViewport({ scale: 1 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = fitScale(stageSize, base) * dpr;
  return page.getViewport({ scale });
}

function sizeCanvas(canvas: HTMLCanvasElement, viewport: Viewport): void {
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
}

function startRender(
  page: PdfPageHandle,
  canvas: HTMLCanvasElement,
  viewport: Viewport,
): PdfRenderTaskHandle {
  return page.render({ canvas, viewport });
}

/** Draws pages onto a canvas; a newer draw supersedes the one in flight. */
export class PdfSlideRenderer {
  private activeTask: PdfRenderTaskHandle | null = null;
  private generation = 0;

  constructor(private readonly onError: () => void) {}

  cancel(): void {
    this.activeTask?.cancel();
  }

  draw(target: RenderTarget): void {
    if (target.doc && target.canvas) {
      void this.render(target.doc, target.pageNumber, target.canvas, target.stageSize);
    }
  }

  private async render(
    doc: PdfDocumentHandle,
    pageNumber: number,
    canvas: HTMLCanvasElement,
    stageSize: StageSize,
  ): Promise<void> {
    const generation = this.supersede();
    try {
      await this.drawIfCurrent(await doc.getPage(pageNumber), generation, canvas, stageSize);
    } catch (error) {
      this.report(error, generation);
    }
  }

  private supersede(): number {
    const generation = ++this.generation;
    this.activeTask?.cancel();
    this.activeTask = null;
    return generation;
  }

  private async drawIfCurrent(
    page: PdfPageHandle,
    generation: number,
    canvas: HTMLCanvasElement,
    stageSize: StageSize,
  ): Promise<void> {
    if (generation === this.generation) {
      await this.paint(page, canvas, stageSize);
    }
  }

  private async paint(
    page: PdfPageHandle,
    canvas: HTMLCanvasElement,
    stageSize: StageSize,
  ): Promise<void> {
    const viewport = fitViewport(page, stageSize);
    sizeCanvas(canvas, viewport);
    const task = startRender(page, canvas, viewport);
    this.activeTask = task;
    await this.finish(task);
  }

  private async finish(task: PdfRenderTaskHandle): Promise<void> {
    const { promise } = task;
    await promise;
    this.clearIfActive(task);
  }

  private clearIfActive(task: PdfRenderTaskHandle): void {
    if (this.activeTask === task) {
      this.activeTask = null;
    }
  }

  private report(error: unknown, generation: number): void {
    if (!isCancelledError(error) && generation === this.generation) {
      this.onError();
    }
  }
}
