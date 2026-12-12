// The local D1 and R2 of workerd (Miniflare) for the Worker specs, so they run against the storage the Worker uses.

import { readdirSync, readFileSync } from 'node:fs';
import { Miniflare } from 'miniflare';
import { afterAll, beforeAll, beforeEach } from 'vitest';

/** The storage bindings of the Worker. */
export interface TestStorage {
  DB: D1Database;
  FILES: R2Bucket;
}

const MIGRATIONS = new URL('../../migrations/', import.meta.url);

const OPTIONS = {
  workers: [
    {
      config: {
        name: 'test-storage',
        compatibilityDate: '2026-11-20',
        manifest: {
          mainModule: 'index.mjs',
          modules: { 'index.mjs': { type: 'esm' as const, contents: 'export default {};' } },
        },
        env: {
          DB: { type: 'd1' as const, id: 'test' },
          FILES: { type: 'r2' as const, name: 'test' },
        },
      },
    },
  ],
};

type WriteStatement = 'INSERT' | 'UPDATE';

interface ObjectSummary {
  key: string;
  size: number;
  contentType: string | undefined;
}

const LIST_TABLES =
  "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'";

function readMigrations(): string[] {
  return readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => readFileSync(new URL(name, MIGRATIONS), 'utf8'));
}

async function runAll(db: D1Database, statements: readonly string[]): Promise<void> {
  for (const statement of statements) {
    await db.prepare(statement).run();
  }
}

async function dropStatements(db: D1Database): Promise<string[]> {
  const { results } = await db.prepare(LIST_TABLES).run<{ name: string }>();
  return results.map(({ name }) => `DROP TABLE "${name}"`);
}

async function resetDatabase(db: D1Database): Promise<void> {
  await runAll(db, await dropStatements(db));
  await runAll(db, readMigrations());
}

async function emptyBucket(bucket: R2Bucket): Promise<void> {
  const { objects } = await bucket.list();
  await bucket.delete(objects.map(({ key }) => key));
}

async function reset({ DB, FILES }: TestStorage): Promise<void> {
  await resetDatabase(DB);
  await emptyBucket(FILES);
}

async function bind(storage: TestStorage, miniflare: Miniflare): Promise<void> {
  storage.DB = await miniflare.getD1Database('DB');
  // Miniflare types R2 with its own copy of the Workers types, which TypeScript does not match to the global ones.
  storage.FILES = (await miniflare.getR2Bucket('FILES')) as unknown as R2Bucket;
}

function dispose(miniflare: Miniflare): Promise<void> {
  return miniflare.dispose();
}

function registerHooks(storage: TestStorage, miniflare: Miniflare): void {
  beforeAll(() => bind(storage, miniflare));
  beforeEach(() => reset(storage));
  afterAll(() => dispose(miniflare));
}

/**
 * Starts one local D1 and R2 for the spec file and, before each test, brings D1 to what `migrations/` make of an empty
 * database (the seeded decks included) and empties R2. The returned bindings are filled before the first test runs.
 */
export function useTestStorage(): TestStorage {
  const storage = {} as TestStorage;
  registerHooks(storage, new Miniflare(OPTIONS));
  return storage;
}

/** Makes D1 refuse every later `statement` on the decks table, as a write that fails inside D1 would. */
export async function refuseWrites(db: D1Database, statement: WriteStatement): Promise<void> {
  const trigger = `refuse_${statement.toLowerCase()}`;
  await db
    .prepare(
      `CREATE TRIGGER ${trigger} BEFORE ${statement} ON decks BEGIN SELECT RAISE(ABORT, 'D1 is down'); END`,
    )
    .run();
}

/** The key, size and type of every object in the bucket. */
export async function storedObjects(bucket: R2Bucket): Promise<ObjectSummary[]> {
  const { objects } = await bucket.list({ include: ['httpMetadata'] });
  return objects.map(({ key, size, httpMetadata }) => ({
    key,
    size,
    contentType: httpMetadata?.contentType,
  }));
}
