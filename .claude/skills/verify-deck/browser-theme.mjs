#!/usr/bin/env node
// Drives the colour theme in a real Chrome (playwright-core, channel `chrome`) against a running instance.
// Usage: node .claude/skills/verify-deck/browser-theme.mjs [--base <url>]
// Writes .verify/evidence/<stamp>-browser-theme.json; exit code 0 only when every check passed.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const root = resolve(import.meta.dirname, '../../..');
const evidenceDir = join(root, '.verify', 'evidence');
const args = process.argv.slice(2);
const baseOption = args.includes('--base') ? args[args.indexOf('--base') + 1] : undefined;
const base = (
  baseOption ?? JSON.parse(readFileSync(join(root, '.verify/instance.json'), 'utf8')).url
).replace(/\/$/, '');

const DARK_BG = 'rgb(15, 15, 18)';
const LIGHT_BG = 'rgb(250, 250, 250)';

const checks = [];
const check = (name, pass, observed) => checks.push({ name, pass, observed });

// Runs before any page script: records the body background at first paint and every CSP violation.
const probe = () => {
  window.__csp = [];
  document.addEventListener('securitypolicyviolation', (event) => {
    window.__csp.push(`${event.violatedDirective} ${event.blockedURI}`);
  });
  new window.PerformanceObserver((list, observer) => {
    if (list.getEntriesByName('first-paint').length === 0) {
      return;
    }
    window.__firstPaint = {
      background: window.getComputedStyle(document.body).backgroundColor,
      dataTheme: document.documentElement.dataset.theme ?? null,
    };
    observer.disconnect();
  }).observe({ type: 'paint', buffered: true });
};

const browser = await chromium.launch({ channel: 'chrome' });
const problems = [];

async function open(colorScheme) {
  const context = await browser.newContext({ colorScheme, viewport: { width: 1280, height: 800 } });
  await context.addInitScript(probe);
  const page = await context.newPage();
  page.on('console', (message) => {
    const text = message.text();
    // The Google Slides embed is third-party and logs its own noise; judge only the site's own messages.
    const url = message.location().url;
    if (url && !url.startsWith(base)) {
      return;
    }
    // Chrome logs the 404 status of the unknown-URL document itself; that is the page under test.
    if (url.endsWith('/no-such-page-zzzzzzzz') && /status of 404/.test(text)) {
      return;
    }
    if (message.type() === 'error' || message.type() === 'warning' || /hydrat|NG0\d+/i.test(text)) {
      problems.push(`[${colorScheme}] console ${message.type()}: ${text}`);
    }
  });
  page.on('pageerror', (error) => problems.push(`[${colorScheme}] pageerror: ${error.message}`));
  return { context, page };
}

const toggleOf = (page) => page.getByRole('button', { name: 'Dark mode' });
const firstPaint = async (page) => {
  await page.waitForFunction(() => window.__firstPaint !== undefined);
  return page.evaluate(() => window.__firstPaint);
};
const bodyBackground = (page) =>
  page.evaluate(() => window.getComputedStyle(document.body).backgroundColor);
const stored = (page) => page.evaluate(() => window.localStorage.getItem('theme'));

// The toggle shows the moon while light is effective and the sun while dark is effective, never both.
const visibleIcons = (page) =>
  page.evaluate(() =>
    ['moon', 'sun'].filter(
      (name) => document.querySelector(`.theme-toggle .icon-${name}`)?.getClientRects().length,
    ),
  );
const checkIcon = async (page, label, expected) => {
  const icons = await visibleIcons(page);
  check(`${label}: the toggle shows only the ${expected} icon`, icons.join() === expected, {
    icons,
  });
};

// Hydration finished once the toggle's pressed state reflects the effective theme.
// A toggle that never reaches the state is recorded as a failed check, not a crash.
const settled = (page, pressed) =>
  page
    .waitForFunction(
      ([expected]) =>
        document.querySelector('button.theme-toggle')?.getAttribute('aria-pressed') === expected,
      [String(pressed)],
      { timeout: 5000 },
    )
    .catch((error) => {
      check(`toggle reaches aria-pressed=${pressed}`, false, { error: error.message });
    });

try {
  for (const [scheme, background, pressed] of [
    ['dark', DARK_BG, true],
    ['light', LIGHT_BG, false],
  ]) {
    const { context, page } = await open(scheme);
    await page.goto(`${base}/`);
    const paint = await firstPaint(page);
    check(
      `${scheme} OS, empty storage: first paint is ${scheme}`,
      paint.background === background,
      paint,
    );
    await settled(page, pressed);
    await checkIcon(page, `${scheme} OS, empty storage`, pressed ? 'sun' : 'moon');
    check(
      `${scheme} OS, empty storage: toggle reads aria-pressed=${pressed} and nothing is stored`,
      (await stored(page)) === null,
      {
        stored: await stored(page),
      },
    );
    await context.close();
  }

  const { context, page } = await open('dark');
  await page.goto(`${base}/`);
  await settled(page, true);
  await toggleOf(page).click();
  await settled(page, false);
  check('click in a dark OS switches to light', (await bodyBackground(page)) === LIGHT_BG, {
    background: await bodyBackground(page),
  });
  await checkIcon(page, 'after a click in a dark OS', 'moon');
  check('click stores the choice under `theme`', (await stored(page)) === 'light', {
    stored: await stored(page),
  });

  await page.reload();
  const reloaded = await firstPaint(page);
  check(
    'reload keeps light although the OS is dark (first paint)',
    reloaded.background === LIGHT_BG && reloaded.dataTheme === 'light',
    reloaded,
  );
  await checkIcon(page, 'after a reload with stored light in a dark OS, before hydration', 'moon');
  await settled(page, false);

  const decks = await page
    .locator('a.deck-card')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  const pdfThumbnail = await page
    .locator('a.deck-card:has(img[src^="/pdf/"])')
    .first()
    .getAttribute('href');
  for (const [label, path] of [
    ['Google Slides deck page', decks[0]],
    ['PDF deck page', pdfThumbnail],
  ]) {
    await page.goto(`${base}${path}`);
    const paint = await firstPaint(page);
    check(
      `${label}: stored light wins in a dark OS at first paint`,
      paint.background === LIGHT_BG,
      paint,
    );
    await settled(page, false);
    await toggleOf(page).click();
    await settled(page, true);
    await checkIcon(page, `${label} switched to dark`, 'sun');
    check(
      `${label}: toggle switches to dark and stores it`,
      (await bodyBackground(page)) === DARK_BG && (await stored(page)) === 'dark',
      {
        background: await bodyBackground(page),
        stored: await stored(page),
      },
    );
    await toggleOf(page).click();
    await settled(page, false);
  }

  await page.goto(`${base}/`);
  const light = await firstPaint(page);
  check(
    'the choice made on a deck page shows on the list (first paint)',
    light.background === LIGHT_BG && (await stored(page)) === 'light',
    light,
  );
  const violations = await page.evaluate(() => window.__csp);
  check('no CSP violation on the list page', violations.length === 0, { violations });

  const missing = await page.goto(`${base}/no-such-page-zzzzzzzz`);
  const notFound = await firstPaint(page);
  check(
    'unknown URL (404 page): stored light wins in a dark OS at first paint',
    missing.status() === 404 && notFound.background === LIGHT_BG && notFound.dataTheme === 'light',
    { status: missing.status(), ...notFound },
  );
  await settled(page, false);
  await toggleOf(page).click();
  await settled(page, true);
  check(
    'unknown URL (404 page): toggle switches to dark and stores it',
    (await bodyBackground(page)) === DARK_BG && (await stored(page)) === 'dark',
    { background: await bodyBackground(page), stored: await stored(page) },
  );
  const missingViolations = await page.evaluate(() => window.__csp);
  check('no CSP violation on the 404 page', missingViolations.length === 0, {
    violations: missingViolations,
  });
  await context.close();
} finally {
  await browser.close();
}

check('no console error or warning, hydration message or page error', problems.length === 0, {
  problems,
});

mkdirSync(evidenceDir, { recursive: true });
const file = join(
  evidenceDir,
  `${new Date().toISOString().replace(/[:.]/g, '-')}-browser-theme.json`,
);
writeFileSync(file, JSON.stringify({ feature: 'theme', base, checks }, null, 2));
const failures = checks.filter((entry) => !entry.pass);
console.log(
  `${failures.length === 0 ? 'PASS' : 'FAIL'} browser-theme: ${checks.length - failures.length}/${checks.length} checks, evidence ${file}`,
);
for (const failure of failures) {
  console.log(`  FAILED ${failure.name} ${JSON.stringify(failure.observed)}`);
}
process.exit(failures.length === 0 ? 0 : 1);
