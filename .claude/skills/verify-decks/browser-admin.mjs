#!/usr/bin/env node
// Fills the real /admin/decks/new form in Chrome the way the owner does, for a PDF deck, at 375px and desktop width, and checks
// the validation messages, the result link, the registered deck and the console. Local instances only: it signs in with
// a token from the test Access issuer that `launch` starts, and it removes the decks it adds.
// Usage: node .claude/skills/verify-decks/browser-admin.mjs [--shots <dir>]
import './help.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { minimalPdf } from './admin-fixtures.mjs';

const root = resolve(import.meta.dirname, '../../..');
const evidenceDir = join(root, '.verify', 'evidence');
const statePath = join(root, '.verify', 'instance.json');

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? undefined : args[index + 1];
};

let state;
try {
  state = JSON.parse(readFileSync(statePath, 'utf8'));
} catch {
  throw new Error('No instance: run `launch` first.');
}
if (!state.issuer) {
  throw new Error(
    'The instance has no test Access issuer; this script runs against a local `launch` only.',
  );
}
const base = state.url.replace(/\/$/, '');
const shots = option('shots');
if (shots) {
  mkdirSync(shots, { recursive: true });
}
mkdirSync(evidenceDir, { recursive: true });

const { default: config } = await import(pathToFileURL(join(root, 'cloudflare.config.ts')).href);
const token = await (
  await fetch(`${state.issuer.url}/token?aud=${config.worker.env.ACCESS_AUD.value}`)
).text();
const pdfPath = join(mkdtempSync(join(tmpdir(), 'decks-admin-')), 'upload.pdf');
writeFileSync(pdfPath, minimalPdf());

const checks = [];
const check = (name, pass, observed) => checks.push({ name, pass, observed });

const browser = await chromium.launch({ channel: 'chrome' });
const added = [];
try {
  for (const width of [375, 1280]) {
    for (const scheme of ['light', 'dark']) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        colorScheme: scheme,
        extraHTTPHeaders: { 'Cf-Access-Jwt-Assertion': token },
      });
      const page = await context.newPage();
      const label = `${width}-${scheme}`;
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
      const shot = async (name) => {
        if (shots) {
          await page.screenshot({
            path: join(shots, `admin-${name}-${label}.png`),
            fullPage: true,
          });
        }
      };

      await page.goto(`${base}/admin/decks/new`, { waitUntil: 'load' });
      const submit = page.getByRole('button', { name: 'Add deck' });
      // The prerendered form ignores input until the app bootstraps: wait for the submit handler by submitting empty.
      let titleError = page.locator('#title-error');
      for (let attempt = 0; attempt < 20 && (await titleError.count()) === 0; attempt++) {
        await submit.click();
        await page.waitForTimeout(250);
      }
      check(
        `${label}: an empty submit shows the errors next to the fields`,
        (await titleError.count()) === 1,
        {
          errors: await page.locator('.error').allTextContents(),
        },
      );
      check(
        `${label}: the invalid title is marked and described by its message`,
        (await page.getByLabel('Title').getAttribute('aria-invalid')) === 'true' &&
          (await page.getByLabel('Title').getAttribute('aria-describedby')) === 'title-error',
        {},
      );
      check(
        `${label}: the focus moves to the first invalid field`,
        await page.getByLabel('Title').evaluate((element) => element === document.activeElement),
        {},
      );
      check(
        `${label}: the page has no horizontal scroll`,
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        {},
      );
      check(
        `${label}: the page is noindex`,
        (await page.locator('meta[name=robots]').getAttribute('content')) === 'noindex',
        {},
      );
      await shot('errors');

      const title = `Browser admin ${width} ${scheme} ${Math.random().toString(16).slice(2, 8)}`;
      await page.getByLabel('Title').fill(title);
      await page.getByLabel('Slug').fill('browser-admin');
      await page.getByRole('radio', { name: 'PDF file' }).check();
      await page.locator('#pdf').setInputFiles(pdfPath);
      await shot('filled');
      await submit.click();
      const link = page.getByRole('status').getByRole('link');
      await link.waitFor({ timeout: 20000 }).catch(() => undefined);
      const path =
        (await link.count()) === 1 ? new URL(await link.getAttribute('href'), base).pathname : '';
      if (path) {
        added.push(path);
      }
      check(
        `${label}: the result shows a link to the new deck`,
        /^\/browser-admin-[0-9a-z]{8}$/.test(path),
        {
          path,
          alert: await page.getByRole('alert').allTextContents(),
        },
      );
      check(
        `${label}: the form is reset for the next entry`,
        (await page.getByLabel('Title').inputValue()) === '',
        {},
      );
      await shot('done');

      if (path) {
        const detail = await page.request.get(`${base}${path}`);
        check(`${label}: the new deck has its page`, detail.status() === 200, {
          status: detail.status(),
        });
        const list = await page.request.get(`${base}/`);
        check(`${label}: the new deck is on the list`, (await list.text()).includes(title), {});
      }
      check(`${label}: no console errors, warnings or CSP violations`, problems.length === 0, {
        problems,
      });
      await context.close();
    }
  }
} finally {
  await browser.close();
  for (const path of added) {
    execFileSync('node', [join(import.meta.dirname, 'assets.mjs'), 'remove-deck', path.slice(-8)], {
      stdio: 'inherit',
    });
  }
}

const failures = checks.filter((entry) => !entry.pass);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const file = join(evidenceDir, `${stamp}-browser-admin.json`);
writeFileSync(file, JSON.stringify({ feature: 'admin', base, checks }, null, 2));
console.log(
  `${failures.length === 0 ? 'PASS' : 'FAIL'} admin: ${checks.length - failures.length}/${checks.length} checks, evidence ${file}`,
);
for (const failure of failures) {
  console.log(`  FAILED ${failure.name} ${JSON.stringify(failure.observed)}`);
}
process.exit(failures.length === 0 ? 0 : 1);
