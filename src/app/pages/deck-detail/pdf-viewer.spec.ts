import { TestBed } from '@angular/core/testing';
import { SiteEvents } from '../../shared/site-events';
import { PDF_LOADER, PdfDocumentHandle, PdfViewer } from './pdf-viewer';

function createFakePdfDocument(pages: { width: number; height: number }[]): {
  doc: PdfDocumentHandle;
  renderedPages: number[];
  destroyed: () => boolean;
} {
  const renderedPages: number[] = [];
  let isDestroyed = false;

  const doc: PdfDocumentHandle = {
    numPages: pages.length,
    getPage(pageNumber: number) {
      const dims = pages[pageNumber - 1];
      return Promise.resolve({
        getViewport({ scale }: { scale: number }) {
          return { width: dims.width * scale, height: dims.height * scale };
        },
        render() {
          renderedPages.push(pageNumber);
          return {
            promise: Promise.resolve(),
            cancel: () => undefined,
          };
        },
      });
    },
    destroy() {
      isDestroyed = true;
      return Promise.resolve();
    },
  };

  return { doc, renderedPages, destroyed: () => isDestroyed };
}

describe('PdfViewer', () => {
  it('renders page 1, navigates via buttons and arrow keys, and disables boundaries', async () => {
    const track = vi.fn();
    const fake = createFakePdfDocument([
      { width: 756, height: 567 },
      { width: 756, height: 567 },
      { width: 756, height: 567 },
    ]);

    await TestBed.configureTestingModule({
      imports: [PdfViewer],
      providers: [
        { provide: PDF_LOADER, useValue: () => Promise.resolve(fake.doc) },
        { provide: SiteEvents, useValue: { track } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(PdfViewer);
    fixture.componentRef.setInput('pdfUrl', '/pdf/sample.pdf');
    fixture.componentRef.setInput('title', 'Sample Deck');
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    const prevBtn = el.querySelector('button[aria-label="Previous slide"]');
    const nextBtn = el.querySelector('button[aria-label="Next slide"]');
    const indicator = el.querySelector('.page-indicator');
    const canvas = el.querySelector('canvas');
    const stage = el.querySelector('.pdf-stage');
    if (
      !(prevBtn instanceof HTMLButtonElement) ||
      !(nextBtn instanceof HTMLButtonElement) ||
      !(indicator instanceof HTMLElement) ||
      !(canvas instanceof HTMLCanvasElement) ||
      !(stage instanceof HTMLElement)
    ) {
      throw new Error('Expected PDF viewer elements to be rendered');
    }

    const download = el.querySelector('a[aria-label="Download PDF"]');
    expect(download?.getAttribute('href')).toBe('/pdf/sample.pdf');
    expect(download?.hasAttribute('download')).toBe(true);

    download?.addEventListener('click', (event) => {
      event.preventDefault();
    });
    (download as HTMLElement).click();
    expect(track).toHaveBeenCalledWith('pdf_download');

    expect(indicator.textContent.trim()).toBe('1 / 3');
    expect(prevBtn.disabled).toBe(true);
    expect(nextBtn.disabled).toBe(false);
    expect(canvas.getAttribute('aria-label')).toBe('Sample Deck — Slide 1 of 3');
    expect(stage.style.aspectRatio).toBe('756 / 567');
    expect(fake.renderedPages).toEqual([1]);

    nextBtn.click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    expect(indicator.textContent.trim()).toBe('2 / 3');
    expect(prevBtn.disabled).toBe(false);
    expect(nextBtn.disabled).toBe(false);
    expect(fake.renderedPages).toEqual([1, 2]);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    expect(indicator.textContent.trim()).toBe('3 / 3');
    expect(nextBtn.disabled).toBe(true);
    expect(canvas.getAttribute('aria-label')).toBe('Sample Deck — Slide 3 of 3');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    expect(indicator.textContent.trim()).toBe('2 / 3');
    expect(nextBtn.disabled).toBe(false);

    const nextZone = stage.querySelector('.stage-zone-next');
    const previousZone = stage.querySelector('.stage-zone-previous');
    if (!(nextZone instanceof HTMLButtonElement) || !(previousZone instanceof HTMLButtonElement)) {
      throw new Error('Expected click zones on the slide');
    }

    nextZone.click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    expect(indicator.textContent.trim()).toBe('3 / 3');
    expect(nextZone.disabled).toBe(true);

    previousZone.click();
    previousZone.click();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    expect(indicator.textContent.trim()).toBe('1 / 3');
    expect(previousZone.disabled).toBe(true);

    fixture.destroy();
    expect(fake.destroyed()).toBe(true);
  });

  it('shows an error alert when loading fails', async () => {
    await TestBed.configureTestingModule({
      imports: [PdfViewer],
      providers: [{ provide: PDF_LOADER, useValue: () => Promise.reject(new Error('404')) }],
    }).compileComponents();

    const fixture = TestBed.createComponent(PdfViewer);
    fixture.componentRef.setInput('pdfUrl', '/pdf/missing.pdf');
    fixture.componentRef.setInput('title', 'Missing Deck');
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="alert"]')?.textContent.trim()).toBe(
      'Failed to load PDF slides.',
    );
  });
});
