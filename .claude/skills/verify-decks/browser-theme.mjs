#!/usr/bin/env node
// Drives the colour theme in a real Chrome (playwright-core, channel `chrome`) against a running instance.
// Checks dark and light emulation, the first paint, the toggle, storage, and console and CSP violations.
// Usage: node .claude/skills/verify-decks/browser-theme.mjs [--base <url>]
// Writes .verify/evidence/<stamp>-browser-theme.json; exit code 0 only when every check passed.
import './help.mjs';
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

// The body background is `--bg` in src/styles.css.
const DARK_BG = 'rgb(42, 45, 50)';
const LIGHT_BG = 'oklch(0.962 0.01 90)';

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

const menuButton = (page) => page.getByRole('button', { name: 'Theme' });
const firstPaint = async (page) => {
  await page.waitForFunction(() => window.__firstPaint !== undefined);
  return page.evaluate(() => window.__firstPaint);
};
const state = (page) =>
  page.evaluate(() => ({
    background: window.getComputedStyle(document.body).backgroundColor,
    stored: window.localStorage.getItem('theme'),
    dataTheme: document.documentElement.dataset.theme ?? null,
  }));
const menuCount = (page) => page.getByRole('menu', { name: 'Theme' }).count();

// Waits for the menu to close; a menu that stays open is left to the check that follows, not thrown.
const gone = (page) =>
  page
    .getByRole('menu', { name: 'Theme' })
    .waitFor({ state: 'detached', timeout: 3000 })
    .then(
      () => true,
      () => false,
    );

// Opens the menu, clicks one setting and waits until the menu is gone.
const choose = async (page, name) => {
  await menuButton(page).click();
  await page.getByRole('menuitemradio', { name }).click();
  await gone(page);
};
// Opens the menu, reads the settings and the checked ones, and closes it with Escape.
const readMenu = async (page) => {
  await menuButton(page).click();
  const items = page.getByRole('menuitemradio');
  await items.first().waitFor();
  const read = await items.evaluateAll((elements) => ({
    all: elements.map((element) => element.textContent.trim()),
    checked: elements
      .filter((element) => element.getAttribute('aria-checked') === 'true')
      .map((element) => element.textContent.trim()),
    focused: document.activeElement?.textContent.trim(),
  }));
  await page.keyboard.press('Escape');
  await gone(page);
  return read;
};
const checkMenu = async (page, label, expected) => {
  const menu = await readMenu(page);
  check(
    `${label}: the menu lists System, Light, Dark with only ${expected} checked and focused`,
    menu.all.join() === 'System,Light,Dark' &&
      menu.checked.join() === expected &&
      menu.focused === expected,
    menu,
  );
};

try {
  for (const [scheme, background] of [
    ['dark', DARK_BG],
    ['light', LIGHT_BG],
  ]) {
    const { context, page } = await open(scheme);
    await page.goto(`${base}/`);
    const paint = await firstPaint(page);
    check(
      `${scheme} OS, empty storage: first paint is ${scheme}`,
      paint.background === background,
      paint,
    );
    await checkMenu(page, `${scheme} OS, empty storage`, 'System');
    const after = await state(page);
    check(`${scheme} OS, empty storage: nothing is stored`, after.stored === null, after);
    await context.close();
  }

  const { context, page } = await open('dark');
  await page.goto(`${base}/`);
  await choose(page, 'Light');
  let now = await state(page);
  check(
    'Light in a dark OS switches to light and stores it',
    now.background === LIGHT_BG && now.stored === 'light' && now.dataTheme === 'light',
    now,
  );
  await checkMenu(page, 'after choosing Light', 'Light');

  await page.reload();
  const reloaded = await firstPaint(page);
  check(
    'reload keeps light although the OS is dark (first paint)',
    reloaded.background === LIGHT_BG && reloaded.dataTheme === 'light',
    reloaded,
  );
  await checkMenu(page, 'after a reload with stored light', 'Light');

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
    await choose(page, 'Dark');
    now = await state(page);
    check(
      `${label}: Dark switches to dark and stores it`,
      now.background === DARK_BG && now.stored === 'dark',
      now,
    );
    await choose(page, 'Light');
    if (label === 'PDF deck page') {
      const indicator = page.locator('.page-indicator');
      await indicator.filter({ hasText: /^\s*1 \// }).waitFor();
      await menuButton(page).click();
      await page.getByRole('menuitemradio', { name: 'Light' }).waitFor();
      for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowDown']) {
        await page.keyboard.press(key);
      }
      await page.waitForTimeout(300);
      const text = (await indicator.textContent()).trim();
      await page.keyboard.press('Escape');
      await gone(page);
      check(`${label}: arrow keys in the menu do not turn the slide`, text.startsWith('1 /'), {
        indicator: text,
      });
    }
    if (label === 'Google Slides deck page') {
      await menuButton(page).click();
      await page.getByRole('menuitemradio', { name: 'Light' }).waitFor();
      await page.locator('iframe').first().click();
      check(
        `${label}: a click inside the slide iframe closes the menu`,
        (await gone(page)) && (await menuCount(page)) === 0,
        { menus: await menuCount(page) },
      );
    }
  }

  await page.goto(`${base}/`);
  const light = await firstPaint(page);
  now = await state(page);
  check(
    'the choice made on a deck page shows on the list (first paint)',
    light.background === LIGHT_BG && now.stored === 'light',
    { ...light, stored: now.stored },
  );

  await menuButton(page).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitemradio', { name: 'Light' }).waitFor();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await gone(page);
  now = await state(page);
  const focusOnButton = await menuButton(page).evaluate(
    (element) => element === document.activeElement,
  );
  check(
    'keyboard: Enter opens, ArrowDown moves from Light to Dark, Enter selects and the focus returns to the button',
    now.stored === 'dark' && now.background === DARK_BG && focusOnButton,
    { ...now, focusOnButton },
  );

  await menuButton(page).click();
  await page.getByRole('menuitemradio', { name: 'Dark' }).waitFor();
  // The main area has rounded corners, so click its top edge midway.
  const mainBox = await page.locator('main').boundingBox();
  await page.locator('main').click({ position: { x: mainBox.width / 2, y: 5 } });
  await gone(page);
  now = await state(page);
  check(
    'a click outside closes the menu without changing the setting',
    (await menuCount(page)) === 0 && now.stored === 'dark',
    now,
  );

  for (const [key, expected] of [
    // The first deck card follows the header actions; a link has no label, so its tag name is read.
    ['Tab', 'A'],
    ['Shift+Tab', 'Feed'],
  ]) {
    await menuButton(page).click();
    await page.getByRole('menuitemradio', { name: 'Dark' }).waitFor();
    await page.keyboard.press(key);
    const closed = await gone(page);
    const focus = await page.evaluate(() => {
      const element = document.activeElement;
      return (
        element?.getAttribute('aria-label') ??
        element?.labels?.[0]?.textContent.trim() ??
        element?.tagName ??
        null
      );
    });
    check(
      `${key} from the open menu closes it and moves the focus to "${expected}"`,
      closed && focus === expected,
      { closed, focus },
    );
  }

  await menuButton(page).click();
  await page.getByRole('menuitemradio', { name: 'Dark' }).waitFor();
  await page.locator('a.deck-card').first().focus();
  check('focus moving outside closes the menu', await gone(page), {
    menus: await menuCount(page),
  });
  // A menu left open by a failure above must not derail the steps below.
  await page.goto(`${base}/`);

  await page.emulateMedia({ colorScheme: 'light' });
  await choose(page, 'System');
  now = await state(page);
  check(
    'System after Dark in a light OS follows the OS again and removes the stored choice',
    now.background === LIGHT_BG && now.stored === null && now.dataTheme === null,
    now,
  );
  await page.emulateMedia({ colorScheme: 'dark' });
  now = await state(page);
  check('System follows a live OS change to dark', now.background === DARK_BG, now);
  await page.reload();
  const system = await firstPaint(page);
  check(
    'reload with System in a dark OS paints dark first',
    system.background === DARK_BG && system.dataTheme === null,
    system,
  );
  await checkMenu(page, 'after choosing System', 'System');

  await page.setViewportSize({ width: 375, height: 700 });
  await menuButton(page).click();
  const box = await page.getByRole('menu', { name: 'Theme' }).boundingBox();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  check(
    'at width 375 the open menu stays inside the viewport without horizontal scroll',
    box !== null && box.x >= 0 && box.x + box.width <= 375 && !overflow,
    { box, overflow },
  );
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1280, height: 800 });

  const violations = await page.evaluate(() => window.__csp);
  check('no CSP violation on the list page', violations.length === 0, { violations });

  await choose(page, 'Light');
  const missing = await page.goto(`${base}/no-such-page-zzzzzzzz`);
  const notFound = await firstPaint(page);
  check(
    'unknown URL (404 page): stored light wins in a dark OS at first paint',
    missing.status() === 404 && notFound.background === LIGHT_BG && notFound.dataTheme === 'light',
    { status: missing.status(), ...notFound },
  );
  await choose(page, 'Dark');
  now = await state(page);
  check(
    'unknown URL (404 page): Dark switches to dark and stores it',
    now.background === DARK_BG && now.stored === 'dark',
    now,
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
