#!/usr/bin/env node
// Drives the search box of the list page in Chrome the way a visitor does and checks what shows.
// Usage: node .claude/skills/verify-deck/browser-search.mjs [--base <url>] [--width <px>] [--shots <dir>]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const root = resolve(import.meta.dirname, '../../..');
const evidenceDir = join(root, '.verify', 'evidence');
const statePath = join(root, '.verify', 'instance.json');

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? undefined : args[index + 1];
};

const base = (
  option('base') ?? (existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')).url : '')
).replace(/\/$/, '');
if (!base) {
  throw new Error('No instance: run `launch` first or pass --base <url>.');
}
const width = Number(option('width') ?? 1280);
const shots = option('shots');
if (shots) {
  mkdirSync(shots, { recursive: true });
}
mkdirSync(evidenceDir, { recursive: true });

const checks = [];
const check = (name, pass, observed) => checks.push({ name, pass, observed });

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width, height: 900 } });
const problems = [];
page.on('console', (message) => {
  if (['error', 'warning'].includes(message.type())) {
    problems.push(`console ${message.type()}: ${message.text()}`);
  }
});
page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
await page.addInitScript(() => {
  document.addEventListener('securitypolicyviolation', (event) =>
    console.error(`CSP violation: ${event.violatedDirective} ${event.blockedURI}`),
  );
});

const titles = () => page.locator('a.deck-card h2').allTextContents();
const status = () => page.getByRole('status').textContent();
const countText = (n) => (n === 1 ? '1 deck' : `${n} decks`);
// The announced count settles ~250ms after the last input, so wait for it instead of sleeping.
async function settledStatus(n) {
  await page
    .waitForFunction(
      (want) => document.querySelector('[role=status]')?.textContent.trim() === want,
      countText(n),
      { timeout: 2000 },
    )
    .catch(() => undefined);
  return (await status()).trim();
}
const shot = async (name) => {
  if (shots) {
    await page.screenshot({ path: join(shots, `search-${name}-${width}.png`), fullPage: true });
  }
};

// The prerendered input exists before the app bootstraps and ignores typing until then,
// so type again until the cards react.
async function type(input, query, ready) {
  for (let attempt = 0; attempt < 20; attempt++) {
    await input.fill(query);
    await page.waitForTimeout(250);
    if (await ready()) {
      return true;
    }
  }
  return false;
}

try {
  await page.goto(`${base}/`, { waitUntil: 'load' });
  const input = page.getByLabel('Search decks by title');
  check('the search input is reachable by its label', (await input.count()) === 1, {
    type: await input.getAttribute('type'),
  });
  const all = await titles();
  check('an empty query shows every deck', all.length > 0, { count: all.length });
  check('the count is announced', (await settledStatus(all.length)) === `${all.length} decks`, {
    status: await status(),
  });
  await shot('empty');

  // Typed queries and what they must show, derived from titles read from the page itself.
  const exactTitle = all.find((title) => title.includes('Signals'));
  await type(input, 'signals', async () => (await titles()).length < all.length);
  check(
    'an exact, case-insensitive query keeps the matching card',
    (await titles()).includes(exactTitle),
    { shown: await titles() },
  );
  check('the filtered cards are fewer than all', (await titles()).length < all.length, {
    shown: (await titles()).length,
    all: all.length,
  });
  check(
    'the announced count follows the cards',
    (await settledStatus((await titles()).length)) === countText((await titles()).length),
    { status: await status(), cards: (await titles()).length },
  );
  await shot('match');

  await type(input, 'anguler', async () => (await titles()).length !== all.length);
  const typo = await titles();
  check('a typo still finds decks', typo.length > 0 && typo.length < all.length, { shown: typo });
  await shot('typo');

  // Ordering: `signals` is a substring of two titles and one edit away from a newer one ("Signalと…").
  // Titles holding it come first, whatever their date; the expectation comes from the page's own titles.
  const orderQuery = 'signals';
  const exactTitles = all.filter((t) => t.toLowerCase().includes(orderQuery));
  await type(input, orderQuery, async () => (await titles()).length !== all.length);
  const ordered = await titles();
  const isExact = (t) => t.toLowerCase().includes(orderQuery);
  const lastExact = ordered.findLastIndex(isExact);
  const firstApprox = ordered.findIndex((t) => !isExact(t));
  check(
    'exact matches come before approximate ones',
    exactTitles.length > 0 &&
      firstApprox !== -1 &&
      ordered.filter(isExact).length === exactTitles.length &&
      lastExact < firstApprox,
    { exactTitles, shown: ordered },
  );
  await shot('order');

  await type(input, 'zzzzzzzz', async () => (await titles()).length === 0);
  check('a query without a match shows no cards', (await titles()).length === 0, {
    shown: (await titles()).length,
  });
  check(
    'an empty-result message replaces the cards',
    await page.getByText('No decks match your search.').isVisible(),
    {},
  );
  check('zero results are announced', (await settledStatus(0)) === '0 decks', {
    status: await status(),
  });
  await shot('no-match');

  await type(input, '', async () => (await titles()).length === all.length);
  check('clearing the query brings every card back', (await titles()).length === all.length, {
    shown: (await titles()).length,
    all: all.length,
  });
  check(
    'the empty-result message is gone',
    (await page.getByText('No decks match').count()) === 0,
    {},
  );
  check('the URL carries no query', new URL(page.url()).search === '', { url: page.url() });

  await input.focus();
  const outline = await input.evaluate(
    (element) => element.ownerDocument.defaultView.getComputedStyle(element).outlineStyle,
  );
  check('the focused input shows an outline', outline !== 'none', { outline });

  check('no console errors, warnings or CSP violations', problems.length === 0, { problems });
} finally {
  await browser.close();
}

const failures = checks.filter((entry) => !entry.pass);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const file = join(evidenceDir, `${stamp}-search-${width}.json`);
writeFileSync(file, JSON.stringify({ feature: 'search', base, width, checks }, null, 2));
console.log(
  `${failures.length === 0 ? 'PASS' : 'FAIL'} search@${width}: ${checks.length - failures.length}/${checks.length} checks, evidence ${file}`,
);
for (const failure of failures) {
  console.log(`  FAILED ${failure.name} ${JSON.stringify(failure.observed)}`);
}
process.exit(failures.length === 0 ? 0 : 1);
