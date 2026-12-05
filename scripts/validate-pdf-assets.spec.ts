import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Deck } from '../src/data/deck.ts';
import { validatePdfAssets } from './validate-pdf-assets.mts';

const SAMPLE_PDF_DECK: Deck = {
  id: '01CP87Z0C0R74Z817P7NKHAHCS',
  slug: 'sample-pdf',
  title: 'Sample PDF',
  publishedAt: '2018-09-01T00:00:00+09:00',
  source: { kind: 'pdf', file: 'sample.pdf' },
};

describe('validatePdfAssets', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('passes when both pdf and png thumbnail exist and are non-empty', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pdf-assets-'));
    tempDirs.push(dir);
    await writeFile(join(dir, 'sample.pdf'), '%PDF-1.4');
    await writeFile(join(dir, 'sample.png'), 'png');

    expect(await validatePdfAssets([SAMPLE_PDF_DECK], dir)).toEqual([]);
  });

  it('reports an error when the pdf file is missing', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pdf-assets-'));
    tempDirs.push(dir);
    await writeFile(join(dir, 'sample.png'), 'png');

    const errors = await validatePdfAssets([SAMPLE_PDF_DECK], dir);
    expect(errors).toEqual([expect.stringContaining('Missing PDF file')]);
  });

  it('reports an error when the pdf thumbnail is missing', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'pdf-assets-'));
    tempDirs.push(dir);
    await writeFile(join(dir, 'sample.pdf'), '%PDF-1.4');

    const errors = await validatePdfAssets([SAMPLE_PDF_DECK], dir);
    expect(errors).toEqual([expect.stringContaining('Missing PDF thumbnail')]);
  });
});
