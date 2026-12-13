#!/usr/bin/env node
// Runs axe-core in a real Chrome (playwright-core, channel `chrome`) on the list, a Google Slides deck, a PDF deck
// and the not-found page, at 1280px light and 375px dark. On the deck pages it also runs with the theme menu open
// and with the share menu open, with and without navigator.share (5 and 4 items).
// Usage: node .claude/skills/verify-decks/browser-axe.mjs [--base <url>]
// Writes .verify/evidence/<stamp>-browser-axe.json; exit code 0 only when no run has a violation.
// Site events are blocked, so a run stores no page_view and may target the live site.
// The Google Slides iframe's own content is not audited.
import './help.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const root = resolve(import.meta.dirname, '../../..');
const evidenceDir = join(root, '.verify', 'evidence');
const args = process.argv.slice(2);
const option = (name) =>
  args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined;
const base = (
  option('base') ?? JSON.parse(readFileSync(join(root, '.verify/instance.json'), 'utf8')).url
).replace(/\/$/, '');
const axeSource = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
);

const views = [
  { width: 1280, height: 800, colorScheme: 'light' },
  { width: 375, height: 740, colorScheme: 'dark' },
];

// Before any page script: stubs navigator.share or removes it.
const setShare = (withShare) => {
  Object.defineProperty(window.Navigator.prototype, 'share', {
    configurable: true,
    value: withShare ? () => Promise.resolve() : undefined,
  });
};

const browser = await chromium.launch({ channel: 'chrome' });
const runs = [];

async function open(view, path, withShare) {
  const context = await browser.newContext({
    viewport: { width: view.width, height: view.height },
    colorScheme: view.colorScheme,
  });
  await context.route('**/api/events', (route) => route.abort());
  await context.addInitScript(setShare, withShare);
  const page = await context.newPage();
  await page.goto(`${base}${path}`, { waitUntil: 'networkidle' });
  return { context, page };
}

async function audit(page, view, path, state) {
  // The site's CSP blocks an injected script tag; evaluating through the debugger is not subject to it.
  await page.evaluate(axeSource);
  // Cross-origin embeds (Google Slides) are outside the site's control and outside this run.
  const result = await page.evaluate(() => window.axe.run(document, { iframes: false }));
  runs.push({
    path,
    state,
    width: view.width,
    colorScheme: view.colorScheme,
    passes: result.passes.length,
    violations: result.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      targets: violation.nodes.map((node) => node.target.join(' ')),
    })),
  });
}

async function openMenu(page, menuName) {
  const button = page.getByRole('button', { name: menuName, exact: true });
  // Opened from the keyboard: a click that first scrolls can land in the Google Slides iframe, which closes the menu.
  await button.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menu', { name: menuName }).locator('[role^="menuitem"]').first().waitFor();
  // The menu fades in; axe measures contrast, so wait for the fade to end.
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished)),
  );
}

const list = await open(views[0], '/', true);
// A Google Slides deck is a card without a PDF thumbnail; the first card may be a PDF deck.
const slidesCards = list.page.locator('a.deck-card:not(:has(img[src^="/pdf/"]))');
const pdfCards = list.page.locator('a.deck-card:has(img[src^="/pdf/"])');
const kinds = { 'Google Slides': await slidesCards.count(), PDF: await pdfCards.count() };
if (kinds['Google Slides'] === 0 || kinds.PDF === 0) {
  throw new Error(`The list needs a Google Slides deck and a PDF deck: ${JSON.stringify(kinds)}`);
}
const slidesPath = await slidesCards.first().getAttribute('href');
const pdfPath = await pdfCards.first().getAttribute('href');
await list.context.close();

for (const view of views) {
  for (const path of ['/', '/no-such-deck-for-axe']) {
    const { context, page } = await open(view, path, true);
    await audit(page, view, path, 'at rest');
    await context.close();
  }
  for (const path of [slidesPath, pdfPath]) {
    for (const withShare of [true, false]) {
      const { context, page } = await open(view, path, withShare);
      if (withShare) {
        await audit(page, view, path, 'at rest');
        await openMenu(page, 'Theme');
        await audit(page, view, path, 'theme menu open');
        await page.keyboard.press('Escape');
        await page.getByRole('menu').waitFor({ state: 'detached' });
      }
      await openMenu(page, 'Share');
      const items = await page.locator('[role^="menuitem"]').count();
      await audit(page, view, path, `share menu open, ${items} items`);
      await context.close();
    }
  }
}
await browser.close();

mkdirSync(evidenceDir, { recursive: true });
const file = join(
  evidenceDir,
  `${new Date().toISOString().replace(/[:.]/g, '-')}-browser-axe.json`,
);
writeFileSync(file, JSON.stringify({ feature: 'axe', base, runs }, null, 2));
const failed = runs.filter((run) => run.violations.length > 0);
for (const run of failed) {
  console.log(
    `FAIL ${run.path} [${run.width} ${run.colorScheme}, ${run.state}]: ${run.violations.map((violation) => violation.id).join(', ')}`,
  );
}
console.log(
  `${failed.length === 0 ? 'PASS' : 'FAIL'} browser-axe: ${runs.length - failed.length}/${runs.length} runs without violations, evidence ${file}`,
);
process.exit(failed.length === 0 ? 0 : 1);
