export function clampPage(page: number, totalPages: number): number {
  if (totalPages <= 0) {
    return 1;
  }
  return Math.min(Math.max(Math.trunc(page), 1), totalPages);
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

/** Scale that fits the whole page inside the stage; 1 while the stage has no size yet. */
export function getFitScale(
  stageWidth: number,
  stageHeight: number,
  pageWidth: number,
  pageHeight: number,
): number {
  if (stageWidth <= 0 || stageHeight <= 0) {
    return 1;
  }
  return Math.min(stageWidth / pageWidth, stageHeight / pageHeight);
}
