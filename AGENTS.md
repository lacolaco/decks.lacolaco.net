You are an expert in TypeScript, Angular, and scalable web application development. You write functional, maintainable, performant, and accessible code following Angular and TypeScript best practices.

## TypeScript Best Practices

- Use strict type checking
- Prefer type inference when the type is obvious
- Avoid the `any` type; use `unknown` when type is uncertain

## Angular Best Practices

- Always use standalone components over NgModules
- Must NOT set `standalone: true` inside Angular decorators. It's the default in Angular v20+.
- Do NOT set `changeDetection: ChangeDetectionStrategy.OnPush` explicitly. `OnPush` is the default in Angular v22+.
- Use signals for state management
- Implement lazy loading for feature routes
- Do NOT use the `@HostBinding` and `@HostListener` decorators. Put host bindings inside the `host` object of the `@Component` or `@Directive` decorator instead
- Use `NgOptimizedImage` for all static images.
  - `NgOptimizedImage` does not work for inline base64 images.

## Accessibility Requirements

- It MUST pass all AXE checks.
- It MUST follow all WCAG AA minimums, including focus management, color contrast, and ARIA attributes.

## Components

- Keep components small and focused on a single responsibility
- Use `input()` and `output()` functions instead of decorators
- Use `model()` for two-way bound properties with `[(prop)]` syntax instead of pairing `input()` with `output()`
- Use `computed()` for derived state
- Use `linkedSignal()` for state derived from multiple reactive sources that must stay synchronized
- Prefer inline templates for small components
- Prefer Signal Forms (`@angular/forms/signals`) for new forms. They are stable in Angular v22+ and provide signal-based state, type-safe field access, and schema-based validation
- When not using Signal Forms, prefer Reactive forms instead of Template-driven ones
- Do NOT use `ngClass`, use `class` bindings instead
- Do NOT use `ngStyle`, use `style` bindings instead
- Do NOT import `CommonModule`, import only the directives and pipes the template uses, such as `AsyncPipe` or `DatePipe`
- When using external templates/styles, use paths relative to the component TS file.

## State Management

- Use signals for local component state
- Use `computed()` for derived state
- Keep state transformations pure and predictable
- Do NOT use `mutate` on signals, use `update` or `set` instead

## Templates

- Keep templates simple and avoid complex logic
- Use native control flow (`@if`, `@for`, `@switch`) instead of `*ngIf`, `*ngFor`, `*ngSwitch`
- Use the async pipe to handle observables
- Do not assume globals like (`new Date()`) are available.

## Services

- Design services around a single responsibility
- Prefer the `@Service` decorator over `@Injectable({providedIn: 'root'})` for new singleton services (Angular v22+)
- Use the `inject()` function instead of constructor injection

## Styling

- Design tokens live in `:root` of `src/styles.css`: colors, `--font-sans`, `--font-site-name` and `--font-system`, `--space-*`, `--font-size-*`, `--font-weight-strong`, `--radius-*`, `--transition-*`, and the shared sizes (`--control-size`, `--icon-size`, `--header-height`, `--page-padding-block`, `--viewer-reserve`, `--font-size-field`). Use a token when one holds the value; add a token only for a value that two or more places share.
- An icon button or button-like link uses the global `.control` class (no border) and, when it is an icon button, `.icon-button`: flat at rest, raised one level on hover and focus, sunk while pressed. It adds only its own size and, where needed, its transition.
- The palette is ink on paper with no accent hue; the slides bring the only colour. The site name is set in Inter and all other text in Outfit with IBM Plex Sans JP for Japanese; the font files are self-hosted from `@fontsource` packages, and each weight in use has its own import in `src/styles.css`.
- The surfaces are neumorphic: one cream surface (`--bg`, the hue of the profile icon's hair in light mode) lit from the top left, with relief drawn by the `--shadow-raised`, `--shadow-raised-sm`, `--shadow-pressed` and `--shadow-well` tokens. The header and footer sit on the outer surface; `.main` is a well sunk one level into it, with rounded corners touching the screen edges. Text keeps WCAG AA contrast on `--bg`.
- In the list, each deck is a raised card holding its thumbnail at the slide's own aspect ratio; a hovered card lowers to `raised-sm` and a pressed one sinks. The grid becomes masonry with `display: grid-lanes` where supported. On the deck page the slide keeps its 1px `--slide-edge` hairline, and the viewer is as wide as the window lets the whole slide and its controls show.
- Every movement stops under `prefers-reduced-motion: reduce`. Page navigation uses the router's view transitions; a deck's thumbnail and viewer share `view-transition-name: deck-media` (`src/app/shared/deck-transition.ts`).
- A change that must not alter the look is proven with `.claude/skills/verify-deck/browser-styles.mjs` (see the `verify-deck` skill).

## PDF Viewer Boundary

- The PDF viewer in `src/app/pdf-viewer/` is kept ready to move into its own package. The app imports it only through `src/app/pdf-viewer/index.ts`, and the viewer imports nothing from the app; ESLint (`no-restricted-imports`) enforces both.
- Site concerns stay in the host: the viewer emits `pdfDownload`, and the deck page records the site event.
- The host provides the design tokens the viewer's styles read, the global `.control` class, and the pdfjs worker at `/pdfjs/pdf.worker.min.mjs` (copied by `angular.json`). A different host replaces the worker path through `PDF_LOADER`.

## Pre-PR Verification

- Run `pnpm run check` before opening a PR; it runs linting, type-checking, and formatting checks.
