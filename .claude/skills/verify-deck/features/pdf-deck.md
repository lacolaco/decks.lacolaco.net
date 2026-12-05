# PDF deck page

A deck stored as a PDF in `public/pdf/` is shown one page at a time in a slide viewer.

## Sub-features

- `pdf-file` each PDF deck's file is served as `application/pdf`.
- `pdf-first` the first page renders on load.
- `pdf-nav` the buttons and the arrow keys move one page; the indicator follows.
- `pdf-bounds` `Previous slide` is disabled on the first page and `Next slide` on the last.
- `pdf-lazy` the list and Google Slides pages do not load pdfjs.

## How to get to it (user POV)

- Choose a card whose thumbnail path is `/pdf/<name>.png`, for example `Angular in 2018 Summer`.

## Driving it with control.mjs and Chrome DevTools MCP

- **Files.** Run `C http --feature pdf`.
- **First page.** Navigate to the deck page. Wait until the `Next slide` button is enabled. Screenshot: the canvas named `<title> — Slide 1 of <N>` shows the first slide; the indicator reads `1 / <N>`.
- **Next and previous.** Click `Next slide`; the indicator reads `2 / <N>`. Press `ArrowRight`; it reads `3 / <N>`. Press `ArrowLeft`, then click `Previous slide`; it reads `1 / <N>` and `Previous slide` is disabled.
- **Last page.** Click `Next slide` until it is disabled; the indicator reads `<N> / <N>`.
- **Lazy loading.** Load `/` and a Google Slides deck page directly (a fresh navigation each) and list the network requests: none has a URL under `/pdfjs/` (the worker is `/pdfjs/pdf.worker.min.mjs`) or under `/pdf/` ending in `.pdf`. On a PDF deck page the same listing does contain `/pdfjs/pdf.worker.min.mjs`.
- **Proof.** Screenshot and snapshot at page 1, after the first move, and at the last page; console messages with no errors.

## Gotchas

- The prerendered HTML has both buttons disabled until the PDF loads in the browser. A check made before that reads a false "disabled".
- The page HTML does not contain the PDF's URL. The HTTP journey derives it from the card thumbnail (`/pdf/<stem>.png` → `/pdf/<stem>.pdf`), the same rule `src/data/deck.ts` uses.
- Some PDFs keep the defects of their originals (dead external images, two Plunker iframes). They are not rendering failures.
