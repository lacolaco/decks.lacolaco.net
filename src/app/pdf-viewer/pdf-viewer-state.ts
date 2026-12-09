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

export function getPageAspectRatio(width: number, height: number): string {
  if (width > 0 && height > 0) {
    return `${width} / ${height}`;
  }
  return '16 / 9';
}
