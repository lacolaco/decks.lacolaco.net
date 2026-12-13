import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const script = resolve(import.meta.dirname, 'directory-file-limit.mts');

let repo: string;

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'directory-file-limit-'));
  git('init', '--quiet');
});

afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

function git(...args: string[]): void {
  spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
}

/** Writes `count` files named `file-<n><extension>` into `directory` of the test repository. */
function addFiles(directory: string, count: number, extension = '.ts'): void {
  for (let n = 0; n < count; n++) {
    const path = join(repo, directory, `file-${String(n)}${extension}`);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, '');
  }
}

function check() {
  const result = spawnSync(process.execPath, [script], { cwd: repo, encoding: 'utf8' });
  return { status: result.status, stderr: result.stderr };
}

describe('directory file limit', () => {
  it('passes when every checked directory holds at most seven files directly', () => {
    addFiles('src/app', 4);
    addFiles('src/app', 3, '.spec.ts');
    addFiles('src/app/pages', 7, '.css');
    addFiles('worker', 7);
    addFiles('scripts/eslint/rule', 7, '.d.cts');
    git('add', '.');

    expect(check()).toEqual({ status: 0, stderr: '' });
  });

  it('leaves the root, public/ and .claude/ unchecked', () => {
    addFiles('.', 8);
    addFiles('public', 8);
    addFiles('.claude/skills/verify-decks', 8);
    git('add', '.');

    expect(check().status).toBe(0);
  });

  it('fails naming each directory over the limit with its count of files of every kind', () => {
    addFiles('src/app/shared', 5);
    addFiles('src/app/shared', 2, '.css');
    addFiles('src/app/shared', 2, '.spec.ts');
    addFiles('src/app/shared/theme', 3);
    addFiles('worker', 8);
    addFiles('scripts/eslint', 7, '.cjs');
    git('add', '.');

    const { status, stderr } = check();

    expect(status).toBe(1);
    expect(stderr).toContain('at most 7 files directly');
    expect(stderr).toContain('  src/app/shared/: 9 files\n  worker/: 8 files');
    expect(stderr).not.toContain('theme');
    expect(stderr).not.toContain('scripts/eslint');
  });

  it('counts a new file before it is staged, but not an ignored one', () => {
    addFiles('worker', 7);
    git('add', '.');
    writeFileSync(join(repo, '.gitignore'), 'worker/*.log\n');
    addFiles('worker', 1, '.log');

    expect(check().status).toBe(0);

    writeFileSync(join(repo, 'worker/new.ts'), '');

    expect(check().stderr).toContain('  worker/: 8 files');
  });
});
