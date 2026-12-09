import { describe, expect, it } from 'vitest';
import {
  canGoNext,
  canGoPrevious,
  clampPage,
  formatPageIndicator,
  getNextPage,
  getPageAspectRatio,
  getPreviousPage,
} from './pdf-viewer-state';

describe('pdf-viewer-state', () => {
  it('clamps page numbers within [1, totalPages]', () => {
    expect(clampPage(0, 10)).toBe(1);
    expect(clampPage(-5, 10)).toBe(1);
    expect(clampPage(15, 10)).toBe(10);
    expect(clampPage(4.8, 10)).toBe(4);
    expect(clampPage(3, 0)).toBe(1);
  });

  it('computes previous/next availability', () => {
    expect(canGoPrevious(1, 3)).toBe(false);
    expect(canGoPrevious(2, 3)).toBe(true);
    expect(canGoPrevious(1, 0)).toBe(false);

    expect(canGoNext(1, 3)).toBe(true);
    expect(canGoNext(3, 3)).toBe(false);
    expect(canGoNext(1, 0)).toBe(false);
  });

  it('steps pages within bounds', () => {
    expect(getPreviousPage(1, 5)).toBe(1);
    expect(getPreviousPage(3, 5)).toBe(2);
    expect(getNextPage(3, 5)).toBe(4);
    expect(getNextPage(5, 5)).toBe(5);
  });

  it('formats page indicator and aspect ratio', () => {
    expect(formatPageIndicator(1, 0)).toBe('');
    expect(formatPageIndicator(2, 101)).toBe('2 / 101');
    expect(getPageAspectRatio(756, 567)).toBe('756 / 567');
    expect(getPageAspectRatio(0, 0)).toBe('16 / 9');
  });
});
