// Regenerates legacy slides.com / reveal.js decks into public/pdf/<name>.pdf
// and renders page-1 PNG thumbnails alongside them (public/pdf/<name>.png).
//
// Dependencies (declared in package.json):
//   - playwright-core (devDependency)
//   - pdf-lib (devDependency)
//   - pdfjs-dist (dependency)
//   - Google Chrome at CHROME_PATH (default: its macOS location)
//
// Usage:
//   node scripts/convert-pdfs.mjs [deck-name...]
//   node scripts/convert-pdfs.mjs --thumbnails-only [deck-name...]

import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { PDFDocument } from 'pdf-lib';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'public', 'pdf');
const RESULTS_PATH = path.join(ROOT_DIR, '.cache', 'pdf-conversion-results.json');
const PDFJS_BUILD_DIR = path.join(ROOT_DIR, 'node_modules', 'pdfjs-dist', 'build');
const CHROME_PATH =
  process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const THUMBNAIL_WIDTH = 800;

const SLIDES_COM_DECKS = [
  'devfest-tokyo-2018-angular',
  'angular-ivy-and-beyond-20180619',
  'infragistics-distinct-why-angular',
  'angular-webcomponents-20180423',
  'manabiya-2018-the-angular-world',
  'nodefest2017-ssr-with-angular',
  '201710_ng-japan-meetup',
  'html5conf-2017',
  '2017-09-14_sw-lifecycle',
  'nodeschool-angular-pwa',
  'ng-fukuoka-platform',
  'mobile-conf-angular-on-mobile',
  'light-ts-loader',
  'first-step-to-angular-land',
];

// Decks authored at 960px wide whose slides.com deck size is 1280x720: every slide's content sits in the
// left 960px, so the 16:9 page shows it off-centre. Keep the left part of each page (in PDF points).
const CROP_WIDTH_PT = {
  // 32px page margin + 960px content + 32px margin = 1024px = 768pt
  'light-ts-loader': 768,
};

const EXTRA_REVEAL_DECKS = [
  {
    name: 'a-way-for-happy-angular-days',
    url: 'https://lacolaco.github.io/slides/a-way-for-happy-angular-days/?print-pdf',
    fixOverflow: true,
  },
];

async function waitForImages(page, timeoutMs = 8000) {
  await page.evaluate(async (limit) => {
    const imgs = Array.from(document.querySelectorAll('img'));
    await Promise.race([
      Promise.all(
        imgs.map((img) => {
          if (img.complete) return Promise.resolve();
          return new Promise((resolve) => {
            img.addEventListener('load', resolve, { once: true });
            img.addEventListener('error', resolve, { once: true });
          });
        }),
      ),
      new Promise((resolve) => setTimeout(resolve, limit)),
    ]);
  }, timeoutMs);
}

async function waitForRevealReady(page) {
  await page.evaluate(async () => {
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }
    if (window.Reveal && typeof window.Reveal.isReady === 'function' && !window.Reveal.isReady()) {
      await new Promise((resolve) => {
        window.Reveal.addEventListener('ready', resolve, { once: true });
        setTimeout(resolve, 5000);
      });
    }
  });
}

async function convertRevealDeck(browser, { name, url, isSlidesCom, fixOverflow }) {
  const outPath = path.join(OUT_DIR, `${name}.pdf`);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

  try {
    if (isSlidesCom) {
      // Force pdfSeparateFragments: false before slides.com initializes Reveal
      await page.addInitScript(() => {
        let revealRef;
        Object.defineProperty(window, 'Reveal', {
          configurable: true,
          get() {
            return revealRef;
          },
          set(val) {
            revealRef = val;
            if (val && typeof val.initialize === 'function') {
              const origInit = val.initialize.bind(val);
              val.initialize = (cfg) => origInit({ ...cfg, pdfSeparateFragments: false });
            }
            if (val && typeof val.configure === 'function') {
              const origCfg = val.configure.bind(val);
              val.configure = (cfg) => origCfg({ ...cfg, pdfSeparateFragments: false });
            }
          },
        });
      });
    }

    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {
      // Proceed if third-party assets timed out networkidle; verify images separately
    });
    await page.waitForTimeout(1000);
    await waitForRevealReady(page);
    await waitForImages(page);

    await page.addStyleTag({
      content: `
        .embed-footer,
        .made-with-slides,
        .controls,
        .progress,
        #onetrust-banner-sdk,
        [class*="cookie-banner"],
        [id*="cookie"] {
          display: none !important;
        }
        /* Restore <img> when slides.com inline-SVG replacement fails (e.g. CORS) */
        [data-inline-svg]:not(:has(> svg)) > img {
          display: block !important;
        }
      `,
    });

    await page.emulateMedia({ media: 'print' });

    if (fixOverflow) {
      // Legacy reveal.js (2016) pdf.css allows tall sections to spill onto a second page,
      // applies negative left margins on .deck-slide that clip in 1056px print pages,
      // and puts page-break-after: always on the final section (causing a trailing blank page).
      await page.addStyleTag({
        content: `
          .reveal .deck-slide hgroup,
          .reveal .deck-slide .profile {
            margin-left: 0 !important;
          }
          .reveal .deck-slide hgroup {
            margin-top: 2.5em !important;
          }
          .reveal .deck-slide h1 {
            margin-top: 0 !important;
          }
        `,
      });
      await page.evaluate(() => {
        const pageH = 770;
        const maxContentH = 700;
        const secs = Array.from(document.querySelectorAll('.reveal .slides section')).filter(
          (s) => !s.querySelector('section'),
        );
        for (const s of secs) {
          const rect = s.getBoundingClientRect();
          if (rect.height > maxContentH) {
            const imgs = Array.from(s.querySelectorAll('img'));
            if (imgs.length > 0) {
              for (const img of imgs) {
                const ih = img.getBoundingClientRect().height;
                if (ih > 300) {
                  img.style.maxHeight = '480px';
                  img.style.width = 'auto';
                }
              }
            }
            const afterRect = s.getBoundingClientRect();
            if (afterRect.height > maxContentH) {
              const scale = maxContentH / afterRect.height;
              s.style.zoom = String(scale);
            }
            const bg = s.querySelector('.slide-background');
            if (bg) {
              bg.style.height = `${pageH}px`;
            }
            s.style.top = '35px';
          }
        }
      });
    }

    await page.waitForTimeout(300);

    const diagnostics = await page.evaluate(() => {
      const totalSlides =
        window.Reveal && typeof window.Reveal.getTotalSlides === 'function'
          ? window.Reveal.getTotalSlides()
          : null;
      const pdfPages = document.querySelectorAll('.pdf-page').length;
      const brokenImgs = Array.from(document.querySelectorAll('img'))
        .filter((i) => i.complete && i.naturalWidth === 0)
        .map((i) => i.src);
      const deferredIframes = Array.from(document.querySelectorAll('iframe[data-src]')).map((f) =>
        f.getAttribute('data-src'),
      );
      const nonVisibleFrags = Array.from(document.querySelectorAll('.fragment')).filter(
        (f) => !f.classList.contains('visible') && !f.classList.contains('fade-out'),
      ).length;
      return { totalSlides, pdfPages, brokenImgs, deferredIframes, nonVisibleFrags };
    });

    await page.pdf({
      path: outPath,
      preferCSSPageSize: true,
      printBackground: true,
      displayHeaderFooter: false,
    });

    let pdfBytes = await fs.readFile(outPath);
    const pdfDoc = await PDFDocument.load(pdfBytes);
    // Legacy reveal.js 2016 pdf.css puts page-break-after: always on the final <section>,
    // emitting one trailing empty page; drop it while keeping the final slide intact.
    if (
      fixOverflow &&
      diagnostics.totalSlides &&
      pdfDoc.getPageCount() === diagnostics.totalSlides + 1
    ) {
      pdfDoc.removePage(pdfDoc.getPageCount() - 1);
      pdfBytes = Buffer.from(await pdfDoc.save());
      await fs.writeFile(outPath, pdfBytes);
    }
    const cropWidth = CROP_WIDTH_PT[name];
    if (cropWidth) {
      for (const pdfPage of pdfDoc.getPages()) {
        const { height } = pdfPage.getSize();
        pdfPage.setMediaBox(0, 0, cropWidth, height);
        pdfPage.setCropBox(0, 0, cropWidth, height);
      }
      pdfBytes = Buffer.from(await pdfDoc.save());
      await fs.writeFile(outPath, pdfBytes);
    }
    const pageCount = pdfDoc.getPageCount();
    const { width, height } = pdfDoc.getPage(0).getSize();

    return {
      name,
      url,
      outPath,
      fileBytes: pdfBytes.length,
      pageCount,
      dimensionsPt: `${width.toFixed(1)}x${height.toFixed(1)}`,
      ...diagnostics,
    };
  } finally {
    await page.close();
  }
}

async function startAssetServer() {
  const server = http.createServer(async (req, res) => {
    const reqPath = (req.url ?? '/').split('?')[0];
    if (reqPath === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><body><canvas id="c"></canvas></body></html>');
      return;
    }
    if (reqPath === '/pdfjs/pdf.mjs' || reqPath === '/pdfjs/pdf.worker.mjs') {
      const filePath = path.join(PDFJS_BUILD_DIR, path.basename(reqPath));
      const data = await fs.readFile(filePath);
      res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' });
      res.end(data);
      return;
    }
    if (reqPath.startsWith('/pdf/') && reqPath.endsWith('.pdf')) {
      const filePath = path.join(OUT_DIR, path.basename(reqPath));
      const data = await fs.readFile(filePath);
      res.writeHead(200, { 'content-type': 'application/pdf' });
      res.end(data);
      return;
    }
    res.writeHead(404);
    res.end('Not Found');
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function renderPdfThumbnails(browser, names) {
  const assetServer = await startAssetServer();
  const page = await browser.newPage();

  try {
    await page.goto(assetServer.baseUrl);
    for (const name of names) {
      const pngBase64 = await page.evaluate(
        async ({ baseUrl, pdfFile, targetWidth }) => {
          const pdfjs = await import(`${baseUrl}/pdfjs/pdf.mjs`);
          pdfjs.GlobalWorkerOptions.workerSrc = `${baseUrl}/pdfjs/pdf.worker.mjs`;
          const loadingTask = pdfjs.getDocument({ url: `${baseUrl}/pdf/${pdfFile}` });
          try {
            const doc = await loadingTask.promise;
            const firstPage = await doc.getPage(1);
            const baseViewport = firstPage.getViewport({ scale: 1 });
            const scale = targetWidth / baseViewport.width;
            const viewport = firstPage.getViewport({ scale });
            const canvas = document.getElementById('c');
            canvas.width = Math.round(viewport.width);
            canvas.height = Math.round(viewport.height);
            await firstPage.render({ canvas, viewport }).promise;
            return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
          } finally {
            await loadingTask.destroy();
          }
        },
        { baseUrl: assetServer.baseUrl, pdfFile: `${name}.pdf`, targetWidth: THUMBNAIL_WIDTH },
      );

      const pngPath = path.join(OUT_DIR, `${name}.png`);
      await fs.writeFile(pngPath, Buffer.from(pngBase64, 'base64'));
      console.log(`Thumbnail generated: ${path.relative(ROOT_DIR, pngPath)}`);
    }
  } finally {
    await page.close();
    await assetServer.close();
  }
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const args = process.argv.slice(2);
  const thumbnailsOnly = args.includes('--thumbnails-only');
  const filter = args.filter((arg) => arg !== '--thumbnails-only');

  const targets = [
    ...SLIDES_COM_DECKS.map((name) => ({
      name,
      url: `https://slides.com/laco/${name}/embed?print-pdf`,
      isSlidesCom: true,
      fixOverflow: false,
    })),
    ...EXTRA_REVEAL_DECKS.map((d) => ({ ...d, isSlidesCom: false })),
  ].filter((t) => filter.length === 0 || filter.includes(t.name));

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
  });

  try {
    if (!thumbnailsOnly) {
      const results = [];
      for (const target of targets) {
        const res = await convertRevealDeck(browser, target);
        results.push(res);
        console.log(JSON.stringify(res));
      }
      await fs.mkdir(path.dirname(RESULTS_PATH), { recursive: true });
      await fs.writeFile(RESULTS_PATH, JSON.stringify(results, null, 2));
    }

    // With --thumbnails-only, names are taken as-is so any PDF already in public/pdf can be rendered.
    const thumbnailNames =
      thumbnailsOnly && filter.length > 0 ? filter : targets.map((t) => t.name);
    await renderPdfThumbnails(browser, thumbnailNames);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
