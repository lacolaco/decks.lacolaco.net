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
