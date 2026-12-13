#!/usr/bin/env node
// Fills the local D1 and R2 that `vite preview` serves, from the migrations and from a cache of the remote bucket.
// Usage: node .claude/skills/verify-decks/assets.mjs <fetch|seed>
//   fetch  downloads every object of the remote bucket into .cache/r2/ (read-only; needs `cf` to be logged in)
//   seed   applies migrations/ to the local D1 and puts the cached objects into the local R2
//   remove-deck <url id>  deletes one deck's row from the local D1 and its files from the local R2 (a deck the admin journey added)
// The local state lives in .cloudflare/state (git-ignored), where the Cloudflare Vite plugin reads it.
import './help.mjs';
import { spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../..');
const cacheDir = join(root, '.cache/r2');
const manifestPath = join(cacheDir, 'manifest.json');
const stateDir = '.cloudflare/state';
const bucket = 'decks-lacolaco-net-assets';
const databaseId = '40e606fb-676d-4514-98a5-0aca8d6c53a8';
const PER_PAGE = 1000;

const POLL_MS = 100;
const EXIT_GRACE_MS = 3000;
const TIMEOUT_MS = 300_000;

/**
 * Runs `cf` and returns its stdout (or writes it to `stdoutPath`, for a binary body).
 * Output goes through files, and a local command that printed one complete JSON document counts as done:
 * the local simulator can outlive the command, which would hold a pipe open and never exit.
 */
async function cf(args, { stdoutPath } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'decks-cf-'));
  const out = stdoutPath ?? join(dir, 'out');
  const err = join(dir, 'err');
  const child = spawn(join(root, 'node_modules/.bin/cf'), args, {
    cwd: root,
    stdio: ['ignore', openSync(out, 'w'), openSync(err, 'w')],
    detached: true,
  });
  const exited = new Promise((done) =>
    child.once('exit', (code, signal) => done({ code, signal })),
  );
  const startedAt = Date.now();
  let status;
  while (!status && Date.now() - startedAt < TIMEOUT_MS) {
    status = await Promise.race([exited, new Promise((tick) => setTimeout(tick, POLL_MS))]);
    if (!status && !stdoutPath && isCompleteJson(readFileSync(out, 'utf8'))) {
      // Let the command exit by itself first, so the simulator can flush its state.
      status = await Promise.race([
        exited,
        new Promise((grace) => setTimeout(grace, EXIT_GRACE_MS)),
      ]);
      status ??= { code: 0 };
    }
  }
  if (!status?.signal) {
    // Also stops the simulator the command started.
    try {
      process.kill(-child.pid);
    } catch {
      // The group already exited.
    }
  }
  const stdout = stdoutPath ? '' : readFileSync(out, 'utf8');
  const stderr = readFileSync(err, 'utf8');
  rmSync(dir, { recursive: true });
  if (status?.code !== 0) {
    throw new Error(
      `cf ${args.join(' ')} failed (${status?.code ?? status?.signal ?? 'timeout'}):\n${stdout}${stderr}`,
    );
  }
  return stdout;
}

function isCompleteJson(text) {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

const local = ['--local', '--persist-to', stateDir];
const listObjects = async (extra) =>
  JSON.parse(
    await cf([
      'r2',
      'objects',
      'list',
      '--bucket-name',
      bucket,
      '--per-page',
      String(PER_PAGE),
      ...extra,
    ]),
  );

async function fetchRemote() {
  const objects = await listObjects([]);
  if (objects.length === PER_PAGE) {
    throw new Error('The bucket holds more objects than one list page; add cursor handling.');
  }
  const cached = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : [];
  let downloaded = 0;
  for (const object of objects) {
    const path = join(cacheDir, object.key);
    const same =
      cached.find((entry) => entry.key === object.key)?.etag === object.etag && existsSync(path);
    if (!same) {
      mkdirSync(dirname(path), { recursive: true });
      await cf(['r2', 'objects', 'get', object.key, '--bucket-name', bucket], { stdoutPath: path });
      downloaded++;
    }
  }
  const manifest = objects.map(({ key, etag, size, http_metadata }) => ({
    key,
    etag,
    size,
    contentType: http_metadata?.contentType,
  }));
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(JSON.stringify({ objects: objects.length, downloaded }));
}

async function seedLocal() {
  if (!existsSync(manifestPath)) {
    throw new Error(
      'No cache of the bucket: run `node .claude/skills/verify-decks/assets.mjs fetch` first.',
    );
  }
  await cf(['d1', 'migrations', 'apply', databaseId, ...local]);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const present = new Map((await listObjects(local)).map((object) => [object.key, object.etag]));
  let put = 0;
  for (const { key, etag, contentType } of manifest) {
    if (present.get(key) !== etag) {
      await cf([
        'r2',
        'objects',
        'put',
        key,
        '--bucket-name',
        bucket,
        '--file',
        join(cacheDir, key),
        ...(contentType ? ['--content-type', contentType] : []),
        ...local,
      ]);
      put++;
    }
  }
  console.log(JSON.stringify({ objects: manifest.length, put }));
}

async function removeLocalDeck(urlId) {
  if (!/^[0-9a-z]{8}$/.test(urlId)) {
    throw new Error(`Not a deck url id: ${urlId}`);
  }
  const rows = JSON.parse(
    await cf([
      'd1',
      'raw',
      databaseId,
      ...local,
      '--sql',
      `SELECT source FROM decks WHERE url_id = '${urlId}'`,
    ]),
  );
  const source = JSON.parse(rows[0]?.results?.rows?.[0]?.[0] ?? 'null');
  if (!source) {
    console.log(JSON.stringify({ removed: false, urlId }));
    return;
  }
  const keys =
    source.kind === 'pdf'
      ? [`pdf/${source.file}`, `pdf/${source.file.replace(/\.pdf$/i, '')}.png`]
      : [`thumbnails/${urlId}.png`];
  await cf([
    'd1',
    'raw',
    databaseId,
    ...local,
    '--sql',
    `DELETE FROM decks WHERE url_id = '${urlId}'`,
  ]);
  for (const key of keys) {
    await cf(['r2', 'objects', 'delete', key, '--bucket-name', bucket, ...local]);
  }
  console.log(JSON.stringify({ removed: true, urlId, keys }));
}

const command = process.argv[2];
if (command === 'fetch') {
  await fetchRemote();
} else if (command === 'seed') {
  await seedLocal();
} else if (command === 'remove-deck') {
  await removeLocalDeck(process.argv[3] ?? '');
} else {
  console.error('Usage: assets.mjs <fetch|seed|remove-deck <url id>>');
  process.exitCode = 2;
}
