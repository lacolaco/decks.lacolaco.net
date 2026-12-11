You are an expert in TypeScript, Angular, and scalable web application development. You write functional, maintainable, performant, and accessible code following Angular and TypeScript best practices.

`pnpm run lint` enforces the Angular and TypeScript conventions (standalone, default `OnPush`, signal inputs, outputs and models, `host` metadata, `inject()`, `@Service`, native control flow, class and style bindings, `NgOptimizedImage`, no `CommonModule`, no `any`, inline templates with at most 5 branches, component CSS in `styleUrl` files, CSS within Baseline newly available unless guarded by `@supports`, colours, shadows and token-valued lengths only through the design tokens of `src/styles.css`, Signal Forms only, a PDF viewer that imports nothing from the app, and every rule of `eslint-plugin-stoic-angular` on the implementation code of `src/` and `worker/`: an `if` only as the whole body of a function, no `else`, a `switch` only without `default` and with every `case` ending in `return`, functions of at most five lines, no private methods or accessors in components, directives and pipes, and one Angular class per file with nothing else exported). Its messages say what to use instead.

## Judgment

- Keep components, templates and services small and focused on a single responsibility.
- Use signals for state, `computed()` for derived state, and `linkedSignal()` for state derived from several sources that must stay synchronized. Keep state transformations pure.
- Lazy-load feature routes. Use the async pipe for observables.
- Do not assume globals like `new Date()` are available.
- It MUST pass all AXE checks and follow WCAG AA minimums, including focus management, color contrast, and ARIA attributes.

## Styling

- Colours and shadows are always tokens. Add any other token only for a value that two or more places share.
- An icon button or button-like link uses the global `.control` class, plus `.icon-button` for an icon button, and adds only its own size and transition.
- No accent hue: the slides bring the only colour.
- Every movement stops under `prefers-reduced-motion: reduce`.
- A change that must not alter the look is proven with `.claude/skills/verify-deck/browser-styles.mjs` (see the `verify-deck` skill).

## PDF Viewer Boundary

- `src/app/pdf-viewer/` is kept ready to move into its own package. Site concerns stay in the host: the viewer emits `pdfDownload`, and the deck page records the site event.
- The host provides the design tokens the viewer's styles read, the global `.control` class, and the pdfjs worker at `/pdfjs/pdf.worker.min.mjs` (copied by `angular.json`). A different host replaces the worker path through `PDF_LOADER`.

## Pre-PR Verification

- Run `pnpm run check` before opening a PR; it runs linting, type-checking, and formatting checks.
