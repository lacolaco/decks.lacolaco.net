// Fails when `src/app/` holds anything but the app shell files and the `core/`, `shared/` and `feature/` layers,
// or when `src/app/shared/` holds a file directly.
// Usage: node scripts/app-layout.mts (from the repository root; `pnpm run check` runs it)
import { execFileSync } from 'node:child_process';

const APP = 'src/app/';
const LAYERS = ['core', 'shared', 'feature'];
/** `app.ts`, `app.config.ts`, `app.routes.ts`, their `.server` variants and the specs next to them. */
const SHELL_FILE = /^app(\.config|\.routes)?(\.server)?(\.spec)?\.ts$/;

// The files git tracks or would add, so a new file counts before it is staged.
const files = execFileSync(
  'git',
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  {
    encoding: 'utf8',
  },
)
  .split('\0')
  .filter((file) => file.startsWith(APP));

const misplaced = files
  .filter((file) => {
    const [first, ...rest] = file.slice(APP.length).split('/');
    if (rest.length === 0) return !SHELL_FILE.test(first);
    if (!LAYERS.includes(first)) return true;
    return first === 'shared' && rest.length === 1;
  })
  .sort();
if (misplaced.length > 0) {
  console.error(
    [
      `${APP} holds only app.ts, app.config*.ts, app.routes*.ts and the layers ${LAYERS.map((layer) => `${layer}/`).join(', ')}; ${APP}shared/ holds only directories.`,
      'core/: app-wide singletons and the site frame. shared/: feature-agnostic parts, one directory per concept. feature/: one directory per page.',
      ...misplaced.map((file) => `  ${file}`),
    ].join('\n'),
  );
  process.exitCode = 1;
}
