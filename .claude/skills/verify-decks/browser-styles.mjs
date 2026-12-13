#!/usr/bin/env node
// Snapshots the computed style of every element in a real Chrome (playwright-core, channel `chrome`),
// so a styling refactor can prove that nothing a visitor sees changed.
// Usage:
//   node .claude/skills/verify-decks/browser-styles.mjs --out <file> [--base <url>]
//   node .claude/skills/verify-decks/browser-styles.mjs --compare <baseline file> [--base <url>]
// `--compare` exits 0 only when every element in every state has the same computed style as the baseline.
// Elements are keyed by their position in the DOM, so class renames do not count as a difference.
// Custom properties are skipped, so adding or renaming a token does not count; the values they produce do.
import './help.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const root = resolve(import.meta.dirname, '../../..');
const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const base = (
  option('--base') ?? JSON.parse(readFileSync(join(root, '.verify/instance.json'), 'utf8')).url
).replace(/\/$/, '');
const outFile = option('--out');
const baselineFile = option('--compare');
if (!outFile === !baselineFile) {
  console.error('Pass exactly one of --out <file> or --compare <baseline file>.');
  process.exit(2);
}

const PAGES = [
  { name: 'list', path: '/' },
  { name: 'slides-deck', path: '/why-write-tests-mh6w7ey1' },
  { name: 'pdf-deck', path: '/angular-in-2018-summer-7nkhahcs' },
  { name: 'not-found', path: '/no-such-page-zzzzzzzz' },
];
const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 390, height: 844 },
];
const SCHEMES = ['light', 'dark'];

// The third-party embed and the PDF canvas pixels are outside the site's styles; their boxes are still measured.
const collect = () => {
  const snapshot = {};
  const walk = (element, key) => {
    const style = window.getComputedStyle(element);
    const values = {};
    for (const property of style) {
      if (property.startsWith('--')) {
        continue;
      }
      values[property] = style.getPropertyValue(property);
    }
    snapshot[key] = values;
    [...element.children].forEach((child, index) => {
      walk(child, `${key}>${child.tagName.toLowerCase()}[${index}]`);
    });
  };
  walk(document.documentElement, 'html');
  return snapshot;
};

const browser = await chromium.launch({ channel: 'chrome' });
const states = {};

for (const scheme of SCHEMES) {
  for (const viewport of VIEWPORTS) {
    const context = await browser.newContext({
      colorScheme: scheme,
      viewport: { width: viewport.width, height: viewport.height },
    });
    const page = await context.newPage();
    for (const target of PAGES) {
      const prefix = `${target.name}/${scheme}/${viewport.name}`;
      await page.goto(base + target.path, { waitUntil: 'networkidle' });
      await page.mouse.move(0, 0);
      if (target.name !== 'not-found' && (await page.locator('decks-not-found').count()) > 0) {
        throw new Error(`${target.path} rendered the not-found page; update PAGES.`);
      }
      if (target.name === 'pdf-deck') {
        await page.locator('.page-indicator', { hasText: /1\s*\/\s*\d+/ }).waitFor();
      }
      states[`${prefix}/rest`] = await page.evaluate(collect);

      await page.getByRole('link', { name: 'Feed' }).hover();
      states[`${prefix}/hover-header-link`] = await page.evaluate(collect);

      await page.getByRole('button', { name: 'Theme' }).click();
      await page.getByRole('menuitemradio', { name: 'Dark' }).hover();
      states[`${prefix}/theme-menu-open`] = await page.evaluate(collect);
      await page.keyboard.press('Escape');

      if (target.name === 'list') {
        await page.locator('.deck-card').first().hover();
        // The card transition lasts 150ms; measure the settled state.
        await page.waitForTimeout(400);
        states[`${prefix}/hover-card`] = await page.evaluate(collect);
        await page.getByRole('button', { name: 'Search decks' }).click();
        await page.getByRole('searchbox').waitFor();
        states[`${prefix}/focus-search`] = await page.evaluate(collect);
        await page.keyboard.press('Escape');
      }
      if (target.name === 'pdf-deck') {
        await page.getByRole('button', { name: 'Next slide' }).hover();
        await page.waitForTimeout(400);
        states[`${prefix}/hover-next`] = await page.evaluate(collect);
        await page.getByRole('button', { name: 'Next slide' }).focus();
        await page.keyboard.press('Tab');
        states[`${prefix}/focus-after-next`] = await page.evaluate(collect);
      }
    }
    await context.close();
  }
}
await browser.close();

const elementCount = Object.values(states).reduce(
  (sum, state) => sum + Object.keys(state).length,
  0,
);

if (outFile) {
  writeFileSync(outFile, JSON.stringify(states));
  console.log(
    JSON.stringify({
      written: outFile,
      states: Object.keys(states).length,
      elements: elementCount,
    }),
  );
  process.exit(0);
}

const baseline = JSON.parse(readFileSync(baselineFile, 'utf8'));
const differences = [];
for (const name of new Set([...Object.keys(baseline), ...Object.keys(states)])) {
  const before = baseline[name];
  const after = states[name];
  if (!before || !after) {
    differences.push({
      state: name,
      problem: before ? 'state missing now' : 'state missing in baseline',
    });
    continue;
  }
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (!before[key] || !after[key]) {
      differences.push({
        state: name,
        element: key,
        problem: before[key] ? 'element removed' : 'element added',
      });
      continue;
    }
    for (const property of new Set([...Object.keys(before[key]), ...Object.keys(after[key])])) {
      if (before[key][property] !== after[key][property]) {
        differences.push({
          state: name,
          element: key,
          property,
          before: before[key][property],
          after: after[key][property],
        });
      }
    }
  }
}
console.log(
  JSON.stringify(
    {
      pass: differences.length === 0,
      states: Object.keys(states).length,
      elements: elementCount,
      differences: differences.length,
      first: differences.slice(0, 20),
    },
    null,
    2,
  ),
);
process.exit(differences.length === 0 ? 0 : 1);
