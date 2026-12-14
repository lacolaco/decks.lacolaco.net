## Judgment

- Keep components, templates and services small and focused on a single responsibility.
- Use signals for state, `computed()` for derived state, and `linkedSignal()` for state derived from several sources that must stay synchronized. Keep state transformations pure.
- It MUST pass all AXE checks and follow WCAG AA minimums, including focus management, color contrast, and ARIA attributes.

## Styling

- Add a token other than a colour or shadow only for a value that two or more places share.
- An icon button or button-like link uses the global `.control` class, plus `.icon-button` for an icon button, and adds only its own size and transition.
- No accent hue: the slides bring the only colour.
- Every movement stops under `prefers-reduced-motion: reduce`.
- A change that must not alter the look is proven with `.claude/skills/verify-decks/browser-styles.mjs` (see the `verify-decks` skill).

## Application Layers

- `src/app/` holds only `app.ts`, `app.config*.ts`, `app.routes*.ts` (with their specs) and three layers. `scripts/app-layout.mts` enforces the layout and the lint enforces the imports.
- `core/`: app-wide singletons and the site frame (header, footer, theme, site events, the `DECKS` token, route-level head tags). It imports no feature.
- `shared/`: parts that work in any app, one directory per concept, no file directly in `shared/`. It imports nothing from `core/` or `feature/`.
- `feature/`: one directory per page. A feature imports `core/` and `shared/`, never another feature; move what two features share down a layer.

## PDF Viewer Boundary

- `src/app/shared/pdf-viewer/` is kept ready to move into its own package. Site concerns stay in the host: the viewer emits `pdfDownload`, and the deck page records the site event.
- The host provides the design tokens the viewer's styles read, the global `.control` class, and the pdfjs worker at `/pdfjs/pdf.worker.min.mjs` (copied by `angular.json`). A different host replaces the worker path through `PDF_LOADER`.

## Pre-PR Verification

- Run `pnpm run check` before opening a PR. Its lint messages say what to use instead.
