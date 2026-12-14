import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
import { PdfDocumentSession } from './pdf-document-session';
import { PdfDocumentHandle, PdfLoader } from '../loader/pdf-types';

function fakeDocument(numPages: number): { doc: PdfDocumentHandle; destroyed: () => boolean } {
  let isDestroyed = false;
  const doc: PdfDocumentHandle = {
    numPages,
    getPage: () => Promise.reject(new Error('not rendered in these tests')),
    destroy: () => {
      isDestroyed = true;
      return Promise.resolve();
    },
  };
  return { doc, destroyed: () => isDestroyed };
}

/** A loader whose loads the test settles by hand, one per `open`. */
function manualLoader(): {
  loader: PdfLoader;
  urls: string[];
  resolve: (doc: PdfDocumentHandle) => Promise<void>;
  reject: () => Promise<void>;
} {
  const urls: string[] = [];
  const pending: { resolve: (doc: PdfDocumentHandle) => void; reject: (error: Error) => void }[] =
    [];
  const settled = () => new Promise<void>((done) => setTimeout(done, 0));
  return {
    urls,
    loader: (url) => {
      urls.push(url);
      return new Promise((resolve, reject) => pending.push({ resolve, reject }));
    },
    resolve: (doc) => {
      pending.shift()?.resolve(doc);
      return settled();
    },
    reject: () => {
      pending.shift()?.reject(new Error('404'));
      return settled();
    },
  };
}

function createSession() {
  const fake = manualLoader();
  const session = new PdfDocumentSession(fake.loader, signal('Deck'));
  return { session, ...fake };
}

describe('PdfDocumentSession', () => {
  it('shows nothing to navigate while loading, then page 1 of the loaded document', async () => {
    const { session, urls, resolve } = createSession();
    session.open('/pdf/a.pdf');

    expect(urls).toEqual(['/pdf/a.pdf']);
    expect(session.status()).toBe('loading');
    expect(session.currentPage()).toBe(1);
    expect(session.pageIndicator()).toBe('');
    expect(session.canvasLabel()).toBe('Deck slide');
    expect(session.canGoPrevious()).toBe(false);
    expect(session.canGoNext()).toBe(false);

    const { doc } = fakeDocument(3);
    await resolve(doc);

    expect(session.status()).toBe('ready');
    expect(session.document()).toBe(doc);
    expect(session.currentPage()).toBe(1);
    expect(session.pageIndicator()).toBe('1 / 3');
    expect(session.canvasLabel()).toBe('Deck — Slide 1 of 3');
    expect(session.canGoPrevious()).toBe(false);
    expect(session.canGoNext()).toBe(true);
  });

  it('reports an error when the load fails', async () => {
    const { session, reject } = createSession();
    session.open('/pdf/missing.pdf');
    await reject();

    expect(session.status()).toBe('error');
    expect(session.canGoNext()).toBe(false);
    expect(session.pageIndicator()).toBe('');
  });

  it('ignores and discards a load that settles after it was cancelled', async () => {
    const { session, resolve, reject } = createSession();
    session.open('/pdf/a.pdf')();
    const late = fakeDocument(3);
    await resolve(late.doc);

    expect(session.status()).toBe('loading');
    expect(session.document()).toBeNull();
    expect(late.destroyed()).toBe(true);

    session.open('/pdf/b.pdf')();
    await reject();
    expect(session.status()).toBe('loading');
  });

  it('moves one page at a time and stays within the first and last page', async () => {
    const { session, resolve } = createSession();
    session.open('/pdf/a.pdf');
    await resolve(fakeDocument(3).doc);

    session.previous();
    expect(session.currentPage()).toBe(1);

    session.next();
    expect(session.currentPage()).toBe(2);
    expect(session.canGoPrevious()).toBe(true);
    expect(session.canGoNext()).toBe(true);

    session.next();
    session.next();
    expect(session.currentPage()).toBe(3);
    expect(session.canGoNext()).toBe(false);
    expect(session.pageIndicator()).toBe('3 / 3');
    expect(session.canvasLabel()).toBe('Deck — Slide 3 of 3');

    session.previous();
    session.previous();
    session.previous();
    expect(session.currentPage()).toBe(1);
    expect(session.canGoPrevious()).toBe(false);
  });

  it('stops navigation once the document fails to render', async () => {
    const { session, resolve } = createSession();
    session.open('/pdf/a.pdf');
    await resolve(fakeDocument(3).doc);
    session.next();
    session.status.set('error');

    expect(session.canGoPrevious()).toBe(false);
    expect(session.canGoNext()).toBe(false);
    session.next();
    expect(session.currentPage()).toBe(2);
  });

  it('starts again from page 1 and discards the previous document on reopen', async () => {
    const { session, resolve } = createSession();
    session.open('/pdf/a.pdf');
    const first = fakeDocument(3);
    await resolve(first.doc);
    session.next();
    session.next();

    session.open('/pdf/b.pdf');

    expect(first.destroyed()).toBe(true);
    expect(session.status()).toBe('loading');
    expect(session.document()).toBeNull();
    expect(session.currentPage()).toBe(1);
    expect(session.pageIndicator()).toBe('');
    expect(session.canGoNext()).toBe(false);

    await resolve(fakeDocument(5).doc);
    expect(session.currentPage()).toBe(1);
    expect(session.pageIndicator()).toBe('1 / 5');
  });

  it('destroys the loaded document on close', async () => {
    const { session, resolve } = createSession();
    session.open('/pdf/a.pdf');
    const loaded = fakeDocument(1);
    await resolve(loaded.doc);

    session.close();
    expect(loaded.destroyed()).toBe(true);
  });
});
