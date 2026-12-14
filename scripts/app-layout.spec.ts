import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const script = resolve(import.meta.dirname, 'app-layout.mts');

let repo: string;

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'app-layout-'));
  spawnSync('git', ['init', '--quiet'], { cwd: repo });
});

afterEach(() => {
  rmSync(repo, { recursive: true, force: true });
});

function addFiles(...paths: string[]): void {
  for (const path of paths) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), '');
  }
}

function check() {
  const result = spawnSync(process.execPath, [script], { cwd: repo, encoding: 'utf8' });
  return { status: result.status, stderr: result.stderr };
}

describe('app layout', () => {
  it('passes the shell files, their specs and files inside the three layers', () => {
    addFiles(
      'src/app/app.ts',
      'src/app/app.spec.ts',
      'src/app/app.config.ts',
      'src/app/app.config.server.ts',
      'src/app/app.routes.ts',
      'src/app/app.routes.server.ts',
      'src/app/app.routes.spec.ts',
      'src/app/core/decks.ts',
      'src/app/core/theme/theme.ts',
      'src/app/feature/deck-list/deck-list.ts',
      'src/app/shared/popup-menu/popup-menu.ts',
      'src/data/deck/deck.ts',
    );

    expect(check()).toEqual({ status: 0, stderr: '' });
  });

  it('fails naming each file outside the shell files and the layers, and each file directly in shared/', () => {
    addFiles(
      'src/app/app.ts',
      'src/app/decks.ts',
      'src/app/pages/deck-list/deck-list.ts',
      'src/app/shared/youtube-icon.ts',
      'src/app/shared/pdf-viewer/index.ts',
    );

    const { status, stderr } = check();

    expect(status).toBe(1);
    expect(stderr).toContain(
      '  src/app/decks.ts\n  src/app/pages/deck-list/deck-list.ts\n  src/app/shared/youtube-icon.ts\n',
    );
    expect(stderr).not.toContain('pdf-viewer');
  });
});
