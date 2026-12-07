import { InjectionToken } from '@angular/core';

/** The width of a PDF deck's thumbnail, the width the stored thumbnails have. */
const THUMBNAIL_WIDTH = 800;

/** Renders the first page of a PDF to a PNG. Rejects when the file is not a PDF pdfjs can read. */
export type PdfThumbnailer = (pdf: ArrayBuffer) => Promise<Blob>;

async function renderFirstPage(pdf: ArrayBuffer): Promise<Blob> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(pdf),
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  });
  try {
    const doc = await loadingTask.promise;
    const page = await doc.getPage(1);
    const scale = THUMBNAIL_WIDTH / page.getViewport({ scale: 1 }).width;
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport }).promise;
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('The canvas produced no image.'));
        }
      }, 'image/png');
    });
  } finally {
    await loadingTask.destroy();
  }
}

export const PDF_THUMBNAILER = new InjectionToken<PdfThumbnailer>('PDF_THUMBNAILER', {
  providedIn: 'root',
  factory: () => renderFirstPage,
});
