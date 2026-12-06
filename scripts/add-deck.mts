// Adds a deck to src/data/decks.ts.
//
// Usage:
//   node scripts/add-deck.mts --title <title> --slug <ascii-slug> --published <ISO date-time> \
//     --source <Google Slides URL | path to a PDF file>
//
// A PDF is copied to public/pdf and its page-1 thumbnail is rendered by scripts/convert-pdfs.mjs.
// decks.ts is only written after every validation passes; on failure nothing is left behind.
import { execFileSync } from 'node:child_process';
import { copyFile, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { format, resolveConfig } from 'prettier';
import {
  getDeckPath,
  isValidPublishedAt,
  validateDecks,
  type Deck,
  type DeckSource,
} from '../src/data/deck.ts';
import { DECKS } from '../src/data/decks.ts';
import { generateUniqueUlid, insertDeckEntry, parseGoogleSlidesUrl } from './deck-entry.mts';
import { fileExistsAndNonEmpty, validatePdfAssets } from './validate-pdf-assets.mts';

const ROOT_DIR = resolve(import.meta.dirname, '..');
const DECKS_PATH = resolve(ROOT_DIR, 'src/data/decks.ts');
const PUBLIC_PDF_DIR = resolve(ROOT_DIR, 'public/pdf');

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      title: { type: 'string' },
      slug: { type: 'string' },
      published: { type: 'string' },
      source: { type: 'string' },
    },
    strict: true,
  });
  const { title, slug, published, source: sourceArg } = values;
  if (!title || !slug || !published || !sourceArg) {
    throw new Error(
      'Usage: add-deck.mts --title <title> --slug <slug> --published <ISO date-time> --source <url|pdf>',
    );
  }

  const isPdf = await fileExistsAndNonEmpty(resolve(sourceArg));
  const pdfFile = isPdf ? basename(sourceArg) : null;
  const source: DeckSource = pdfFile
    ? { kind: 'pdf', file: pdfFile }
    : parseGoogleSlidesUrl(sourceArg);

  if (!isValidPublishedAt(published)) {
    throw new Error(`Invalid --published (expected an ISO date-time with offset): ${published}`);
  }
  const duplicate = DECKS.find((d) => JSON.stringify(d.source) === JSON.stringify(source));
  if (duplicate) {
    throw new Error(`"${duplicate.title}" already uses this source; the deck is already listed`);
  }

  const deck: Deck = {
    id: generateUniqueUlid(Date.parse(published), DECKS),
    slug,
    title,
    publishedAt: published,
    source,
  };

  const errors = validateDecks([...DECKS, deck]);
  if (errors.length > 0) {
    throw new ValidationError(errors);
  }

  const createdFiles: string[] = [];
  try {
    if (pdfFile) {
      const stem = pdfFile.replace(/\.pdf$/i, '');
      const pdfPath = resolve(PUBLIC_PDF_DIR, pdfFile);
      const thumbnailPath = resolve(PUBLIC_PDF_DIR, `${stem}.png`);
      if ((await fileExistsAndNonEmpty(pdfPath)) || (await fileExistsAndNonEmpty(thumbnailPath))) {
        throw new Error(`public/pdf already has ${pdfFile} or its thumbnail; rename the PDF`);
      }
      createdFiles.push(pdfPath, thumbnailPath);
      await copyFile(resolve(sourceArg), pdfPath);
      execFileSync(
        process.execPath,
        [resolve(ROOT_DIR, 'scripts/convert-pdfs.mjs'), '--thumbnails-only', stem],
        { cwd: ROOT_DIR, stdio: 'inherit' },
      );
      const assetErrors = await validatePdfAssets([deck], PUBLIC_PDF_DIR);
      if (assetErrors.length > 0) {
        throw new ValidationError(assetErrors);
      }
    }

    const current = await readFile(DECKS_PATH, 'utf8');
    const inserted = insertDeckEntry(current, DECKS, deck);
    const config = await resolveConfig(DECKS_PATH);
    await writeFile(
      DECKS_PATH,
      await format(inserted, { ...config, filepath: DECKS_PATH }),
      'utf8',
    );
  } catch (error) {
    await Promise.all(createdFiles.map((file) => rm(file, { force: true })));
    throw error;
  }

  console.log(`Added "${deck.title}" (${deck.id})`);
  console.log(getDeckPath(deck));
}

class ValidationError extends Error {
  readonly errors: readonly string[];

  constructor(errors: readonly string[]) {
    super(errors.join('\n'));
    this.errors = errors;
  }
}

main().catch((error: unknown) => {
  if (error instanceof ValidationError) {
    for (const message of error.errors) {
      console.error(`Validation error: ${message}`);
    }
  } else {
    console.error(error instanceof Error ? error.message : error);
  }
  process.exitCode = 1;
});
