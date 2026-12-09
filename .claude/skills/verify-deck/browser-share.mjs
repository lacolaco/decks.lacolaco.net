#!/usr/bin/env node
// Drives the share button of the deck page in a real Chrome (playwright-core, channel `chrome`) against a local instance:
// the share sheet where navigator.share exists, and the menu of share targets where it does not.
// Usage: node .claude/skills/verify-deck/browser-share.mjs [--base <url>] [--shots <dir>]
// Writes .verify/evidence/<stamp>-browser-share.json; exit code 0 only when every check passed.
// --shots saves the open menu of the Google Slides deck at each width in light and dark.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
const shots = option('shots');
if (shots) {
  mkdirSync(shots, { recursive: true });
}

const checks = [];
const check = (name, pass, observed) => checks.push({ name, pass, observed });
const problems = [];

// The share links the menu must carry, written from the specification rather than from the component.
const expectedLinks = (title, url) => {
  const t = encodeURIComponent(title);
  const u = encodeURIComponent(url);
  return [
    { name: 'X', href: `https://twitter.com/intent/tweet?text=${t}&url=${u}` },
    {
      name: 'Bluesky',
      href: `https://bsky.app/intent/compose?text=${encodeURIComponent(`${title} ${url}`)}`,
    },
    {
      name: 'Misskey',
      href: `https://misskey-hub.net/share/?text=${t}&url=${u}&visibility=public&localOnly=0`,
    },
    { name: 'Mastodon', href: `https://donshare.net/share.html?text=${t}&url=${u}` },
  ];
};
const shareHosts = /^https:\/\/(twitter\.com|bsky\.app|misskey-hub\.net|donshare\.net)\//;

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

async function open(width, height, withShare, contextOptions = {}) {
  const context = await browser.newContext({ viewport: { width, height }, ...contextOptions });
  await context.addInitScript(probe, withShare);
  // A chosen share target opens in a new tab; answer it locally instead of reaching the service.
  await context.route(shareHosts, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>share target</title>' }),
  );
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

// Positions of the elements that must not move whether the button and its menu are shown or not.
const layout = (page) =>
  page.evaluate(() => {
    const rect = (selector) => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      // Page coordinates, so a scroll between two measurements is not a move.
      return (
        box && {
          x: box.x + window.scrollX,
          y: box.y + window.scrollY,
          width: box.width,
          height: box.height,
        }
      );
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

// Desktop: the viewer's right edge; at 640px or less the viewer is full-bleed, so the page content's right edge.
const targetEdge = (page, width) =>
  page.evaluate((narrow) => {
    if (!narrow) {
      return document.querySelector('.viewer-frame').getBoundingClientRect().right;
    }
    const container = document.querySelector('.deck-container');
    return (
      container.getBoundingClientRect().right -
      Number.parseFloat(window.getComputedStyle(container).paddingRight)
    );
  }, width <= 640);

// The right edge of the drawn stroke, not of the SVG box: the icon keeps a blank margin inside its box.
const glyphRight = (page) =>
  page.evaluate(() => {
    const svg = document.querySelector('deck-share-button .share-icon');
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
  });

const pageIndicator = async (page) => (await page.locator('.page-indicator').textContent()).trim();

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
    const edgeName = width <= 640 ? 'content' : 'viewer';
    for (const [label, path] of [
      ['Google Slides deck', slidesPath],
      ['PDF deck', pdfPath],
    ]) {
      const where = `${label} at ${width}`;
      const url = `${base}${path}`;

      // The server-rendered page: no button, and the reference layout that showing it must not change.
      const ssr = await open(width, height, false, { javaScriptEnabled: false });
      await ssr.page.goto(url);
      await ssr.page.locator('h1.deck-title').waitFor();
      check(
        `${where}: the server-rendered page has no share button`,
        (await ssr.page.locator('deck-share-button button').count()) === 0,
        {},
      );
      const reference = await layout(ssr.page);
      await ssr.context.close();

      // Without the Web Share API: the menu.
      {
        const { context, page } = await open(width, height, false);
        await page.goto(url);
        const button = page.getByRole('button', { name: 'Share' });
        await button.waitFor();
        if (label === 'PDF deck') {
          await page
            .locator('.page-indicator')
            .filter({ hasText: /^\s*1 \// })
            .waitFor();
        }
        await page.waitForTimeout(300);
        const title = (await page.locator('h1.deck-title').textContent()).trim();
        const menu = page.getByRole('menu', { name: 'Share' });
        const items = menu.getByRole('menuitem');
        const isOpen = () => menu.isVisible();
        // The Google Slides embed scrolls the page to the top when it takes the focus (on load, on a click in it), at a
        // moment of its own; a click aimed at the button then lands in the embed. Scroll, click, and try again if so.
        const reopen = async () => {
          for (let attempt = 1; !(await isOpen()); attempt++) {
            await page.locator('.deck-header').scrollIntoViewIfNeeded();
            await button.click();
            try {
              await menu.waitFor({ timeout: 2000 });
            } catch (error) {
              if (attempt === 3) {
                throw error;
              }
            }
          }
        };

        check(
          `${where}: without navigator.share the button is a menu button`,
          (await button.getAttribute('aria-haspopup')) === 'menu' &&
            (await button.getAttribute('aria-expanded')) === 'false',
          {
            haspopup: await button.getAttribute('aria-haspopup'),
            expanded: await button.getAttribute('aria-expanded'),
          },
        );
        const expected = await targetEdge(page, width);
        const glyph = await glyphRight(page);
        check(
          `${where} without navigator.share: the icon's drawn right edge is on the ${edgeName} edge within 1px`,
          Math.abs(glyph - expected) <= 1,
          { glyph, expected },
        );
        const closed = await layout(page);
        check(
          `${where} without navigator.share: title, date, viewer and footer equal the server-rendered page`,
          JSON.stringify(closed) === JSON.stringify(reference) &&
            closed.scrollWidth <= closed.clientWidth,
          { reference, shown: closed },
        );
        const menuButtonBox = await button.boundingBox();

        await reopen();
        const links = await items.evaluateAll((elements) =>
          elements.map((element) => ({
            name: element.textContent.trim(),
            href: element.getAttribute('href'),
            target: element.getAttribute('target'),
            rel: element.getAttribute('rel'),
          })),
        );
        const wanted = expectedLinks(title, url).map((link) => ({
          ...link,
          target: '_blank',
          rel: 'noopener',
        }));
        check(
          `${where}: the menu holds X, Bluesky, Misskey and Mastodon with the encoded title and URL, new tab, noopener`,
          JSON.stringify(links) === JSON.stringify(wanted),
          { links, wanted },
        );
        check(
          `${where}: opening sets aria-expanded and focuses the first item`,
          (await button.getAttribute('aria-expanded')) === 'true' &&
            (await items.first().evaluate((element) => element === document.activeElement)),
          { expanded: await button.getAttribute('aria-expanded') },
        );
        const animations = await menu.evaluate((element) => element.getAnimations().length);
        check(`${where}: the menu fades in`, animations === 1, { animations });
        // Let the fade end before measuring: it scales the menu.
        await page.waitForTimeout(300);
        const menuBox = await menu.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const button = document
            .querySelector('deck-share-button .share-button')
            .getBoundingClientRect();
          return { left: box.left, right: box.right, top: box.top, buttonBottom: button.bottom };
        });
        check(
          `${where}: the menu's right edge is on the ${edgeName} edge within 1px, under the button, inside the window`,
          Math.abs(menuBox.right - expected) <= 1 &&
            menuBox.left >= 0 &&
            menuBox.top >= menuBox.buttonBottom,
          { menuBox, expected },
        );
        const opened = await layout(page);
        check(
          `${where}: with the menu open, nothing moves and nothing overflows sideways`,
          JSON.stringify(opened) === JSON.stringify(reference) &&
            opened.scrollWidth <= opened.clientWidth,
          { reference, shown: opened },
        );

        if (shots && label === 'Google Slides deck') {
          await menu.evaluate((element) => element.scrollIntoView({ block: 'center' }));
          for (const scheme of ['light', 'dark']) {
            await page.emulateMedia({ colorScheme: scheme });
            await page.waitForTimeout(200);
            await page.screenshot({ path: join(shots, `share-menu-${width}-${scheme}.png`) });
          }
          await page.emulateMedia({ colorScheme: 'light' });
        }

        const focusedName = () =>
          page.evaluate(() => document.activeElement?.textContent?.trim() ?? null);
        const sequence = [];
        for (const key of [
          'ArrowDown',
          'ArrowDown',
          'ArrowUp',
          'ArrowUp',
          'ArrowUp',
          'End',
          'Home',
        ]) {
          await page.keyboard.press(key);
          sequence.push(`${key}:${await focusedName()}`);
        }
        const wantedSequence = [
          'ArrowDown:Bluesky',
          'ArrowDown:Misskey',
          'ArrowUp:Bluesky',
          'ArrowUp:X',
          'ArrowUp:Mastodon',
          'End:Mastodon',
          'Home:X',
        ];
        // Focus moved by a key shows the ring; the first item focused on a mouse click does not, as in the theme menu.
        const ring = await page.evaluate(() => {
          const style = window.getComputedStyle(document.activeElement);
          return { style: style.outlineStyle, width: style.outlineWidth };
        });
        check(
          `${where}: an item focused with the keyboard shows a focus ring`,
          ring.style !== 'none' && Number.parseFloat(ring.width) > 0,
          ring,
        );
        check(
          `${where}: the arrow keys, Home and End move between the items and wrap`,
          JSON.stringify(sequence) === JSON.stringify(wantedSequence),
          { sequence, wantedSequence },
        );
        if (label === 'PDF deck') {
          for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowRight']) {
            await page.keyboard.press(key);
          }
          await page.waitForTimeout(300);
          const text = await pageIndicator(page);
          check(`${where}: keys in the menu do not turn the slide`, text.startsWith('1 /'), {
            indicator: text,
          });
        }

        await page.keyboard.press('Escape');
        await page.waitForTimeout(100);
        check(
          `${where}: Escape closes the menu and returns the focus to the button`,
          !(await isOpen()) &&
            (await button.evaluate((element) => element === document.activeElement)) &&
            (await button.getAttribute('aria-expanded')) === 'false',
          { open: await isOpen() },
        );

        // Nothing focusable follows the button on a deck page, so Tab would leave the page either way. A link put
        // right after it shows where Tab goes: past the menu, not onto an item about to vanish (then the body).
        await page.evaluate(() => {
          const sentinel = document.createElement('a');
          sentinel.id = 'tab-sentinel';
          sentinel.href = '#';
          sentinel.textContent = 'after';
          document.querySelector('.deck-header').append(sentinel);
        });
        await reopen();
        await page.keyboard.press('Tab');
        await page.waitForTimeout(100);
        const afterTab = await page.evaluate(
          () => document.activeElement?.id || document.activeElement?.tagName,
        );
        await page.evaluate(() => document.getElementById('tab-sentinel').remove());
        check(
          `${where}: Tab closes the menu and moves the focus to what follows the button`,
          !(await isOpen()) && afterTab === 'tab-sentinel',
          { afterTab },
        );

        await reopen();
        await page.locator('h1.deck-title').click();
        await page.waitForTimeout(100);
        check(`${where}: a click outside closes the menu`, !(await isOpen()), {});

        await reopen();
        await page.locator('deck-site-header a').first().focus();
        await page.waitForTimeout(100);
        check(`${where}: the focus moving outside closes the menu`, !(await isOpen()), {});

        await reopen();
        if (label === 'Google Slides deck') {
          // A click in the cross-origin slide iframe reaches the page only as window blur.
          await page.locator('iframe.viewer-iframe').click({ position: { x: 40, y: 40 } });
        } else {
          await page.evaluate(() => window.dispatchEvent(new window.Event('blur')));
        }
        await page.waitForTimeout(100);
        check(
          `${where}: window blur${label === 'Google Slides deck' ? ' (a click in the slide iframe)' : ''} closes the menu`,
          !(await isOpen()),
          {},
        );

        await reopen();
        const [popup] = await Promise.all([context.waitForEvent('page'), items.first().click()]);
        await popup.waitForLoadState('domcontentloaded');
        const popupState = {
          url: popup.url(),
          opener: await popup.evaluate(() => window.opener === null),
        };
        await popup.close();
        await page.waitForTimeout(100);
        check(
          `${where}: choosing X opens its intent URL in a new tab without an opener and closes the menu`,
          popupState.url === wanted[0].href && popupState.opener && !(await isOpen()),
          { ...popupState, expected: wanted[0].href },
        );
        if (label === 'PDF deck') {
          const text = await pageIndicator(page);
          check(`${where}: no slide turned during the menu journey`, text.startsWith('1 /'), {
            indicator: text,
          });
        }

        const violations = await page.evaluate(() => window.__csp);
        check(`${where} without navigator.share: no CSP violation`, violations.length === 0, {
          violations,
        });
        await context.close();

        // With the Web Share API: the share sheet, the same place, no menu.
        const sheet = await open(width, height, true);
        await sheet.page.goto(url);
        const sheetButton = sheet.page.getByRole('button', { name: 'Share' });
        await sheetButton.waitFor();
        if (label === 'PDF deck') {
          await sheet.page
            .locator('.page-indicator')
            .filter({ hasText: /^\s*1 \// })
            .waitFor();
        }
        await sheet.page.waitForTimeout(300);
        check(
          `${where}: with navigator.share the button has no menu popup`,
          (await sheetButton.getAttribute('aria-haspopup')) === null &&
            (await sheetButton.getAttribute('aria-expanded')) === null,
          {},
        );
        const sheetGlyph = await glyphRight(sheet.page);
        check(
          `${where} with navigator.share: the icon's drawn right edge is on the ${edgeName} edge within 1px`,
          Math.abs(sheetGlyph - expected) <= 1,
          { glyph: sheetGlyph, expected },
        );
        const shown = await layout(sheet.page);
        check(
          `${where} with navigator.share: title, date, viewer and footer equal the server-rendered page`,
          JSON.stringify(shown) === JSON.stringify(reference) &&
            shown.scrollWidth <= shown.clientWidth,
          { reference, shown },
        );
        const sheetBox = await sheetButton.boundingBox();
        check(
          `${where}: the button sits in the same place in both modes, on the title's first line, inside the viewport`,
          JSON.stringify(sheetBox) === JSON.stringify(menuButtonBox) &&
            sheetBox.y >= shown.title.y - 36 &&
            sheetBox.y + sheetBox.height <= shown.date.y &&
            sheetBox.x + sheetBox.width <= width,
          { sheet: sheetBox, menu: menuButtonBox, title: shown.title },
        );

        await sheetButton.focus();
        const outline = await sheetButton.evaluate((element) => {
          const style = window.getComputedStyle(element);
          return { style: style.outlineStyle, width: style.outlineWidth };
        });
        check(
          `${where}: the button takes focus and shows a focus ring`,
          outline.style !== 'none' && Number.parseFloat(outline.width) > 0,
          outline,
        );
        if (label === 'PDF deck') {
          await sheetButton.focus();
          for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowRight', 'ArrowDown']) {
            await sheet.page.keyboard.press(key);
          }
          await sheet.page.waitForTimeout(300);
          const text = await pageIndicator(sheet.page);
          check(
            `${where}: arrow keys on the button do not turn the slide`,
            text.startsWith('1 /'),
            {
              indicator: text,
            },
          );
        }

        await sheetButton.click();
        await sheet.page.waitForTimeout(200);
        const shared = await sheet.page.evaluate(() => window.__shared);
        check(
          `${where}: a click passes the deck title and the canonical URL to navigator.share and opens no menu`,
          shared.length === 1 &&
            shared[0].title === title &&
            shared[0].url === url &&
            (await sheet.page.getByRole('menu', { name: 'Share' }).count()) === 0,
          { shared, title, url },
        );
        const sheetViolations = await sheet.page.evaluate(() => window.__csp);
        check(`${where} with navigator.share: no CSP violation`, sheetViolations.length === 0, {
          violations: sheetViolations,
        });
        await sheet.context.close();
      }
    }
  }

  // Reduced motion: the menu appears without its fade.
  const still = await open(1280, 800, false, { reducedMotion: 'reduce' });
  await still.page.goto(`${base}${slidesPath}`);
  await still.page.getByRole('button', { name: 'Share' }).waitFor();
  await still.page.locator('.deck-header').scrollIntoViewIfNeeded();
  await still.page.getByRole('button', { name: 'Share' }).click();
  const stillMenu = still.page.getByRole('menu', { name: 'Share' });
  await stillMenu.waitFor();
  const stillAnimations = await stillMenu.evaluate((element) => element.getAnimations().length);
  check('reduced motion: the menu does not animate', stillAnimations === 0, {
    animations: stillAnimations,
  });
  await still.context.close();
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
