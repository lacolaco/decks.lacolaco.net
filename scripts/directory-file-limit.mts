// Fails when a directory holds more files directly than a reader can take in at a glance.
// Usage: node scripts/directory-file-limit.mts (from the repository root; `pnpm run check` runs it)
import { execFileSync } from 'node:child_process';
import { posix } from 'node:path';

/** The most files one directory may hold directly: the magical number seven. Every file counts. */
const MAX_FILES = 7;
/** The trees whose every directory is checked. The root, `public/` (its paths are public URLs) and `.claude/` are not. */
const CHECKED_ROOTS = ['src', 'worker', 'scripts'];

// The files git tracks or would add, so a new file counts before it is staged.
const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  {
    encoding: 'utf8',
  },
)
  .split('\0')
  .filter(Boolean);

const counts = new Map<string, number>();
for (const file of files) {
  const directory = posix.dirname(file);
  if (CHECKED_ROOTS.some((root) => directory === root || directory.startsWith(`${root}/`))) {
    counts.set(directory, (counts.get(directory) ?? 0) + 1);
  }
}

const oversized = [...counts]
  .filter(([, count]) => count > MAX_FILES)
  .sort(([a], [b]) => a.localeCompare(b));
if (oversized.length > 0) {
  console.error(
    [
      `A directory under ${CHECKED_ROOTS.map((root) => `${root}/`).join(', ')} may hold at most ${MAX_FILES} files directly.`,
      'Move files into subdirectories named after the concept they share:',
      ...oversized.map(([directory, count]) => `  ${directory}/: ${count} files`),
    ].join('\n'),
  );
  process.exitCode = 1;
}
