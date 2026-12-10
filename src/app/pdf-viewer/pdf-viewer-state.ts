export function clampPage(page: number, totalPages: number): number {
  // With no pages the upper bound collapses to 1, so the result is page 1.
  return Math.min(Math.max(Math.trunc(page), 1), Math.max(totalPages, 1));
}

export function canGoPrevious(currentPage: number, totalPages: number): boolean {
  return totalPages > 0 && currentPage > 1;
}

export function canGoNext(currentPage: number, totalPages: number): boolean {
  return totalPages > 0 && currentPage < totalPages;
}

export function getPreviousPage(currentPage: number, totalPages: number): number {
  return clampPage(currentPage - 1, totalPages);
}

export function getNextPage(currentPage: number, totalPages: number): number {
  return clampPage(currentPage + 1, totalPages);
}

export function formatPageIndicator(currentPage: number, totalPages: number): string {
  return totalPages > 0 ? `${currentPage} / ${totalPages}` : '';
}

function hasSize(width: number, height: number): boolean {
  return width > 0 && height > 0;
}

/** Scale that fits the whole page inside the stage; 1 while the stage has no size yet. */
export function getFitScale(
  stageWidth: number,
  stageHeight: number,
  pageWidth: number,
  pageHeight: number,
): number {
  return hasSize(stageWidth, stageHeight)
    ? Math.min(stageWidth / pageWidth, stageHeight / pageHeight)
    : 1;
}

export function formatCanvasLabel(title: string, currentPage: number, totalPages: number): string {
  return totalPages > 0 ? `${title} — Slide ${currentPage} of ${totalPages}` : `${title} slide`;
}
