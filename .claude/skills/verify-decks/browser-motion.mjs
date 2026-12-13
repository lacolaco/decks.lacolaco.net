#!/usr/bin/env node
// Drives navigation, presses and the theme menu in Chrome and checks which animations run.
// Checks the thumbnail and viewer morph in both directions, scroll restoration, press feedback, the menu animation
// and reduced motion.
// Usage: node .claude/skills/verify-decks/browser-motion.mjs [--base <url>]
// Do not run it against the live site: each visit stores page_view events.
import './help.mjs';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const root = resolve(import.meta.dirname, '../../..');
const evidenceDir = join(root, '.verify', 'evidence');
const statePath = join(root, '.verify', 'instance.json');

const args = process.argv.slice(2);
const baseIndex = args.indexOf('--base');
const base = (
  baseIndex !== -1
    ? args[baseIndex + 1]
    : existsSync(statePath)
      ? JSON.parse(readFileSync(statePath, 'utf8')).url
      : ''
).replace(/\/$/, '');
if (!base) {
  throw new Error('No instance: run `launch` first or pass --base <url>.');
}
mkdirSync(evidenceDir, { recursive: true });

const checks = [];
const check = (name, pass, observed) => checks.push({ name, pass, observed });

const browser = await chromium.launch({ channel: 'chrome' });

async function open(reducedMotion) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    reducedMotion,
  });
  // The published Google Slides embed throws its own uncaught errors, which reach `pageerror` without a source.
  // The morph moves the viewer's frame, not the embed's content, so the embed is served blank.
  await context.route(/^https:\/\/docs\.google\.com\//, (route) =>
    route.fulfill({ contentType: 'text/html', body: '' }),
  );
  const page = await context.newPage();
  const problems = [];
  page.on('console', (message) => {
    // The Google Slides embed logs its own warnings; only this site's messages count.
    const own = message.location().url.startsWith(base) || message.text().startsWith('CSP');
    if (own && ['error', 'warning'].includes(message.type())) {
      problems.push(`console ${message.type()}: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) =>
      console.error(`CSP violation: ${event.violatedDirective} ${event.blockedURI}`),
    );
  });
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  return { context, page, problems };
}

// Runs `action` in the page and records every view-transition pseudo-element that animates until the path changes
// and the transition ends, plus where the morphing element starts and ends.
async function navigateAndRecord(page, action) {
  return page.evaluate(async (act) => {
    const seen = new Set();
    let scrollWhileAnimating = null;
    const spills = new Set();
    const startPath = window.location.pathname;
    if (act.kind === 'card') {
      document.querySelectorAll('a.deck-card')[act.index].click();
    } else if (act.kind === 'back') {
      window.history.back();
    } else {
      document.querySelector('a.site-title-link').click();
    }
    const started = window.performance.now();
    let idleFrames = 0;
    while (window.performance.now() - started < 3000 && idleFrames < 10) {
      const running = document
        .getAnimations()
        .filter((animation) => animation.effect?.pseudoElement?.startsWith('::view-transition'));
      for (const animation of running) {
        seen.add(animation.effect.pseudoElement);
      }
      if (running.some((animation) => animation.effect.pseudoElement.includes('deck-media'))) {
        // Bottom edge of the moving box and of the two images painted in it; an image below the box spills.
        const root = document.documentElement;
        const bottom = (pseudo) => {
          const style = window.getComputedStyle(root, pseudo);
          return { height: parseFloat(style.height), overflow: style.overflow };
        };
        const group = bottom('::view-transition-group(deck-media)');
        for (const pseudo of [
          '::view-transition-old(deck-media)',
          '::view-transition-new(deck-media)',
        ]) {
          const image = bottom(pseudo);
          if (image.overflow !== 'clip' || image.height > group.height + 0.5) {
            spills.add(`${pseudo} ${image.overflow} ${image.height}>${group.height}`);
          }
        }
      }
      if (running.length > 0 && scrollWhileAnimating === null) {
        scrollWhileAnimating = window.scrollY;
      }
      idleFrames =
        window.location.pathname !== startPath && running.length === 0 ? idleFrames + 1 : 0;
      await new Promise((done) => window.requestAnimationFrame(done));
    }
    const named = [...document.querySelectorAll('.thumbnail-frame')].filter(
      (frame) => frame.style.viewTransitionName !== '',
    ).length;
    return {
      path: window.location.pathname,
      seen: [...seen].sort(),
      namedAfter: named,
      scrollY: window.scrollY,
      scrollWhileAnimating,
      spills: [...spills],
    };
  }, action);
}

const MORPH = [
  '::view-transition-group(deck-media)',
  '::view-transition-new(deck-media)',
  '::view-transition-old(deck-media)',
];
// A morph also keeps both images clipped to the moving box.
const morphs = (result) =>
  MORPH.every((name) => result.seen.includes(name)) && result.spills.length === 0;

{
  const { context, page, problems } = await open('no-preference');

  const toDeck = await navigateAndRecord(page, { kind: 'card', index: 0 });
  check('list to deck: thumbnail morphs into the viewer', morphs(toDeck), toDeck);
  check(
    'list to deck: page cross-fades',
    toDeck.seen.includes('::view-transition-old(root)'),
    toDeck.seen,
  );

  const backByHistory = await navigateAndRecord(page, { kind: 'back' });
  check(
    'deck to list (history back): viewer morphs into the thumbnail',
    morphs(backByHistory),
    backByHistory,
  );
  check(
    'name is cleared after the transition',
    backByHistory.namedAfter === 0,
    backByHistory.namedAfter,
  );

  await navigateAndRecord(page, { kind: 'card', index: 2 });
  const backByTitle = await navigateAndRecord(page, { kind: 'title' });
  check(
    'deck to list (site title): viewer morphs into the thumbnail',
    morphs(backByTitle),
    backByTitle,
  );

  // A card far down the list: after going back the list must show that card again, or the morph ends off screen.
  const cardIndex = 30;
  await page.locator('a.deck-card').nth(cardIndex).scrollIntoViewIfNeeded();
  const href = await page.locator('a.deck-card').nth(cardIndex).getAttribute('href');
  const scrolledBefore = await page.evaluate(() => window.scrollY);
  const deep = await navigateAndRecord(page, { kind: 'card', index: cardIndex });
  check('scrolled list to deck: morph runs', morphs(deep) && deep.path === href, deep);
  const deepBack = await navigateAndRecord(page, { kind: 'back' });
  const visible = await page.evaluate((h) => {
    const rect = document.querySelector(`a.deck-card[href="${h}"]`).getBoundingClientRect();
    return rect.top < window.innerHeight && rect.bottom > 0;
  }, href);
  check(
    'scrolled deck to list: scroll is restored before the animation starts',
    deepBack.scrollWhileAnimating === scrolledBefore,
    { scrollWhileAnimating: deepBack.scrollWhileAnimating, scrolledBefore },
  );
  check(
    'scrolled deck to list: morph runs and the card is on screen',
    morphs(deepBack) && visible,
    {
      ...deepBack,
      scrolledBefore,
      visible,
    },
  );

  // Same deep card, back by the site title link: a link navigation starts at the top, so the list must scroll
  // to the card before the animation starts.
  await navigateAndRecord(page, { kind: 'card', index: cardIndex });
  const deepTitle = await navigateAndRecord(page, { kind: 'title' });
  const deepTitleRect = await page.evaluate((h) => {
    const rect = document.querySelector(`a.deck-card[href="${h}"]`).getBoundingClientRect();
    return {
      top: rect.top,
      bottom: rect.bottom,
      height: window.innerHeight,
      scrollY: window.scrollY,
    };
  }, href);
  check(
    'scrolled deck to list (site title): the card is on screen while the viewer morphs into it',
    morphs(deepTitle) &&
      deepTitleRect.top >= 0 &&
      deepTitleRect.bottom <= deepTitleRect.height &&
      deepTitle.scrollWhileAnimating === deepTitleRect.scrollY,
    { ...deepTitle, deepTitleRect },
  );

  // Direct visit of a deck page, then the site title: the list renders fresh and still morphs.
  await page.goto(`${base}${href}`, { waitUntil: 'networkidle' });
  const fromDirect = await navigateAndRecord(page, { kind: 'title' });
  check(
    'direct deck visit to list: viewer morphs into the thumbnail',
    morphs(fromDirect),
    fromDirect,
  );

  // Press feedback.
  await page.evaluate(() => window.scrollTo(0, 0));
  const button = page.locator('.theme-button');
  const box = await button.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(200);
  const pressed = await button.evaluate((element) => window.getComputedStyle(element).transform);
  await page.mouse.up();
  check('pressed control shrinks', pressed === 'matrix(0.94, 0, 0, 0.94, 0, 0)', pressed);
  const menuAnimation = await page
    .locator('.theme-options')
    .evaluate((element) => element.getAnimations().length);
  check('theme menu animates in', menuAnimation === 1, menuAnimation);
  await page.keyboard.press('Escape');

  const card = page.locator('a.deck-card').first();
  const cardBox = await card.boundingBox();
  await page.mouse.move(cardBox.x + 20, cardBox.y + 20);
  await page.mouse.down();
  await page.waitForTimeout(200);
  const cardPressed = await card.evaluate((element) => window.getComputedStyle(element).boxShadow);
  await page.mouse.move(0, 0);
  await page.mouse.up();
  check('pressed card sinks into the surface', cardPressed.includes('inset'), cardPressed);

  check('no console error, warning or CSP violation', problems.length === 0, problems);
  await context.close();
}

{
  const { context, page, problems } = await open('reduce');
  const toDeck = await navigateAndRecord(page, { kind: 'card', index: 0 });
  check('reduced motion: navigation reaches the deck', toDeck.path !== '/', toDeck.path);
  check('reduced motion: no transition animation', toDeck.seen.length === 0, toDeck.seen);
  const back = await navigateAndRecord(page, { kind: 'back' });
  check(
    'reduced motion: no transition animation on the way back',
    back.seen.length === 0,
    back.seen,
  );

  const button = page.locator('.theme-button');
  const box = await button.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  const pressed = await button.evaluate((element) => window.getComputedStyle(element).transform);
  await page.mouse.up();
  check('reduced motion: pressed control keeps its size', pressed === 'none', pressed);
  const menuAnimation = await page
    .locator('.theme-options')
    .evaluate((element) => element.getAnimations().length);
  check('reduced motion: theme menu does not animate', menuAnimation === 0, menuAnimation);
  check(
    'reduced motion: no console error, warning or CSP violation',
    problems.length === 0,
    problems,
  );
  await context.close();
}

await browser.close();

const failed = checks.filter((entry) => !entry.pass);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const evidencePath = join(evidenceDir, `${stamp}-browser-motion.json`);
writeFileSync(evidencePath, JSON.stringify({ base, checks }, null, 2));
for (const entry of failed) {
  console.log(`FAIL ${entry.name}: ${JSON.stringify(entry.observed)}`);
}
console.log(
  `${failed.length === 0 ? 'PASS' : 'FAIL'} browser-motion: ${checks.length - failed.length}/${checks.length} checks, evidence ${evidencePath}`,
);
process.exit(failed.length === 0 ? 0 : 1);
