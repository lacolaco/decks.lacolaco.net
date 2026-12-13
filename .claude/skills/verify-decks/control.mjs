#!/usr/bin/env node
// Launches, checks, drives and stops a decks.lacolaco.net instance for verification.
// `launch` serves the build with a local D1 and R2 (see assets.mjs).
// Usage: node .claude/skills/verify-decks/control.mjs <launch|doctor|http|stop> [--base <url>] [--feature <id>]
//   launch  fills .cache/r2/ with `assets.mjs fetch` when its manifest is missing, seeds the local D1 and R2, starts
//           `vite preview`, the test Access issuer and the admin proxy detached, and waits up to 60s until the list
//           answers 200 with deck cards. Prints {"ready":true,"pid":…,"url":…,"adminUrl":…}. The port is Vite's
//           (4173 or the next free one), remembered in .verify/instance.json: one instance per checkout.
//           /admin on `url` answers 403, as without Cloudflare Access; `adminUrl` adds a test token to every request.
//   doctor  read-only. "healthy": true when the launched process is alive (local only) and the list answers 200 with
//           the site title and deck cards; an unreachable target reports false with the fetch error.
//   http    runs every HTTP journey, or one with --feature, and writes one JSON per journey with every check, its
//           status, headers and result to .verify/evidence/. Exit 0 only when every check passed.
//   stop    kills only the process groups `launch` started, waits until they are gone, and removes instance.json
//           and the logs. .verify/evidence/ survives.
//   --base <url>  targets another instance, such as https://decks.lacolaco.net, instead of the launched one.
import './help.mjs';
import { Blob } from 'node:buffer';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { minimalPdf, tinyPng } from './admin-fixtures.mjs';

/* global FormData */

const root = resolve(import.meta.dirname, '../../..');
const runDir = join(root, '.verify');
const statePath = join(runDir, 'instance.json');
const logPath = join(runDir, 'preview.log');
const evidenceDir = join(runDir, 'evidence');

const args = process.argv.slice(2);
const command = args[0];
const option = (name) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? undefined : args[index + 1];
};

function readState() {
  return existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : undefined;
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function baseUrl() {
  const base = option('base') ?? readState()?.url;
  if (!base) {
    throw new Error('No instance: run `launch` first or pass --base <url>.');
  }
  return base.replace(/\/$/, '');
}

// The start time tells a recorded pid apart from an unrelated process that reused it.
function startTime(pid) {
  try {
    return execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], {
      encoding: 'utf8',
      // A fixed locale keeps the value comparable between the launch and stop shells.
      env: { ...process.env, LC_ALL: 'C' },
    }).trim();
  } catch {
    return undefined;
  }
}

function isOurs(state) {
  return isAlive(state.pid) && startTime(state.pid) === state.started;
}

async function get(base, path, method = 'GET', init = {}) {
  let response;
  try {
    response = await fetch(base + path, { method, redirect: 'manual', ...init });
  } catch (error) {
    return {
      path,
      status: 0,
      location: null,
      contentType: null,
      cacheControl: null,
      headers: new Map(),
      body: undefined,
      error: error.cause?.code ?? error.cause?.errors?.[0]?.code ?? String(error.cause ?? error),
    };
  }
  const contentType = response.headers.get('content-type');
  const isText = contentType ? /^(text\/|application\/(atom\+)?xml\b)/i.test(contentType) : false;
  return {
    path,
    status: response.status,
    location: response.headers.get('location'),
    contentType,
    cacheControl: response.headers.get('cache-control'),
    headers: response.headers,
    body: isText ? await response.text() : undefined,
  };
}

function deckLinks(html) {
  return [
    ...new Set([...html.matchAll(/href="(\/[a-z0-9-]+-[0-9a-z]{8})"/g)].map((match) => match[1])),
  ];
}

function decodeEntities(text) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  return text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (whole, dec, hex, name) =>
    dec || hex
      ? String.fromCodePoint(Number.parseInt(dec ?? hex, dec ? 10 : 16))
      : (named[name.toLowerCase()] ?? whole),
  );
}

function deckCards(html) {
  return [
    ...html.matchAll(
      /<a\b[^>]*\bclass="deck-card"[^>]*\bhref="([^"]*)"[\s\S]*?<h2\b[^>]*>([\s\S]*?)<\/h2>/g,
    ),
  ].map((match) => ({
    path: match[1],
    title: decodeEntities(match[2]).replace(/\s+/g, ' ').trim(),
  }));
}

function pageTitle(html) {
  const raw = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1];
  return raw === undefined ? undefined : decodeEntities(raw).replace(/\s+/g, ' ').trim();
}

function canonicalLinks(html) {
  const hrefs = [];
  for (const match of html.matchAll(/<link\b([^>]*)>/gi)) {
    const attrs = match[1];
    if (/\brel=["']canonical["']/i.test(attrs)) {
      const href = attrs.match(/\bhref=["']([^"']*)["']/i)?.[1];
      if (href !== undefined) {
        hrefs.push(href);
      }
    }
  }
  return hrefs;
}

function metaDescriptions(html) {
  const contents = [];
  for (const match of html.matchAll(/<meta\b([^>]*)>/gi)) {
    const attrs = match[1];
    if (/\bname=["']description["']/i.test(attrs)) {
      const content = attrs.match(/\bcontent=(?:"([^"]*)"|'([^']*)')/i);
      contents.push(content ? decodeEntities(content[1] ?? content[2]) : '');
    }
  }
  return contents;
}

function socialMetas(html) {
  const metas = [];
  for (const match of html.matchAll(/<meta\b([^>]*)>/gi)) {
    const attrs = match[1];
    const key = attrs.match(/\b(?:property|name)=["']((?:og|article|twitter):[^"']*)["']/i)?.[1];
    if (key) {
      const content = attrs.match(/\bcontent=(?:"([^"]*)"|'([^']*)')/i);
      metas.push({ key, content: content ? decodeEntities(content[1] ?? content[2]) : '' });
    }
  }
  return metas;
}

function jsonLdBlocks(html) {
  return [
    ...html.matchAll(
      /<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
    ),
  ].map((match) => match[1]);
}

/** Ends a process group this run started; one that is already gone is not an error that may hide the real one. */
function killGroup(pid, signal) {
  if (isAlive(-pid)) {
    process.kill(-pid, signal);
  }
}

/** Starts a helper server of this skill detached and returns its pid, start time and the URL it printed. */
async function startHelper(name, helperArgs = []) {
  const helperLog = join(runDir, `${name}.log`);
  writeFileSync(helperLog, '');
  const out = openSync(helperLog, 'a');
  const child = spawn(process.execPath, [join(import.meta.dirname, `${name}.mjs`), ...helperArgs], {
    detached: true,
    stdio: ['ignore', out, out],
  });
  child.unref();
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const url = readFileSync(helperLog, 'utf8').match(/"url":"(http:[^"]+)"/)?.[1];
    if (url) {
      return { pid: child.pid, started: startTime(child.pid), url };
    }
    if (!isAlive(child.pid)) {
      break;
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  killGroup(child.pid);
  throw new Error(`${name} did not start. Log: ${helperLog}`);
}

async function accessAudience() {
  const { default: config } = await import(pathToFileURL(join(root, 'cloudflare.config.ts')).href);
  return config.worker.env.ACCESS_AUD.value;
}

async function launch() {
  const state = readState();
  if (state && isOurs(state)) {
    throw new Error(
      `An instance from this checkout already runs at ${state.url} (pid ${state.pid}). Run \`stop\` first.`,
    );
  }
  if (!existsSync(join(root, 'dist/decks.lacolaco.net/browser/index.csr.html'))) {
    throw new Error(
      'No build output: run `pnpm install --frozen-lockfile && pnpm run build` first.',
    );
  }
  // The instance reads the decks from a local D1 and the files from a local R2; both are filled from the migrations and the cache of the remote bucket.
  const assets = join(import.meta.dirname, 'assets.mjs');
  if (!existsSync(join(root, '.cache/r2/manifest.json'))) {
    execFileSync('node', [assets, 'fetch'], { stdio: 'inherit' });
  }
  execFileSync('node', [assets, 'seed'], { stdio: 'inherit' });
  mkdirSync(runDir, { recursive: true });
  // The Worker checks the Access token of /admin against the keys of its issuer; a local run points it at a test issuer that signs the journeys' tokens.
  // Read before any process starts: a failure here leaves nothing to stop.
  const audience = await accessAudience();
  const issuer = await startHelper('access-issuer');
  // The build output holds the evaluated config, so the override is applied by re-running the cf build step (not ng build) with it set.
  try {
    execFileSync('pnpm', ['exec', 'cf', 'build'], {
      cwd: root,
      stdio: 'ignore',
      env: { ...process.env, DECKS_LOCAL_ACCESS_ISSUER: issuer.url },
    });
  } catch (error) {
    killGroup(issuer.pid, 'SIGTERM');
    throw error;
  }
  writeFileSync(logPath, '');
  const log = openSync(logPath, 'a');
  // `vite preview` serves the build output with `_headers` applied; `cf dev` ignores `_headers`.
  const child = spawn('pnpm', ['exec', 'vite', 'preview'], {
    cwd: root,
    detached: true,
    stdio: ['ignore', log, log],
    env: { ...process.env, DECKS_LOCAL_ACCESS_ISSUER: issuer.url },
  });
  child.unref();
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const match = readFileSync(logPath, 'utf8').match(/Local:\s+(http:\/\/localhost:\d+)\//);
    if (match) {
      const url = match[1];
      const home = await get(url, '/').catch(() => undefined);
      if (home?.status === 200 && deckLinks(home.body ?? '').length > 0) {
        // /admin answers 403 without an Access token; the proxy adds one, so the screen opens in an ordinary browser.
        const adminProxy = await startHelper('admin-proxy', [
          '--target',
          url,
          '--token-url',
          `${issuer.url}/token?aud=${audience}`,
        ]).catch((error) => {
          killGroup(child.pid);
          killGroup(issuer.pid);
          throw error;
        });
        writeFileSync(
          statePath,
          JSON.stringify(
            { pid: child.pid, started: startTime(child.pid), url, issuer, adminProxy },
            null,
            2,
          ),
        );
        console.log(
          JSON.stringify({ ready: true, pid: child.pid, url, adminUrl: `${adminProxy.url}/admin` }),
        );
        return;
      }
    }
    if (!isAlive(child.pid)) {
      killGroup(issuer.pid);
      throw new Error(`vite preview exited before it was ready. Log: ${logPath}`);
    }
    await new Promise((done) => setTimeout(done, 500));
  }
  killGroup(child.pid);
  killGroup(issuer.pid);
  throw new Error(`vite preview was not ready within 60s. Log: ${logPath}`);
}

async function doctor() {
  const base = baseUrl();
  const state = readState();
  const local = !option('base');
  const home = await get(base, '/');
  const report = {
    base,
    owned: local ? Boolean(state && isOurs(state)) : 'remote (not owned)',
    homeStatus: home.status,
    ...(home.error ? { error: home.error } : {}),
    siteTitle: /lacolaco:\/\/decks/.test(home.body ?? ''),
    decks: deckLinks(home.body ?? '').length,
    ...(local && state?.adminProxy ? { adminUrl: `${state.adminProxy.url}/admin` } : {}),
  };
  const healthy =
    report.owned !== false && report.homeStatus === 200 && report.siteTitle && report.decks > 0;
  console.log(JSON.stringify({ healthy, ...report }, null, 2));
  process.exitCode = healthy ? 0 : 1;
}

const journeys = {
  // Every card on the list opens a deck page and shows a thumbnail image.
  async list(base, check) {
    const home = await get(base, '/');
    check('list page responds 200', home.status === 200, home);
    const links = deckLinks(home.body ?? '');
    check('list has deck cards', links.length > 0, { count: links.length });
    const thumbnails = [
      ...new Set(
        // Only the cards' images: the header also holds an image (the profile icon).
        (home.body ?? '')
          .match(/<img\b[^>]*>/g)
          ?.filter((tag) => /\bclass="[^"]*\bthumbnail-image\b/.test(tag))
          .map((tag) => tag.match(/\bsrc="([^"]+)"/)?.[1])
          .filter(Boolean),
      ),
    ];
    check('every card has a thumbnail', thumbnails.length === links.length, {
      cards: links.length,
      thumbnails: thumbnails.length,
    });
    check(
      'the prerendered list has the search button in the header and no search field',
      /<header\b[\s\S]*<button\b[^>]*\baria-label="Search decks"[\s\S]*<\/header>/.test(
        home.body ?? '',
      ) && !/<input\b[^>]*\btype="search"/.test(home.body ?? ''),
      {},
    );
    for (const path of links) {
      const page = await get(base, path);
      check(`deck page ${path} responds 200`, page.status === 200, { status: page.status });
    }
    for (const path of thumbnails) {
      const image = await get(base, path);
      check(
        `thumbnail ${path} is an image`,
        image.status === 200 && Boolean(image.contentType?.startsWith('image/')),
        {
          status: image.status,
          contentType: image.contentType,
        },
      );
    }
  },
  // A deck is identified by the 8-character ID alone; other spellings redirect permanently.
  async redirect(base, check) {
    const home = await get(base, '/');
    const canonical = deckLinks(home.body ?? '')[0];
    check('a deck exists to redirect to', Boolean(canonical), {
      status: home.status,
      error: home.error,
    });
    if (!canonical) {
      return;
    }
    const id = canonical.slice(-8);
    const expectRedirect = async (label, path) => {
      const response = await get(base, path);
      const target = response.location ? new URL(response.location, base).pathname : undefined;
      check(
        `${label} ${path} redirects 308 to ${canonical}`,
        response.status === 308 && target === canonical,
        {
          status: response.status,
          location: response.location,
        },
      );
    };
    await expectRedirect('wrong slug', `/wrong-slug-${id}`);
    await expectRedirect('ID only', `/${id}`);
    await expectRedirect('uppercase ID', `/WRONG-SLUG-${id.toUpperCase()}`);
    const missing = await get(base, '/no-such-deck-zzzzzzzz');
    check('unknown ID responds 404', missing.status === 404, { status: missing.status });
    const bareSlug = await get(base, canonical.slice(0, -9));
    check('slug without ID responds 404', bareSlug.status === 404, { status: bareSlug.status });
  },
  // Every PDF deck's page links to its file for download, and the file is served as a PDF. A PDF deck's card thumbnail is /pdf/<stem>.png and its
  // viewer loads /pdf/<stem>.pdf (getDeckThumbnailPath and the viewer source in src/data/deck/deck.ts).
  async pdf(base, check) {
    const home = await get(base, '/');
    const decks = [
      ...(home.body ?? '').matchAll(
        /<a[^>]+class="deck-card"[^>]+href="([^"]+)"[^>]*>(?:(?!<\/a>)[\s\S])*?<img[^>]+src="(\/pdf\/[^"]+)\.png"/g,
      ),
    ].map((match) => ({ page: match[1], file: `${match[2]}.pdf` }));
    check('the list has PDF decks', decks.length > 0, { count: decks.length });
    for (const { page, file: path } of decks) {
      const html = (await get(base, page)).body ?? '';
      const link = html.match(/<a[^>]+aria-label="Download PDF"[^>]*>/)?.[0];
      check(
        `${page} has a download link to ${path}`,
        Boolean(link?.includes(`href="${path}"`) && /\sdownload[\s=>]/.test(link)),
        { link },
      );
      const file = await get(base, path);
      check(
        `${path} is served as a PDF`,
        file.status === 200 && file.contentType === 'application/pdf',
        {
          status: file.status,
          contentType: file.contentType,
        },
      );
    }
  },
  // Fingerprinted JS and CSS are cached for a year; unhashed thumbnails and PDFs for a day and come from the edge cache
  // once served; HTML revalidates. Responses built from the decks are kept by Workers Cache under the `decks` tag; the
  // admin screen, its API and the events API are never stored.
  async cache(base, check) {
    const immutable = 'public, max-age=31536000, immutable';
    const daily = 'public, max-age=86400';
    const revalidate = 'public, max-age=0, must-revalidate';
    // Cloudflare strips the Workers Cache headers at the edge; a local instance has no Workers Cache and shows them.
    const local = new URL(base).hostname === 'localhost';
    const edgeHeaders = (response) => ({
      cdnCacheControl: response?.headers.get('cloudflare-cdn-cache-control') ?? null,
      cacheTag: response?.headers.get('cache-tag') ?? null,
    });
    const hasEdgeHeaders = (response) => {
      const { cdnCacheControl, cacheTag } = edgeHeaders(response);
      return cdnCacheControl !== null || cacheTag !== null;
    };
    const home = await get(base, '/');
    const html = home.body ?? '';
    check('list page revalidates', home.cacheControl === revalidate, {
      status: home.status,
      cacheControl: home.cacheControl,
    });
    const deckPath = deckLinks(html)[0];
    const fromDecks = [
      ['the list', '/', 200],
      ['a deck page', deckPath, 200],
      ['the sitemap', '/sitemap.xml', 200],
      ['the feed', '/feed.xml', 200],
      ['an unknown page', '/no-such-deck-zzzzzzzz', 404],
      ['another spelling of a deck', deckPath && `/wrong-slug-${deckPath.slice(-8)}`, 308],
    ];
    for (const [label, path, status] of fromDecks) {
      const response = path ? await get(base, path) : undefined;
      const edge = edgeHeaders(response);
      check(
        `${label} ${path} revalidates in the browser and ${local ? 'carries' : 'does not expose'} the Workers Cache headers`,
        response?.status === status &&
          response.cacheControl === revalidate &&
          (local
            ? edge.cdnCacheControl === 'max-age=86400' && edge.cacheTag === 'decks'
            : edge.cdnCacheControl === null && edge.cacheTag === null),
        { status: response?.status, cacheControl: response?.cacheControl, ...edge },
      );
      // A HEAD answer and a 304 have no body, so neither may become the stored entry of the URL: they carry the browser
      // header only, here and remotely.
      const head = path ? await get(base, path, 'HEAD') : undefined;
      check(
        `HEAD of ${label} ${path} revalidates in the browser and carries no Workers Cache header`,
        head?.status === status && head.cacheControl === revalidate && !hasEdgeHeaders(head),
        { status: head?.status, cacheControl: head?.cacheControl, ...edgeHeaders(head) },
      );
      const etag = response?.headers.get('etag');
      if (status === 200 && etag) {
        const revisit = await get(base, path, 'GET', { headers: { 'If-None-Match': etag } });
        check(
          `a revisit of ${label} ${path} with its ETag answers 304 with no Workers Cache header`,
          revisit.status === 304 && revisit.cacheControl === revalidate && !hasEdgeHeaders(revisit),
          { status: revisit.status, cacheControl: revisit.cacheControl, ...edgeHeaders(revisit) },
        );
      }
    }
    const unstored = [
      ['GET', '/admin'],
      ['POST', '/admin/api/decks'],
      ['POST', '/admin/api/cache/purge'],
      ['GET', '/api/events'],
      ['POST', '/api/events'],
    ];
    for (const [method, path] of unstored) {
      const response = await get(base, path, method, {
        headers: { Origin: 'https://example.com' },
      });
      check(
        `${method} ${path} is never stored`,
        /(^|,)\s*no-store\b/.test(response.cacheControl ?? ''),
        { status: response.status, cacheControl: response.cacheControl },
      );
    }
    // Lazy chunks appear only inside other chunks, so follow the references from the list page.
    const assets = new Set(
      [...html.matchAll(/(?:href|src)="([^"]+\.(?:js|css))"/g)].map(
        (match) => new URL(match[1], `${base}/`).pathname,
      ),
    );
    check('the list page references JS and CSS', assets.size > 0, { count: assets.size });
    for (const path of assets) {
      const asset = await get(base, path);
      check(`${path} is immutable`, asset.status === 200 && asset.cacheControl === immutable, {
        status: asset.status,
        cacheControl: asset.cacheControl,
      });
      for (const match of (asset.body ?? '').matchAll(/chunk-[\w-]+\.js/g)) {
        assets.add(`/${match[0]}`);
      }
    }
    const thumbnail = html.match(/<img[^>]+src="(\/thumbnails\/[^"]+)"/)?.[1];
    const pdf = html.match(/<img[^>]+src="(\/pdf\/[^"]+)\.png"/)?.[1];
    check('the list has a thumbnail and a PDF deck', Boolean(thumbnail && pdf), { thumbnail, pdf });
    for (const path of [thumbnail, pdf && `${pdf}.pdf`].filter(Boolean)) {
      const file = await get(base, path);
      check(`${path} is cached for a day`, file.status === 200 && file.cacheControl === daily, {
        status: file.status,
        cacheControl: file.cacheControl,
      });
      // The request above stored the file in the edge cache, so this one does not read R2: either Workers Cache answers it
      // before the Worker runs (`cf-cache-status: HIT`; its `Server-Timing` is the one stored with the first answer), or
      // the Worker answers it from `caches.default`.
      const again = await get(base, path);
      const serverTiming = again.headers.get('server-timing') ?? '';
      const cacheStatus = again.headers.get('cf-cache-status');
      check(
        `${path} is answered from the edge cache on a repeat request`,
        again.status === 200 &&
          (cacheStatus === 'HIT' ||
            (/(^|, )cache;/.test(serverTiming) && !/(^|, )r2;/.test(serverTiming))),
        { status: again.status, serverTiming, cacheStatus, age: again.headers.get('age') },
      );
    }
  },
  // Every response, the Worker's own included, carries the security headers; the CSP admits every inline script.
  async security(base, check) {
    const home = await get(base, '/');
    const deckPath = deckLinks(home.body ?? '')[0];
    const script = (home.body ?? '').match(/<script[^>]+src="([^"]+\.js)"/)?.[1];
    const pdf = (home.body ?? '').match(/<img[^>]+src="(\/pdf\/[^"]+)\.png"/)?.[1];
    const thumbnail = (home.body ?? '').match(/<img[^>]+src="(\/thumbnails\/[^"]+)"/)?.[1];
    check(
      'the list has a deck, a script, a PDF deck and a thumbnail',
      Boolean(deckPath && script && pdf && thumbnail),
      { deckPath, script, pdf, thumbnail },
    );
    if (!deckPath || !script || !pdf || !thumbnail) {
      return;
    }
    const csp = home.headers.get('content-security-policy') ?? '';
    const expected = {
      'x-content-type-options': (value) => value === 'nosniff',
      'strict-transport-security': (value) => value === 'max-age=31536000',
      'referrer-policy': (value) => Boolean(value),
      'permissions-policy': (value) => Boolean(value),
      'content-security-policy': (value) => Boolean(value) && value === csp,
    };
    const id = deckPath.slice(-8);
    const targets = [
      ['list page', '/'],
      ['deck page', deckPath],
      ['JS file', new URL(script, `${base}/`).pathname],
      ['PDF', `${pdf}.pdf`],
      ['thumbnail', thumbnail],
      ['robots.txt', '/robots.txt'],
      ['Worker redirect', `/wrong-slug-${id}`],
      ['Worker 404', '/no-such-deck-zzzzzzzz'],
      ['Worker 405', '/no-such-deck-zzzzzzzz', 'POST'],
    ];
    for (const [label, path, method] of targets) {
      const response = await get(base, path, method);
      const observed = Object.fromEntries(
        Object.keys(expected).map((name) => [name, response.headers.get(name)]),
      );
      const missing = Object.entries(expected)
        .filter(([name, valid]) => !valid(observed[name]))
        .map(([name]) => name);
      check(
        `${label} ${path} carries the security headers`,
        response.status > 0 && !missing.length,
        {
          status: response.status,
          missing,
          ...observed,
        },
      );
    }
    // Hashes in the CSP must match the inline scripts the prerendered pages really contain.
    const pages = [
      home,
      ...(await Promise.all(deckLinks(home.body ?? '').map((p) => get(base, p)))),
    ];
    const unlisted = new Set();
    for (const page of pages) {
      for (const match of (page.body ?? '').matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
        if (/\bsrc=|application\/(?:ld\+)?json/.test(match[1])) {
          continue;
        }
        const hash = createHash('sha256').update(match[2]).digest('base64');
        if (!csp.includes(`'sha256-${hash}'`)) {
          unlisted.add(`${page.path}: ${hash}`);
        }
      }
    }
    check('the CSP lists every inline script of every page', unlisted.size === 0, {
      pages: pages.length,
      unlisted: [...unlisted].slice(0, 5),
    });
  },
  // Search engines discover every page via robots.txt, sitemap.xml and canonical link elements.
  async seo(base, check) {
    const origin = 'https://decks.lacolaco.net';
    const home = await get(base, '/');
    const homeCanonicals = canonicalLinks(home.body ?? '');
    check('list page responds 200', home.status === 200, { status: home.status });
    check(
      'list page has canonical link to root',
      homeCanonicals.length === 1 && homeCanonicals[0] === `${origin}/`,
      { canonicals: homeCanonicals },
    );

    check(
      'list page title is lacolaco://decks',
      pageTitle(home.body ?? '') === 'lacolaco://decks',
      {
        title: pageTitle(home.body ?? ''),
      },
    );

    const links = deckLinks(home.body ?? '');
    const cards = deckCards(home.body ?? '');
    check(
      'every deck link on the list page is a card with a title',
      cards.length === links.length,
      {
        cards: cards.length,
        links: links.length,
      },
    );
    for (const card of cards) {
      const page = await get(base, card.path);
      const title = pageTitle(page.body ?? '');
      check(`deck page ${card.path} title is the deck title only`, title === card.title, {
        title,
        expected: card.title,
      });
    }
    const firstDeckPath = links[0];
    check('a deck exists to check canonical link', Boolean(firstDeckPath), { count: links.length });
    if (firstDeckPath) {
      const deckPage = await get(base, firstDeckPath);
      const deckCanonicals = canonicalLinks(deckPage.body ?? '');
      check(`deck page ${firstDeckPath} responds 200`, deckPage.status === 200, {
        status: deckPage.status,
      });
      check(
        `deck page ${firstDeckPath} has canonical link`,
        deckCanonicals.length === 1 && deckCanonicals[0] === `${origin}${firstDeckPath}`,
        { canonicals: deckCanonicals },
      );
    }

    const listDescriptions = metaDescriptions(home.body ?? '');
    check(
      'list page has exactly one meta description, lacolacoの発表資料置き場',
      listDescriptions.length === 1 && listDescriptions[0] === 'lacolacoの発表資料置き場',
      { descriptions: listDescriptions },
    );
    for (const path of links) {
      const page = await get(base, path);
      const descriptions = metaDescriptions(page.body ?? '');
      check(
        `deck page ${path} has exactly one meta description and it is not empty`,
        descriptions.length === 1 && descriptions[0].trim().length > 0,
        { descriptions },
      );
      const blocks = jsonLdBlocks(page.body ?? '');
      let data;
      try {
        data = JSON.parse(blocks[0] ?? '');
      } catch {
        data = undefined;
      }
      const card = cards.find((entry) => entry.path === path);
      const image = socialMetas(page.body ?? '').find((meta) => meta.key === 'og:image')?.content;
      check(
        `deck page ${path} has exactly one JSON-LD block describing the deck`,
        blocks.length === 1 &&
          data?.['@type'] === 'PresentationDigitalDocument' &&
          data.name === card?.title &&
          typeof data.datePublished === 'string' &&
          data.author?.name === 'lacolaco' &&
          data.url === canonicalLinks(page.body ?? '')[0] &&
          data.image === image,
        { blocks: blocks.length, data },
      );
    }

    check('list page has no JSON-LD block', jsonLdBlocks(home.body ?? '').length === 0, {
      blocks: jsonLdBlocks(home.body ?? '').length,
    });
    const missingPage = await get(base, '/no-such-page-00000000');
    check(
      'an unknown URL has no JSON-LD block',
      missingPage.status === 404 && jsonLdBlocks(missingPage.body ?? '').length === 0,
      { status: missingPage.status, blocks: jsonLdBlocks(missingPage.body ?? '').length },
    );

    const sitemap = await get(base, '/sitemap.xml');
    const sitemapBody = sitemap.body ?? '';
    check('/sitemap.xml responds 200', sitemap.status === 200, {
      status: sitemap.status,
      contentType: sitemap.contentType,
    });
    check('/sitemap.xml lists root URL', sitemapBody.includes(`<loc>${origin}/</loc>`), {
      hasRoot: sitemapBody.includes(`<loc>${origin}/</loc>`),
    });
    const missingFromSitemap = links.filter(
      (path) => !sitemapBody.includes(`<loc>${origin}${path}</loc>`),
    );
    check(
      '/sitemap.xml contains every deck URL',
      links.length > 0 && missingFromSitemap.length === 0,
      { expected: links.length, missing: missingFromSitemap },
    );

    const robots = await get(base, '/robots.txt');
    const robotsBody = robots.body ?? '';
    check('/robots.txt responds 200', robots.status === 200, {
      status: robots.status,
      contentType: robots.contentType,
    });
    check(
      '/robots.txt opens search and AI use but refuses training',
      robotsBody.includes('Content-Signal: search=yes, ai-input=yes, ai-train=no') &&
        /User-agent: GPTBot[\s\S]*?\nDisallow: \/\n/.test(robotsBody),
      {},
    );
    check('/robots.txt declares Sitemap', robotsBody.includes(`Sitemap: ${origin}/sitemap.xml`), {
      lines: robotsBody.trim().split(/\r?\n/),
    });
  },
  // Subscribers read /feed.xml: an Atom feed whose entries mirror the list page's cards, in order.
  async feed(base, check) {
    const origin = 'https://decks.lacolaco.net';
    const alternate = (html) =>
      [...html.matchAll(/<link\b([^>]*)>/gi)].some(
        ([, attrs]) =>
          /\brel=["']alternate["']/i.test(attrs) &&
          /\btype=["']application\/atom\+xml["']/i.test(attrs) &&
          /\bhref=["']\/feed\.xml["']/i.test(attrs),
      );
    const home = await get(base, '/');
    const cards = deckLinks(home.body ?? '');
    check('the list has deck cards', cards.length > 0, {
      status: home.status,
      count: cards.length,
    });
    check('list page links to /feed.xml', alternate(home.body ?? ''), {});
    if (cards.length > 0) {
      const deckPage = await get(base, cards[0]);
      check(`deck page ${cards[0]} links to /feed.xml`, alternate(deckPage.body ?? ''), {
        status: deckPage.status,
      });
    }

    const feed = await get(base, '/feed.xml');
    const xml = feed.body ?? '';
    check(
      '/feed.xml responds 200 with an XML content type',
      feed.status === 200 && /xml/i.test(feed.contentType ?? ''),
      {
        status: feed.status,
        contentType: feed.contentType,
      },
    );
    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((match) => match[1]);
    const head = xml.replace(/<entry>[\s\S]*?<\/entry>/g, '');
    check(
      '/feed.xml is an Atom feed with id, title, updated and author',
      /<feed\s[^>]*xmlns="http:\/\/www\.w3\.org\/2005\/Atom"/.test(head) &&
        ['id', 'title', 'updated', 'author'].every((tag) => new RegExp(`<${tag}>`).test(head)),
      { head: head.slice(0, 300) },
    );
    check(
      'the feed links to itself',
      /<link\b[^>]*\brel="self"[^>]*\bhref="https:\/\/decks\.lacolaco\.net\/feed\.xml"/.test(head),
      {},
    );
    const feedUpdated = head.match(/<updated>([^<]*)<\/updated>/)?.[1];
    const newestUpdated = entries[0]?.match(/<updated>([^<]*)<\/updated>/)?.[1];
    check(
      'the feed is updated when its newest entry is',
      Boolean(feedUpdated) && feedUpdated === newestUpdated,
      { feedUpdated, newestUpdated },
    );
    const links = entries.map((entry) => entry.match(/<link\b[^>]*\bhref="([^"]*)"/)?.[1]);
    const expected = cards.map((path) => `${origin}${path}`);
    check(
      'feed entries match the list cards in order',
      links.length === expected.length && links.every((link, index) => link === expected[index]),
      { entries: links.length, cards: expected.length, links, expected },
    );
    for (const link of links) {
      const path = link?.startsWith(origin) ? link.slice(origin.length) : undefined;
      const page = path ? await get(base, path) : undefined;
      check(`entry ${link} responds 200`, page?.status === 200, { status: page?.status });
    }
  },
  // The site name and the owner's icon show in the page, the feed, the tab, bookmarks and the home screen.
  async brand(base, check) {
    const name = 'lacolaco://decks';
    const angularDefaultFaviconMd5 = '05bcfe9a02b93e1c5a5da14bfda8c41f';
    const home = await get(base, '/');
    const html = home.body ?? '';
    const cards = deckLinks(html);
    check('the list has deck cards', cards.length > 0, { status: home.status });
    const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1].trim();
    check('list page heading is the site name', h1 === name, { h1 });
    const deckPage = cards.length > 0 ? await get(base, cards[0]) : undefined;
    const headerLink = deckPage?.body?.match(
      /<a\b[^>]*class="[^"]*\bsite-title\b[^"]*"[^>]*>([\s\S]*?)<\/a>/i,
    )?.[1];
    check('deck page header link is the site name', headerLink?.trim() === name, { headerLink });
    const feed = await get(base, '/feed.xml');
    check(
      'feed title is the site name',
      feed.body?.replace(/<entry>[\s\S]*?<\/entry>/g, '').match(/<title>([^<]*)<\/title>/)?.[1] ===
        name,
      { status: feed.status },
    );
    const linkTags = (page) => [...(page ?? '').matchAll(/<link\b([^>]*)>/gi)].map((m) => m[1]);
    const attr = (tag, key) => tag.match(new RegExp(`\\b${key}=["']([^"']*)["']`, 'i'))?.[1];
    for (const [label, page] of [
      ['list page', html],
      ['deck page', deckPage?.body],
    ]) {
      const tags = linkTags(page);
      const feedLink = tags.find((tag) => attr(tag, 'type') === 'application/atom+xml');
      check(
        `${label} feed link title is the site name`,
        attr(feedLink ?? '', 'title') === name,
        {},
      );
      for (const [rel, href] of [
        ['icon', '/favicon.ico'],
        ['apple-touch-icon', '/apple-touch-icon.png'],
        ['manifest', '/manifest.webmanifest'],
      ]) {
        check(
          `${label} has <link rel="${rel}" href="${href}">`,
          tags.some((tag) => attr(tag, 'rel') === rel && attr(tag, 'href') === href),
          {},
        );
      }
    }
    const fetchBytes = async (path) => {
      const response = await fetch(base + path, { redirect: 'manual' });
      return { response, bytes: Buffer.from(await response.arrayBuffer()) };
    };
    const favicon = await fetchBytes('/favicon.ico');
    const md5 = createHash('md5').update(favicon.bytes).digest('hex');
    check(
      '/favicon.ico is 200 image/x-icon or image/vnd.microsoft.icon',
      favicon.response.status === 200 &&
        /^image\/(x-icon|vnd\.microsoft\.icon)/.test(favicon.response.headers.get('content-type')),
      {
        status: favicon.response.status,
        contentType: favicon.response.headers.get('content-type'),
      },
    );
    check('/favicon.ico is not the Angular default', md5 !== angularDefaultFaviconMd5, { md5 });
    const manifestResponse = await fetchBytes('/manifest.webmanifest');
    const manifestType = manifestResponse.response.headers.get('content-type') ?? '';
    check(
      '/manifest.webmanifest is 200 with a manifest content type',
      manifestResponse.response.status === 200 &&
        /^application\/(manifest\+json|json)/.test(manifestType),
      { status: manifestResponse.response.status, contentType: manifestType },
    );
    const manifest = (() => {
      try {
        return JSON.parse(manifestResponse.bytes.toString('utf8'));
      } catch {
        return {};
      }
    })();
    check(
      'the manifest names the site and starts at /',
      manifest.name === name && manifest.short_name === name && manifest.start_url === '/',
      manifest,
    );
    const icons = manifest.icons ?? [];
    check(
      'the manifest lists icons of 192 and 512 px',
      ['192x192', '512x512'].every((size) => icons.some((icon) => icon.sizes === size)),
      { icons },
    );
    check(
      'the CSP allows the manifest',
      /(^|; )manifest-src 'self'(;|$)/.test(home.headers.get('content-security-policy') ?? ''),
      {},
    );
    for (const path of [
      '/favicon.ico',
      '/manifest.webmanifest',
      '/apple-touch-icon.png',
      ...icons.map((icon) => icon.src),
    ]) {
      const file = await get(base, path);
      check(`${path} is cached for a day`, file.cacheControl === 'public, max-age=86400', {
        cacheControl: file.cacheControl,
      });
    }
    for (const path of ['/apple-touch-icon.png', ...icons.map((icon) => icon.src)]) {
      const png = await fetchBytes(path);
      check(
        `${path} is 200 image/png`,
        png.response.status === 200 && png.response.headers.get('content-type') === 'image/png',
        { status: png.response.status, contentType: png.response.headers.get('content-type') },
      );
    }
  },
  // Every page ends with one footer holding the copyright only; the header links to the feed and describes the site.
  async footer(base, check) {
    const home = await get(base, '/');
    const cards = deckLinks(home.body ?? '');
    check('the list has deck cards', cards.length > 0, { status: home.status });
    const pages = [
      ['list page', home],
      ['deck page', cards.length > 0 ? await get(base, cards[0]) : undefined],
      ['unknown URL', await get(base, '/no-such-page')],
    ];
    for (const [label, page] of pages) {
      const html = page?.body ?? '';
      const footers = [...html.matchAll(/<footer\b[^>]*>([\s\S]*?)<\/footer>/gi)].map((m) => m[1]);
      check(`${label} has exactly one footer`, footers.length === 1, { footers: footers.length });
      check(`${label} footer has no links`, !/<a\b/i.test(footers[0] ?? ''), {});
      const header = html.match(/<header\b[^>]*>([\s\S]*?)<\/header>/i)?.[1] ?? '';
      const feedLinks = [...header.matchAll(/<a\b([^>]*)>/gi)].filter((m) =>
        /\bhref="\/feed\.xml"/.test(m[1]),
      );
      check(
        `${label} header has one link to /feed.xml labelled Feed`,
        feedLinks.length === 1 && /\baria-label="Feed"/.test(feedLinks[0][1]),
        { feedLinks: feedLinks.length },
      );
      const tagline = header.match(
        /<span\b[^>]*class="[^"]*\bsite-tagline\b[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
      )?.[1];
      check(`${label} header describes the site`, tagline?.trim() === 'lacolacoの発表資料置き場', {
        tagline,
      });
      check(
        `${label} footer has the copyright`,
        /<small\b[^>]*>\s*©\s*lacolaco\s*<\/small>/.test(footers[0] ?? ''),
        {},
      );
    }
    const feed = await get(base, '/feed.xml');
    check(
      '/feed.xml answers 200 with an XML content type and an Atom body',
      feed.status === 200 &&
        /xml/i.test(feed.contentType ?? '') &&
        /<feed\s[^>]*xmlns="http:\/\/www\.w3\.org\/2005\/Atom"/.test(feed.body ?? ''),
      { status: feed.status, contentType: feed.contentType },
    );
    const main = (home.body ?? '').match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? '';
    check(
      'the list body does not repeat the site description',
      !main.includes('lacolacoの発表資料置き場'),
      {},
    );
  },
  // Pasting a URL into a social network or chat shows a card: the Open Graph and Twitter tags of every page.
  async social(base, check) {
    const origin = 'https://decks.lacolaco.net';
    const fetchBytes = async (path) => {
      const response = await fetch(base + path, { redirect: 'manual' });
      return { response, bytes: Buffer.from(await response.arrayBuffer()) };
    };
    const home = await get(base, '/');
    const cards = deckCards(home.body ?? '');
    check('list page responds 200 with deck cards', home.status === 200 && cards.length > 0, {
      status: home.status,
      cards: cards.length,
    });
    const pages = [
      {
        path: '/',
        html: home.body ?? '',
        title: 'lacolaco://decks',
        url: `${origin}/`,
        type: 'website',
      },
    ];
    for (const card of cards) {
      const page = await get(base, card.path);
      pages.push({
        path: card.path,
        html: page.body ?? '',
        title: card.title,
        url: `${origin}${card.path}`,
        type: 'article',
      });
    }
    for (const page of pages) {
      const metas = socialMetas(page.html);
      const one = (key) => metas.filter((meta) => meta.key === key).map((meta) => meta.content);
      const keys = [...new Set(metas.map((meta) => meta.key))];
      const duplicated = keys.filter((key) => one(key).length !== 1);
      const isList = page.path === '/';
      const required = isList
        ? ['og:type', 'og:title', 'og:url', 'og:site_name', 'og:description', 'twitter:card']
        : [
            'og:type',
            'og:title',
            'og:url',
            'og:site_name',
            'og:image',
            'article:published_time',
            'twitter:card',
          ];
      const missing = required.filter((key) => !keys.includes(key));
      check(
        `${page.path} has each social tag exactly once`,
        duplicated.length === 0 && missing.length === 0,
        {
          duplicated,
          missing,
        },
      );
      check(`${page.path} og:type is ${page.type}`, one('og:type')[0] === page.type, {
        ogType: one('og:type'),
      });
      check(`${page.path} og:title is the card title`, one('og:title')[0] === page.title, {
        ogTitle: one('og:title'),
        expected: page.title,
      });
      const canonical = canonicalLinks(page.html);
      check(
        `${page.path} og:url equals the canonical link`,
        canonical.length === 1 && one('og:url')[0] === canonical[0] && canonical[0] === page.url,
        { ogUrl: one('og:url'), canonical },
      );
      check(
        `${page.path} og:site_name is lacolaco://decks`,
        one('og:site_name')[0] === 'lacolaco://decks',
        {
          siteName: one('og:site_name'),
        },
      );
      check(
        `${page.path} twitter:card is ${isList ? 'summary' : 'summary_large_image'}`,
        one('twitter:card')[0] === (isList ? 'summary' : 'summary_large_image'),
        { card: one('twitter:card') },
      );
      if (isList) {
        check(
          '/ has no og:image',
          keys.every((key) => !key.startsWith('og:image')),
          { keys },
        );
        check(
          '/ og:description is the meta description',
          one('og:description')[0] === metaDescriptions(page.html)[0],
          { ogDescription: one('og:description'), description: metaDescriptions(page.html) },
        );
        continue;
      }
      const descriptions = metaDescriptions(page.html);
      check(
        `${page.path} og:description is present and equals the meta description`,
        one('og:description').length === 1 &&
          descriptions.length === 1 &&
          one('og:description').every((content, index) => content === descriptions[index]),
        { ogDescription: one('og:description'), descriptions },
      );
      check(
        `${page.path} article:published_time is an ISO date-time`,
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(one('article:published_time')[0] ?? ''),
        { publishedTime: one('article:published_time') },
      );
      const image = one('og:image')[0] ?? '';
      const imagePath = image.startsWith(`${origin}/`) ? image.slice(origin.length) : null;
      check(`${page.path} og:image is an absolute ${origin}/ URL`, imagePath !== null, { image });
      if (imagePath !== null) {
        const file = await fetchBytes(imagePath);
        const contentType = file.response.headers.get('content-type') ?? '';
        check(
          `${page.path} og:image answers 200 with an image content type`,
          file.response.status === 200 && contentType.startsWith('image/') && file.bytes.length > 0,
          { image, status: file.response.status, contentType },
        );
      }
    }
  },
  // An unknown URL answers 404 with a page in the site's look: header, a link back to the list, noindex.
  async notfound(base, check) {
    const name = 'lacolaco://decks';
    const home = await get(base, '/');
    const csp = home.headers.get('content-security-policy') ?? '';
    const canonical = deckLinks(home.body ?? '')[0];
    check('the list has a deck and a CSP', Boolean(canonical && csp), { status: home.status });
    const securityNames = [
      'content-security-policy',
      'strict-transport-security',
      'x-content-type-options',
      'referrer-policy',
      'permissions-policy',
    ];
    const paths = ['/no-such-page', '/a/b/c', '/no-such-deck-zzzzzzzz', '/no-such-page?x=1&y=2'];
    for (const path of paths) {
      const page = await get(base, path);
      const html = page.body ?? '';
      const title = pageTitle(html);
      const robots = [...html.matchAll(/<meta\b([^>]*)>/gi)]
        .map((match) => match[1])
        .filter((attrs) => /\bname=["']robots["']/i.test(attrs))
        .map((attrs) => attrs.match(/\bcontent=["']([^"']*)["']/i)?.[1]);
      check(
        `${path} responds 404 with text/html`,
        page.status === 404 && /^text\/html/i.test(page.contentType ?? ''),
        {
          status: page.status,
          contentType: page.contentType,
        },
      );
      const header = html.match(
        /<a\b[^>]*class="[^"]*\bsite-title\b[^"]*"[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/i,
      );
      check(
        `${path} shows the site name in a header that links to /`,
        header?.[1] === '/' && header[2].trim() === name,
        { href: header?.[1], text: header?.[2].trim() },
      );
      check(
        `${path} links back to the list`,
        /<main\b[\s\S]*<a\b[^>]*href="\/"[^>]*>[\s\S]*?<\/a>/i.test(html),
        {},
      );
      check(
        `${path} has a title that is not a page title`,
        Boolean(title) &&
          title !== name &&
          !deckCards(home.body ?? '').some((card) => card.title === title),
        { title },
      );
      check(`${path} has no og: tag`, !/\b(?:property|name)=["']og:/i.test(html), {});
      check(
        `${path} has the same Cache-Control as the list page`,
        Boolean(home.cacheControl) && page.cacheControl === home.cacheControl,
        { page: page.cacheControl, list: home.cacheControl },
      );
      check(`${path} is noindex`, robots.length === 1 && /noindex/i.test(robots[0] ?? ''), {
        robots,
      });
      check(`${path} has no canonical link`, canonicalLinks(html).length === 0, {
        canonicals: canonicalLinks(html),
      });
      const mismatched = securityNames.filter(
        (header) => page.headers.get(header) !== home.headers.get(header),
      );
      check(
        `${path} carries the same security headers as the list page`,
        !mismatched.length && Boolean(csp),
        { mismatched },
      );
      for (const match of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
        if (/\bsrc=|application\/(?:ld\+)?json/.test(match[1])) {
          continue;
        }
        const hash = createHash('sha256').update(match[2]).digest('base64');
        check(`${path} inline script ${hash} is in the CSP`, csp.includes(`'sha256-${hash}'`), {});
      }
    }
    const head = await get(base, '/a/b/c', 'HEAD');
    check(
      'HEAD of an unknown path responds 404 without a body',
      head.status === 404 && !head.body,
      {
        status: head.status,
        contentType: head.contentType,
      },
    );
    if (canonical) {
      const deck = await get(base, canonical);
      check(`the real deck ${canonical} still responds 200`, deck.status === 200, {
        status: deck.status,
      });
      const old = await get(base, `/wrong-slug-${canonical.slice(-8)}`);
      check(
        `an old-style URL still redirects 308 to ${canonical}`,
        old.status === 308 && old.location === canonical,
        {
          status: old.status,
          location: old.location,
        },
      );
    }
    const post = await get(base, '/no-such-page', 'POST');
    check('POST to an unknown path still responds 405', post.status === 405, {
      status: post.status,
    });
  },
  // The Worker stores events only from pages of the site. The accepted case writes a data point, so it
  // runs against a local instance only; the live dataset holds visitors' events alone.
  async events(base, check) {
    const post = async (body, origin) => {
      const response = await fetch(`${base}/api/events`, {
        method: 'POST',
        headers: { Origin: origin },
        body,
      });
      return response.status;
    };
    const pageView = JSON.stringify({ name: 'page_view', path: '/' });
    const cases = [
      ['another origin is refused', pageView, 'https://example.com', 403],
      ['an unknown event name is refused', JSON.stringify({ name: 'x', path: '/' }), base, 400],
      [
        'a path outside the site is refused',
        JSON.stringify({ name: 'page_view', path: 'x' }),
        base,
        400,
      ],
      ['a body that is not JSON is refused', 'x', base, 400],
      [
        'an oversized body is refused',
        JSON.stringify({ name: 'page_view', path: '/', pad: 'a'.repeat(2000) }),
        base,
        400,
      ],
    ];
    if (new URL(base).hostname === 'localhost') {
      cases.push(['an event from a page of the site is stored', pageView, base, 204]);
    }
    for (const [title, body, origin, expected] of cases) {
      const status = await post(body, origin);
      check(title, status === expected, { status, expected });
    }
    const read = await get(base, '/api/events');
    check('GET is not allowed', read.status === 405, { status: read.status });
  },
  // The admin screen and its API answer 403 without a valid Access token; with one, a deck registered through the form shows up
  // everywhere without a restart. Registering writes to D1 and R2, so it runs against the local instance only, and it removes what it added.
  async admin(base, check) {
    const state = readState();
    const local = Boolean(state?.issuer) && base === state.url;
    const home = await get(base, '/');
    check('no page links to /admin', !/href="\/admin/.test(home.body ?? ''), {
      status: home.status,
    });
    const sitemap = await get(base, '/sitemap.xml');
    check('the sitemap does not list /admin', !(sitemap.body ?? '').includes('/admin'), {});
    const origin = { Origin: base };
    const without = await get(base, '/admin');
    const withoutApi = await get(base, '/admin/api/decks', 'POST', { headers: origin });
    const withoutPurge = await get(base, '/admin/api/cache/purge', 'POST', { headers: origin });
    if (!local) {
      // Access answers a visitor without a session with a redirect to its login (or 403); nothing of the page shows.
      for (const response of [without, withoutApi, withoutPurge]) {
        check(
          `${response.path} does not answer a visitor without a session`,
          [302, 403].includes(response.status) && !/Add (a )?deck/.test(response.body ?? ''),
          { status: response.status, location: response.location },
        );
      }
      return;
    }

    const aud = await accessAudience();
    const issueToken = async (query = '') =>
      (await fetch(`${state.issuer.url}/token?aud=${aud}${query}`)).text();
    const withToken = (token, extra = {}) => ({
      'Cf-Access-Jwt-Assertion': token,
      ...extra,
    });

    check('/admin without a token answers 403', without.status === 403, { status: without.status });
    check('POST /admin/api/decks without a token answers 403', withoutApi.status === 403, {
      status: withoutApi.status,
    });
    check('POST /admin/api/cache/purge without a token answers 403', withoutPurge.status === 403, {
      status: withoutPurge.status,
    });
    const badTokens = {
      'a token that is not a token': 'x.y.z',
      'a token for another application': await issueToken('').then(() =>
        fetch(`${state.issuer.url}/token?aud=another-application`).then((r) => r.text()),
      ),
      'an expired token': await issueToken('&expires=-60'),
      'a token signed with an unknown key': await issueToken('&signer=other'),
    };
    for (const [label, token] of Object.entries(badTokens)) {
      for (const [path, method] of [
        ['/admin', 'GET'],
        ['/admin/api/decks', 'POST'],
      ]) {
        const response = await get(base, path, method, { headers: withToken(token, origin) });
        check(`${method} ${path} with ${label} answers 403`, response.status === 403, {
          status: response.status,
        });
      }
    }

    const token = await issueToken();
    const page = await get(base, '/admin', 'GET', { headers: withToken(token) });
    check('/admin with a valid token answers 200', page.status === 200, { status: page.status });
    check(
      '/admin is noindex in the header and the page',
      page.headers.get('x-robots-tag') === 'noindex' &&
        /<meta[^>]+name="robots"[^>]+content="noindex"/.test(page.body ?? ''),
      { xRobotsTag: page.headers.get('x-robots-tag') },
    );
    check('/admin is not cached', page.cacheControl === 'private, no-store', {
      cacheControl: page.cacheControl,
    });
    check(
      '/admin lists the decks with a link to the registration page',
      /href="\/admin\/decks\/new"/.test(page.body ?? ''),
      {},
    );
    const registration = await get(base, '/admin/decks/new', 'GET', { headers: withToken(token) });
    check(
      '/admin/decks/new has the form with a label for the title',
      registration.status === 200 &&
        /<form\b/.test(registration.body ?? '') &&
        /<label[^>]+for="title"/.test(registration.body ?? ''),
      { status: registration.status },
    );
    const other = await get(base, '/admin/other', 'GET', { headers: withToken(token) });
    check('another path under /admin answers 404 with a valid token', other.status === 404, {
      status: other.status,
    });

    // The local runtime has no Workers Cache, so a purge has nothing to do and reports success.
    const purge = async (method = 'POST', headers = withToken(token, origin)) => {
      const response = await fetch(`${base}/admin/api/cache/purge`, { method, headers });
      return { status: response.status, json: await response.json().catch(() => null) };
    };
    const foreignPurge = await purge('POST', withToken(token, { Origin: 'https://example.com' }));
    check('a purge from another origin answers 403', foreignPurge.status === 403, {
      status: foreignPurge.status,
    });
    const getPurge = await purge('GET');
    check('GET of the purge API answers 405', getPurge.status === 405, { status: getPurge.status });
    const purged = await purge();
    check(
      'a purge with a valid token answers 200 {purged: true}',
      purged.status === 200 && purged.json?.purged === true,
      { status: purged.status, json: purged.json },
    );

    const post = async (form, headers = withToken(token, origin)) => {
      const response = await fetch(`${base}/admin/api/decks`, {
        method: 'POST',
        headers,
        body: form,
      });
      return { status: response.status, json: await response.json().catch(() => null) };
    };
    const slidesForm = (extra = {}) => {
      const form = new FormData();
      for (const [name, value] of Object.entries({
        title: 'Verify admin',
        slug: 'verify-admin',
        publishedDate: '2026-12-01',
        kind: 'google-slides',
        slidesUrl: '',
        ...extra,
      })) {
        form.set(name, value);
      }
      return form;
    };

    const foreign = await post(slidesForm(), withToken(token, { Origin: 'https://example.com' }));
    check('a request from another origin answers 403', foreign.status === 403, {
      status: foreign.status,
    });
    const invalid = await post(
      slidesForm({ title: ' ', slug: 'Bad Slug', publishedDate: '2026-02-30', slidesUrl: 'x' }),
    );
    check(
      'invalid fields answer 400 with the field of each error',
      invalid.status === 400 &&
        ['publishedDate', 'slidesUrl', 'slug', 'title'].join() ===
          (invalid.json?.errors ?? [])
            .map((error) => error.field)
            .sort()
            .join(),
      { status: invalid.status, errors: invalid.json?.errors },
    );
    const notPdf = new FormData();
    for (const [name, value] of slidesForm({ kind: 'pdf' })) {
      notPdf.set(name, value);
    }
    notPdf.set('pdf', new Blob(['<html>'], { type: 'application/pdf' }), 'x.pdf');
    notPdf.set('thumbnail', new Blob([tinyPng()], { type: 'image/png' }), 'x.png');
    const notPdfResult = await post(notPdf);
    check(
      'a file that is not a PDF answers 400 for the pdf field',
      notPdfResult.status === 400 && notPdfResult.json?.errors?.[0]?.field === 'pdf',
      { status: notPdfResult.status, errors: notPdfResult.json?.errors },
    );

    const suffix = Math.random().toString(16).slice(2, 8);
    const registered = [];
    const assets = join(import.meta.dirname, 'assets.mjs');
    const seed = readFileSync(join(root, 'migrations/0002_seed_decks.sql'), 'utf8');
    const presentationId = seed.match(/"kind":"google-slides","presentationId":"([\w-]+)"/)?.[1];
    try {
      // The presentation of an existing deck with a resource key of its own: the source differs, so it is not a duplicate,
      // and Google serves the same public preview.
      const slidesUrl = `https://docs.google.com/presentation/d/${presentationId}/edit?resourcekey=verify-admin-${suffix}`;
      const slidesTitle = `Verify admin slides ${suffix}`;
      const slides = await post(slidesForm({ title: slidesTitle, slidesUrl }));
      check(
        'a Google Slides deck is registered (201) and the cached pages are purged',
        slides.status === 201 && Boolean(slides.json?.path) && slides.json?.cachePurged === true,
        {
          status: slides.status,
          json: slides.json,
        },
      );
      if (slides.json?.path) {
        registered.push({ title: slidesTitle, path: slides.json.path, kind: 'google-slides' });
      }
      const duplicate = await post(
        slidesForm({ title: `Verify admin duplicate ${suffix}`, slidesUrl }),
      );
      check(
        'the same presentation is refused (409) for the slidesUrl field',
        duplicate.status === 409 && duplicate.json?.errors?.[0]?.field === 'slidesUrl',
        { status: duplicate.status, errors: duplicate.json?.errors },
      );

      const pdfTitle = `Verify admin pdf ${suffix}`;
      const pdfForm = slidesForm({ title: pdfTitle, kind: 'pdf', slug: 'verify-admin-pdf' });
      pdfForm.set(
        'pdf',
        new Blob([minimalPdf()], { type: 'application/pdf' }),
        '../../evil name.pdf',
      );
      pdfForm.set('thumbnail', new Blob([tinyPng()], { type: 'image/png' }), 'x.png');
      const pdf = await post(pdfForm);
      check(
        'a PDF deck is registered (201) and the cached pages are purged',
        pdf.status === 201 && Boolean(pdf.json?.path) && pdf.json?.cachePurged === true,
        {
          status: pdf.status,
          json: pdf.json,
        },
      );
      if (pdf.json?.path) {
        registered.push({ title: pdfTitle, path: pdf.json.path, kind: 'pdf' });
      }

      const absolute = (path) => `https://decks.lacolaco.net${path}`;
      const fetched = {
        list: await get(base, '/'),
        sitemap: await get(base, '/sitemap.xml'),
        feed: await get(base, '/feed.xml'),
      };
      for (const deck of registered) {
        const urlId = deck.path.slice(-8);
        const card = deckCards(fetched.list.body ?? '').find((entry) => entry.path === deck.path);
        check(`${deck.path} is on the list`, card?.title === deck.title, { card });
        const detail = await get(base, deck.path);
        check(
          `${deck.path} has its page`,
          detail.status === 200 && pageTitle(detail.body ?? '') === deck.title,
          {
            status: detail.status,
            title: pageTitle(detail.body ?? ''),
          },
        );
        check(
          `${deck.path} is in the sitemap`,
          (fetched.sitemap.body ?? '').includes(`<loc>${absolute(deck.path)}</loc>`),
          {},
        );
        check(`${deck.path} is in the feed`, (fetched.feed.body ?? '').includes(deck.title), {});
        const redirect = await get(base, `/wrong-slug-${urlId}`);
        check(
          `${deck.path} has the redirect from another spelling`,
          redirect.status === 308 && redirect.location === deck.path,
          {
            status: redirect.status,
            location: redirect.location,
          },
        );
        const stem = deck.path.slice(1);
        const thumbnailPath = deck.kind === 'pdf' ? `/pdf/${stem}.png` : `/thumbnails/${urlId}.png`;
        const thumbnail = await get(base, thumbnailPath);
        check(
          `${thumbnailPath} is an image`,
          thumbnail.status === 200 && Boolean(thumbnail.contentType?.startsWith('image/')),
          { status: thumbnail.status, contentType: thumbnail.contentType },
        );
        check(
          `${deck.path} card shows ${thumbnailPath}`,
          (fetched.list.body ?? '').includes(`src="${thumbnailPath}"`),
          {},
        );
        if (deck.kind === 'pdf') {
          const file = await fetch(`${base}/pdf/${stem}.pdf`);
          const bytes = Buffer.from(await file.arrayBuffer());
          check(
            `/pdf/${stem}.pdf is the uploaded PDF under a name from the slug and id`,
            file.status === 200 &&
              file.headers.get('content-type') === 'application/pdf' &&
              bytes.equals(minimalPdf()),
            { status: file.status, contentType: file.headers.get('content-type') },
          );
        }
      }
    } finally {
      for (const deck of registered) {
        execFileSync('node', [assets, 'remove-deck', deck.path.slice(-8)], { stdio: 'inherit' });
      }
      // A deck removed in D1 stays in Workers Cache until a purge; this is the call that follows such a removal.
      const afterRemoval = await purge();
      check('the purge after removing the decks answers 200', afterRemoval.status === 200, {
        status: afterRemoval.status,
      });
    }
    for (const deck of registered) {
      const list = await get(base, '/');
      check(
        `${deck.path} is gone after removal`,
        !(list.body ?? '').includes(deck.path) && (await get(base, deck.path)).status === 404,
        {},
      );
    }
  },
  // The site has a dark scheme, applies the stored choice before first paint and offers a toggle on every page.
  async theme(base, check) {
    const home = await get(base, '/');
    const html = home.body ?? '';
    const csp = home.headers.get('content-security-policy') ?? '';
    const cards = deckLinks(html);
    check('the list has deck cards', cards.length > 0, { status: home.status });
    const stylesheets = [
      ...html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"/g),
    ].map((match) => match[1]);
    const css = (
      await Promise.all(stylesheets.map((href) => get(base, new URL(href, `${base}/`).pathname)))
    )
      .map((file) => file.body ?? '')
      .join('\n');
    check('the built CSS has dark values for the colour tokens', /--bg:\s*light-dark\(/.test(css), {
      stylesheets,
    });
    check('the built CSS declares color-scheme', /color-scheme:\s*light dark/.test(css), {});
    check(
      'the built CSS lets data-theme override the OS setting',
      /\[data-theme=["']?dark["']?\]/.test(css) && /\[data-theme=["']?light["']?\]/.test(css),
      {},
    );
    const head = html.match(/<head>([\s\S]*?)<\/head>/)?.[1] ?? '';
    const themeScript = [...head.matchAll(/<script>([\s\S]*?)<\/script>/g)]
      .map((match) => match[1])
      .find((code) => code.includes("localStorage.getItem('theme')"));
    check('index.html carries the inline theme script in <head>', Boolean(themeScript), {});
    if (themeScript) {
      const hash = createHash('sha256').update(themeScript).digest('base64');
      check(
        'the CSP of the list page lists the theme script hash',
        csp.includes(`'sha256-${hash}'`),
        {
          hash,
        },
      );
    }
    for (const [label, path] of [
      ['list page', '/'],
      ['first deck page', cards[0]],
      ['last deck page', cards.at(-1)],
      ['unknown URL (404 page)', '/no-such-page'],
    ]) {
      const page = path ? await get(base, path) : undefined;
      check(
        `${label} has the theme menu button`,
        /<button\b(?=[^>]*\bclass="[^"]*\btheme-button\b)(?=[^>]*\baria-label="Theme")(?=[^>]*\baria-haspopup="menu")[^>]*>/.test(
          page?.body ?? '',
        ),
        { path, status: page?.status },
      );
    }
    const missing = await get(base, '/no-such-page');
    check(
      'the 404 page carries the inline theme script of index.html',
      Boolean(themeScript) && (missing.body ?? '').includes(themeScript),
      { status: missing.status },
    );
  },
};

async function http() {
  const base = baseUrl();
  const selected = option('feature') ? [option('feature')] : Object.keys(journeys);
  mkdirSync(evidenceDir, { recursive: true });
  let failed = 0;
  for (const feature of selected) {
    if (!journeys[feature]) {
      throw new Error(`Unknown feature "${feature}". Known: ${Object.keys(journeys).join(', ')}`);
    }
    const checks = [];
    const check = (name, pass, observed) => {
      const { body: _body, headers: _headers, ...rest } = observed ?? {};
      checks.push({ name, pass, observed: rest });
    };
    await journeys[feature](base, check);
    const failures = checks.filter((entry) => !entry.pass);
    failed += failures.length;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = join(evidenceDir, `${stamp}-${feature}.json`);
    writeFileSync(file, JSON.stringify({ feature, base, checks }, null, 2));
    console.log(
      `${failures.length === 0 ? 'PASS' : 'FAIL'} ${feature}: ${checks.length - failures.length}/${checks.length} checks, evidence ${file}`,
    );
    for (const failure of failures) {
      console.log(`  FAILED ${failure.name} ${JSON.stringify(failure.observed)}`);
    }
  }
  process.exitCode = failed === 0 ? 0 : 1;
}

async function stop() {
  const state = readState();
  if (!state) {
    console.log('No instance recorded.');
    return;
  }
  const messages = [];
  for (const [label, entry] of [
    ['pid', state],
    ['Access issuer pid', state.issuer],
    ['admin proxy pid', state.adminProxy],
  ]) {
    if (!entry) {
      continue;
    }
    const groupAlive = () => isAlive(-entry.pid);
    // A live leader with another start time is an unrelated process that reused the pid: leave it alone.
    const reused = isAlive(entry.pid) && startTime(entry.pid) !== entry.started;
    if (!reused && groupAlive()) {
      process.kill(-entry.pid, 'SIGTERM');
      const deadline = Date.now() + 10_000;
      while (groupAlive() && Date.now() < deadline) {
        await new Promise((done) => setTimeout(done, 200));
      }
      if (groupAlive()) {
        process.kill(-entry.pid, 'SIGKILL');
      }
    }
    messages.push(
      reused
        ? `Recorded ${label} was reused by another process; nothing killed`
        : `Stopped ${label} ${entry.pid}`,
    );
  }
  rmSync(statePath);
  rmSync(logPath, { force: true });
  rmSync(join(runDir, 'access-issuer.log'), { force: true });
  rmSync(join(runDir, 'admin-proxy.log'), { force: true });
  console.log(`${messages.join('. ')}. Evidence kept in ${evidenceDir}`);
}

const commands = { launch, doctor, http, stop };
if (!commands[command]) {
  console.error(
    `Usage: control.mjs <launch|doctor|http|stop> [--base <url>] [--feature <${Object.keys(journeys).join('|')}>]`,
  );
  process.exit(2);
}
await commands[command]();
// Unread response bodies keep sockets open; exit explicitly with the code the command set.
process.exit(process.exitCode ?? 0);
