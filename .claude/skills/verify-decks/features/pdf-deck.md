# PDF deck page

A deck stored as a PDF in R2 (`pdf/<file>`) is shown one page at a time in a slide viewer.

## Sub-features

- `pdf-file` each PDF deck's file is served as `application/pdf`.
- `pdf-first` the first page renders on load.
- `pdf-nav` the buttons and the arrow keys move one page; the indicator follows.
- `pdf-bounds` `Previous slide` is disabled on the first page and `Next slide` on the last.
- `pdf-download` the `Download PDF` link in the toolbar saves the deck's PDF file.
- `pdf-lazy` the list and Google Slides pages do not load pdfjs.

## How to get to it (user POV)

- Choose a card whose thumbnail path is `/pdf/<name>.png`, for example `Angular in 2018 Summer`.

## Driving it with control.mjs and Chrome DevTools MCP

- **Files.** Run `C http --feature pdf`.
- **First page.** Navigate to the deck page. Wait until the `Next slide` button is enabled. Screenshot: the canvas named `<title> — Slide 1 of <N>` shows the first slide; the indicator reads `1 / <N>`.
- **Next and previous.** Click `Next slide`; the indicator reads `2 / <N>`. Press `ArrowRight`; it reads `3 / <N>`. Press `ArrowLeft`, then click `Previous slide`; it reads `1 / <N>` and `Previous slide` is disabled.
- **Last page.** Click `Next slide` until it is disabled; the indicator reads `<N> / <N>`.
- **Download.** The toolbar's right end has the link `Download PDF`; its `href` is `/pdf/<stem>.pdf` and it has the `download` attribute. `C http --feature pdf` checks the link in the server-rendered HTML of every PDF deck page.
- **Lazy loading.** Load `/` and a Google Slides deck page directly (a fresh navigation each) and list the network requests: none has a URL under `/pdfjs/` (the worker is `/pdfjs/pdf.worker.min.mjs`) or under `/pdf/` ending in `.pdf`. On a PDF deck page the same listing does contain `/pdfjs/pdf.worker.min.mjs`.
- **Proof.** Screenshot and snapshot at page 1, after the first move, and at the last page; console messages with no errors.

## Gotchas

- The server-rendered HTML has both buttons disabled until the PDF loads in the browser. A check made before that reads a false "disabled".
- The HTTP journey derives the PDF's URL from the card thumbnail (`/pdf/<stem>.png` → `/pdf/<stem>.pdf`), the same rule `src/data/deck/deck.ts` uses, and requires the page's `Download PDF` link to point at it.
- Some PDFs keep the defects of their originals (dead external images, two Plunker iframes). They are not rendering failures.
