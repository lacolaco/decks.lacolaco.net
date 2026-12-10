import { InjectionToken } from '@angular/core';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import { PdfDocumentHandle, PdfLoader, PdfPageHandle } from './pdf-types';

async function startLoading(url: string): Promise<PDFDocumentLoadingTask> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
  // A PDF from another producer can hold syntax pdfjs repairs with a console warning; only errors are reported.
  return pdfjs.getDocument({ url, verbosity: pdfjs.VerbosityLevel.ERRORS });
}

function toHandle(doc: PDFDocumentProxy, destroy: () => Promise<void>): PdfDocumentHandle {
  return {
    numPages: doc.numPages,
    getPage: (pageNumber: number) => doc.getPage(pageNumber) as unknown as Promise<PdfPageHandle>,
    destroy,
  };
}

async function destroyOnFailure<T>(work: Promise<T>, destroy: () => Promise<void>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    await destroy();
    throw error;
  }
}

async function loadPdfWithPdfJs(url: string): Promise<PdfDocumentHandle> {
  const task = await startLoading(url);
  const destroy = () => task.destroy();
  const doc = await destroyOnFailure(task.promise, destroy);
  return toHandle(doc, destroy);
}

export const PDF_LOADER = new InjectionToken<PdfLoader>('PDF_LOADER', {
  providedIn: 'root',
  factory: () => loadPdfWithPdfJs,
});
