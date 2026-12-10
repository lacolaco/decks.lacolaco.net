import { InjectionToken } from '@angular/core';
import type {
  PageViewport,
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  PDFPageProxy,
} from 'pdfjs-dist';

/** The width of a PDF deck's thumbnail, the width the stored thumbnails have. */
const THUMBNAIL_WIDTH = 800;

/** Renders the first page of a PDF to a PNG. Rejects when the file is not a PDF pdfjs can read. */
export type PdfThumbnailer = (pdf: ArrayBuffer) => Promise<Blob>;

async function openDocument(pdf: ArrayBuffer): Promise<PDFDocumentLoadingTask> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
  const data = new Uint8Array(pdf);
  return pdfjs.getDocument({ data, verbosity: pdfjs.VerbosityLevel.ERRORS });
}

function canvasOf({ width, height }: PageViewport): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  return canvas;
}

async function drawPage(page: PDFPageProxy): Promise<HTMLCanvasElement> {
  const { width } = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: THUMBNAIL_WIDTH / width });
  const canvas = canvasOf(viewport);
  await page.render({ canvas, viewport }).promise;
  return canvas;
}

function resolveWithBlob(blob: Blob | null, resolve: (blob: Blob) => void): void {
  if (blob) {
    resolve(blob);
  }
}

function rejectWithoutBlob(blob: Blob | null, reject: (error: Error) => void): void {
  if (!blob) {
    reject(new Error('The canvas produced no image.'));
  }
}

function pngOf(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      resolveWithBlob(blob, resolve);
      rejectWithoutBlob(blob, reject);
    }, 'image/png');
  });
}

async function renderFirstPageOf(loading: Promise<PDFDocumentProxy>): Promise<Blob> {
  const doc = await loading;
  const page = await doc.getPage(1);
  const canvas = await drawPage(page);
  return pngOf(canvas);
}

async function renderFirstPage(pdf: ArrayBuffer): Promise<Blob> {
  const loadingTask = await openDocument(pdf);
  try {
    return await renderFirstPageOf(loadingTask.promise);
  } finally {
    await loadingTask.destroy();
  }
}

export const PDF_THUMBNAILER = new InjectionToken<PdfThumbnailer>('PDF_THUMBNAILER', {
  providedIn: 'root',
  factory: () => renderFirstPage,
});
