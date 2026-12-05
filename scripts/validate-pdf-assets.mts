import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Deck } from '../src/data/deck.ts';

export async function fileExistsAndNonEmpty(path: string): Promise<boolean> {
  try {
    const info = await stat(path);
    return info.isFile() && info.size > 0;
  } catch {
    return false;
  }
}

/**
 * Verify that every PDF deck has both its PDF asset and page-1 thumbnail present and non-empty.
 */
export async function validatePdfAssets(
  decks: readonly Deck[],
  publicPdfDir: string,
): Promise<string[]> {
  const errors: string[] = [];

  for (const deck of decks) {
    if (deck.source.kind !== 'pdf') {
      continue;
    }

    const pdfPath = join(publicPdfDir, deck.source.file);
    if (!(await fileExistsAndNonEmpty(pdfPath))) {
      errors.push(`Missing PDF file for "${deck.title}" (${deck.id}): ${pdfPath}`);
    }

    const thumbnailFile = `${deck.source.file.replace(/\.pdf$/i, '')}.png`;
    const thumbnailPath = join(publicPdfDir, thumbnailFile);
    if (!(await fileExistsAndNonEmpty(thumbnailPath))) {
      errors.push(`Missing PDF thumbnail for "${deck.title}" (${deck.id}): ${thumbnailPath}`);
    }
  }

  return errors;
}
