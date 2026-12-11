// Imported first by every script: `--help` prints the script's leading comment and exits.
import { readFileSync } from 'node:fs';

if (process.argv.includes('--help')) {
  const lines = readFileSync(process.argv[1], 'utf8').split('\n');
  const header = lines.filter((line, index) => index > 0 || !line.startsWith('#!'));
  const end = header.findIndex((line) => !line.startsWith('//'));
  console.log(
    header
      .slice(0, end)
      .map((line) => line.replace(/^\/\/ ?/, ''))
      .join('\n'),
  );
  process.exit(0);
}
