import { copyFile, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import {
  getDeckEmbedUrl,
  getDeckPath,
  getDeckUrlId,
  validateDecks,
  type Deck,
  type DeckSource,
} from '../src/data/deck.ts';
import { DECKS } from '../src/data/decks.ts';
import { buildSitemapXml } from './sitemap.mts';
import { fileExistsAndNonEmpty, validatePdfAssets } from './validate-pdf-assets.mts';

const ROOT_DIR = resolve(import.meta.dirname, '..');
const CACHE_DIR = resolve(ROOT_DIR, '.cache/thumbnails');
const PUBLIC_PDF_DIR = resolve(ROOT_DIR, 'public/pdf');
const PUBLIC_THUMBNAILS_DIR = resolve(ROOT_DIR, 'public/thumbnails');
const PUBLIC_SITEMAP_PATH = resolve(ROOT_DIR, 'public/sitemap.xml');
const WORKER_ROUTES_PATH = resolve(ROOT_DIR, 'worker/routes.generated.ts');
// Build outputs. A CI build cache restores them from an earlier commit, and stale files in them get deployed.
const BUILD_OUTPUT_DIRS = [resolve(ROOT_DIR, 'dist'), resolve(ROOT_DIR, '.cloudflare')];

const THUMBNAIL_CONCURRENCY = 4;

function getCacheKey(source: DeckSource): string | null {
  switch (source.kind) {
    case 'google-slides':
      return source.resourceKey
        ? `google-slides_${source.presentationId}_${source.resourceKey}`
        : `google-slides_${source.presentationId}`;
    case 'google-slides-published':
      return `google-slides-published_${source.publishedId}`;
    case 'pdf':
      return null;
  }
}

function extractOgImageUrl(html: string): string | null {
  const match =
    html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ??
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
  if (!match) {
    return null;
  }
  return match[1].replace(/&amp;/g, '&');
}

function toWideThumbnailUrl(ogImageUrl: string): string {
  return ogImageUrl.replace(/=w\d+-h\d+(?:-[a-z]+)?$/i, '=w960');
}

async function fetchThumbnail(deck: Deck, cachePath: string): Promise<void> {
  const embedUrl = getDeckEmbedUrl(deck.source);
  if (!embedUrl) {
    return;
  }

  const pageRes = await fetch(embedUrl);
  if (!pageRes.ok) {
    throw new Error(
      `Failed to fetch embed page for "${deck.title}" (${deck.id}): HTTP ${pageRes.status} (${embedUrl})`,
    );
  }

  const html = await pageRes.text();
  const ogImageUrl = extractOgImageUrl(html);
  if (!ogImageUrl) {
    throw new Error(
      `Missing og:image meta tag for "${deck.title}" (${deck.id}) at ${embedUrl}`,
    );
  }

  const imageUrl = toWideThumbnailUrl(ogImageUrl);
  const imageRes = await fetch(imageUrl);
  if (!imageRes.ok) {
    throw new Error(
      `Failed to download thumbnail for "${deck.title}" (${deck.id}): HTTP ${imageRes.status} (${imageUrl})`,
    );
  }

  const contentType = imageRes.headers.get('content-type') ?? '';
  if (!contentType.startsWith('image/')) {
    throw new Error(
      `Unexpected content-type "${contentType}" for thumbnail of "${deck.title}" (${deck.id})`,
    );
  }

  const buffer = Buffer.from(await imageRes.arrayBuffer());
  if (buffer.length === 0) {
    throw new Error(`Empty thumbnail image for "${deck.title}" (${deck.id})`);
  }

  await mkdir(dirname(cachePath), { recursive: true });
  await writeFile(cachePath, buffer);
}

async function ensureThumbnails(decks: readonly Deck[]): Promise<{ fetched: number; cached: number }> {
  await mkdir(CACHE_DIR, { recursive: true });
  await mkdir(PUBLIC_THUMBNAILS_DIR, { recursive: true });

  const expectedFiles = new Set<string>();
  const tasks: Array<() => Promise<'fetched' | 'cached'>> = [];

  for (const deck of decks) {
    const cacheKey = getCacheKey(deck.source);
    if (!cacheKey) {
      continue;
    }
    const urlId = getDeckUrlId(deck);
    const filename = `${urlId}.png`;
    expectedFiles.add(filename);

    const cachePath = join(CACHE_DIR, `${cacheKey}.png`);
    const publicPath = join(PUBLIC_THUMBNAILS_DIR, filename);

    tasks.push(async () => {
      let status: 'fetched' | 'cached' = 'cached';
      if (!(await fileExistsAndNonEmpty(cachePath))) {
        await fetchThumbnail(deck, cachePath);
        status = 'fetched';
      }
      await copyFile(cachePath, publicPath);
      return status;
    });
  }

  let fetched = 0;
  let cached = 0;
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (nextIndex < tasks.length) {
      const index = nextIndex++;
      const result = await tasks[index]();
      if (result === 'fetched') {
        fetched++;
      } else {
        cached++;
      }
    }
  }

  const workers = Array.from({ length: Math.min(THUMBNAIL_CONCURRENCY, tasks.length) }, () =>
    worker(),
  );
  await Promise.all(workers);

  const existingPublicFiles = await readdir(PUBLIC_THUMBNAILS_DIR);
  for (const file of existingPublicFiles) {
    if (!expectedFiles.has(file)) {
      await rm(join(PUBLIC_THUMBNAILS_DIR, file));
    }
  }

  return { fetched, cached };
}

async function writeWorkerRoutes(decks: readonly Deck[]): Promise<void> {
  const routes: Record<string, string> = {};
  for (const deck of decks) {
    routes[getDeckUrlId(deck)] = getDeckPath(deck);
  }

  const content = `// Generated by scripts/prepare-build.mts. Do not edit manually.
export const DECK_ROUTES_BY_ID: Readonly<Record<string, string>> = ${JSON.stringify(routes, null, 2)};
`;
  await mkdir(dirname(WORKER_ROUTES_PATH), { recursive: true });
  await writeFile(WORKER_ROUTES_PATH, content, 'utf8');
}

async function writeSitemap(decks: readonly Deck[]): Promise<void> {
  await mkdir(dirname(PUBLIC_SITEMAP_PATH), { recursive: true });
  await writeFile(PUBLIC_SITEMAP_PATH, buildSitemapXml(decks), 'utf8');
}

async function main(): Promise<void> {
  const errors = [
    ...validateDecks(DECKS),
    ...(await validatePdfAssets(DECKS, PUBLIC_PDF_DIR)),
  ];
  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`Validation error: ${error}`);
    }
    process.exitCode = 1;
    return;
  }

  await writeWorkerRoutes(DECKS);
  await writeSitemap(DECKS);
  if (process.argv.includes('--routes-only')) {
    console.log(`Validated ${DECKS.length} decks, generated worker route table and sitemap.`);
    return;
  }
  for (const dir of BUILD_OUTPUT_DIRS) {
    await rm(dir, { recursive: true, force: true });
  }
  const { fetched, cached } = await ensureThumbnails(DECKS);
  console.log(
    `Validated ${DECKS.length} decks, generated worker route table and sitemap, thumbnails: ${fetched} fetched, ${cached} cached.`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
