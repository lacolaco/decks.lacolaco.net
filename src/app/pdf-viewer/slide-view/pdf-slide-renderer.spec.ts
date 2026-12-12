import { describe, expect, it } from 'vitest';
import { PdfSlideRenderer } from './pdf-slide-renderer';
import { PdfDocumentHandle } from '../loader/pdf-types';

function pageOf(width: number, height: number): PdfDocumentHandle {
  return {
    numPages: 1,
    getPage: () =>
      Promise.resolve({
        getViewport: ({ scale }: { scale: number }) => ({
          width: width * scale,
          height: height * scale,
        }),
        render: () => ({ promise: Promise.resolve(), cancel: () => undefined }),
      }),
    destroy: () => Promise.resolve(),
  };
}

async function drawnSize(
  stage: { width: number; height: number },
  page: { width: number; height: number },
): Promise<[number, number]> {
  const canvas = document.createElement('canvas');
  new PdfSlideRenderer(() => undefined).draw({
    doc: pageOf(page.width, page.height),
    pageNumber: 1,
    canvas,
    stageSize: stage,
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  return [canvas.width, canvas.height];
}

describe('PdfSlideRenderer', () => {
  it('fits the page inside the stage by its tighter side', async () => {
    expect(window.devicePixelRatio).toBe(1);
    expect(await drawnSize({ width: 1600, height: 900 }, { width: 800, height: 450 })).toEqual([
      1600, 900,
    ]);
    expect(await drawnSize({ width: 1600, height: 900 }, { width: 800, height: 600 })).toEqual([
      1200, 900,
    ]);
  });

  it('draws at scale 1 while the stage has no size', async () => {
    expect(await drawnSize({ width: 0, height: 0 }, { width: 800, height: 600 })).toEqual([
      800, 600,
    ]);
    expect(await drawnSize({ width: 1600, height: 0 }, { width: 800, height: 600 })).toEqual([
      800, 600,
    ]);
  });
});
