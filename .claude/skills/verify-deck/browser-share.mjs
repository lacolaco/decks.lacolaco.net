#!/usr/bin/env node
// Drives the share button of the deck page in a real Chrome (playwright-core, channel `chrome`) against a local instance.
// Usage: node .claude/skills/verify-deck/browser-share.mjs [--base <url>]
// Writes .verify/evidence/<stamp>-browser-share.json; exit code 0 only when every check passed.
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

const checks = [];
const check = (name, pass, observed) => checks.push({ name, pass, observed });
const problems = [];

// Before any page script: records every CSP violation, and either stubs navigator.share or removes it.
const probe = (withShare) => {
  window.__csp = [];
  window.__shared = [];
  document.addEventListener('securitypolicyviolation', (event) => {
    window.__csp.push(`${event.violatedDirective} ${event.blockedURI}`);
  });
  if (withShare) {
    Object.defineProperty(window.Navigator.prototype, 'share', {
      configurable: true,
      value: (data) => {
        window.__shared.push(data);
        return Promise.resolve();
      },
    });
  } else {
    Object.defineProperty(window.Navigator.prototype, 'share', {
      configurable: true,
      value: undefined,
    });
  }
};

const browser = await chromium.launch({ channel: 'chrome' });

async function open(width, height, withShare) {
  const context = await browser.newContext({ viewport: { width, height } });
  await context.addInitScript(probe, withShare);
  const page = await context.newPage();
  const tag = `[${width} ${withShare ? 'share' : 'no share'}]`;
  page.on('console', (message) => {
    const url = message.location().url;
    // The Google Slides embed is third-party and logs its own noise; judge only the site's own messages.
    if (url && !url.startsWith(base)) {
      return;
    }
    if (
      message.type() === 'error' ||
      message.type() === 'warning' ||
      /hydrat|NG0\d+/i.test(message.text())
    ) {
      problems.push(`${tag} console ${message.type()}: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => problems.push(`${tag} pageerror: ${error.message}`));
  return { context, page };
}

// Positions of the elements that must not move whether the button is shown or not.
const layout = (page) =>
  page.evaluate(() => {
    const rect = (selector) => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      return box && { x: box.x, y: box.y, width: box.width, height: box.height };
    };
    const title = rect('h1.deck-title');
    const date = rect('time.deck-date');
    return {
      title,
      date,
      titleToDate: date.y - (title.y + title.height),
      viewer: rect('.viewer-frame'),
      footer: rect('deck-site-footer'),
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    };
  });

// Right edge of the page content: what the header icons line up with on a full-bleed viewer.
const contentRight = (page) =>
  page.evaluate(() => {
    const container = document.querySelector('.deck-container');
    return (
      container.getBoundingClientRect().right -
      Number.parseFloat(window.getComputedStyle(container).paddingRight)
    );
  });

try {
  const { context: listContext, page: listPage } = await open(1280, 800, false);
  await listPage.goto(`${base}/`);
  const slidesPath = await listPage.locator('a.deck-card').first().getAttribute('href');
  const pdfPath = await listPage
    .locator('a.deck-card:has(img[src^="/pdf/"])')
    .first()
    .getAttribute('href');
  await listContext.close();

  for (const [width, height] of [
    [1280, 800],
    [375, 740],
  ]) {
    for (const [label, path] of [
      ['Google Slides deck', slidesPath],
      ['PDF deck', pdfPath],
    ]) {
      const where = `${label} at ${width}`;

      // Without the Web Share API: no button, and the reference layout.
      const bare = await open(width, height, false);
      await bare.page.goto(`${base}${path}`);
      await bare.page.locator('h1.deck-title').waitFor();
      await bare.page.waitForTimeout(500);
      const reference = await layout(bare.page);
      check(
        `${where}: without navigator.share there is no share button`,
        (await bare.page.getByRole('button', { name: 'Share' }).count()) === 0,
        {},
      );
      await bare.context.close();

      const { context, page } = await open(width, height, true);
      await page.goto(`${base}${path}`);
      const button = page.getByRole('button', { name: 'Share' });
      await button.waitFor();
      check(`${where}: the share button exists`, (await button.count()) === 1, {});

      const edge = await page.evaluate(() => ({
        // The right edge of the drawn stroke, not of the SVG box: the icon keeps a blank margin inside its box.
        glyph: (() => {
          const svg = document.querySelector('deck-share-button svg');
          const box = svg.getBoundingClientRect();
          const scale = box.width / svg.viewBox.baseVal.width;
          const half = parseFloat(window.getComputedStyle(svg).strokeWidth) / 2;
          const right = Math.max(
            ...[...svg.querySelectorAll('path')].map((path) => {
              const bounds = path.getBBox();
              return bounds.x + bounds.width;
            }),
          );
          return box.left + (right + half) * scale;
        })(),
        viewer: document.querySelector('.viewer-frame').getBoundingClientRect().right,
        headerGlyph: document.querySelector('deck-site-header .action-icon:last-of-type')
          ? [...document.querySelectorAll('deck-site-header .header-actions .action-icon')]
              .at(-1)
              .getBoundingClientRect().right
          : null,
      }));
      const content = await contentRight(page);
      // Desktop: the viewer's right edge; at 640px or less the viewer is full-bleed, so the page content's right edge.
      const expected = width <= 640 ? content : edge.viewer;
      check(
        `${where}: the icon's drawn right edge is on the ${width <= 640 ? 'content' : 'viewer'} edge within 1px`,
        Math.abs(edge.glyph - expected) <= 1,
        { ...edge, content, expected },
      );

      const shown = await layout(page);
      check(
        `${where}: title-to-date distance, title, date, viewer and footer positions equal those without the button`,
        JSON.stringify(shown) === JSON.stringify(reference) &&
          shown.scrollWidth <= shown.clientWidth,
        { reference, shown },
      );

      const box = await button.boundingBox();
      check(
        `${where}: the button sits on the title's first line, inside the viewport`,
        box.y >= shown.title.y - 36 &&
          box.y + box.height <= shown.date.y &&
          box.x + box.width <= width,
        { box, title: shown.title },
      );

      await button.focus();
      const outline = await button.evaluate((element) => {
        const style = window.getComputedStyle(element);
        return { style: style.outlineStyle, width: style.outlineWidth };
      });
      check(
        `${where}: the button takes focus and shows a focus ring`,
        outline.style !== 'none' && Number.parseFloat(outline.width) > 0,
        outline,
      );
      if (label === 'PDF deck') {
        const indicator = page.locator('.page-indicator');
        await indicator.filter({ hasText: /^\s*1 \// }).waitFor();
        await button.focus();
        for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowDown']) {
          await page.keyboard.press(key);
        }
        await page.waitForTimeout(300);
        const text = (await indicator.textContent()).trim();
        check(`${where}: arrow keys on the button do not turn the slide`, text.startsWith('1 /'), {
          indicator: text,
        });
      }

      const title = (await page.locator('h1.deck-title').textContent()).trim();
      await button.click();
      const shared = await page.evaluate(() => window.__shared);
      check(
        `${where}: a click passes the deck title and the canonical URL`,
        shared.length === 1 && shared[0].title === title && shared[0].url === `${base}${path}`,
        { shared, title, url: `${base}${path}` },
      );

      const violations = await page.evaluate(() => window.__csp);
      check(`${where}: no CSP violation`, violations.length === 0, { violations });
      await context.close();
    }
  }
} finally {
  await browser.close();
}

check('no console error or warning, hydration message or page error', problems.length === 0, {
  problems,
});

mkdirSync(evidenceDir, { recursive: true });
const file = join(
  evidenceDir,
  `${new Date().toISOString().replace(/[:.]/g, '-')}-browser-share.json`,
);
writeFileSync(file, JSON.stringify({ feature: 'share', base, checks }, null, 2));
const failures = checks.filter((entry) => !entry.pass);
console.log(
  `${failures.length === 0 ? 'PASS' : 'FAIL'} browser-share: ${checks.length - failures.length}/${checks.length} checks, evidence ${file}`,
);
for (const failure of failures) {
  console.log(`  FAILED ${failure.name} ${JSON.stringify(failure.observed)}`);
}
process.exit(failures.length === 0 ? 0 : 1);
