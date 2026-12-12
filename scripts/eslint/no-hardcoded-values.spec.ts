import css from '@eslint/css';
import { resolve } from 'node:path';
import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';
import rule from './no-hardcoded-values.cjs';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const TOKEN_FILE = resolve(import.meta.dirname, '../../src/styles.css');

const tester = new RuleTester({ plugins: { css }, language: 'css/css' });

tester.run('no-hardcoded-values', rule, {
  valid: [
    '.a { color: var(--text); box-shadow: var(--shadow-raised-sm), var(--shadow-menu); }',
    '.a { box-shadow: none; color: currentColor; }',
    // A literal that equals a token of another group is not that token: 2px is a radius, not a thickness.
    '.a { text-decoration-thickness: 2px; padding: 10px; }',
    '.a { transition: color var(--transition-fast); font-weight: 700; }',
    // Local custom properties derived from tokens, and fallbacks that equal no token.
    '.a { --overhang: calc((var(--control-size) - var(--icon-size)) / 2); right: var(--overhang, 0px); }',
    '.a { outline-color: var(--focus); }',
    '@supports (color: oklch(0.5 0 0)) { .a { color: var(--text); } }',
    // `background` and `menu` as the keywords they also are.
    '.a { transition: background 0.2s; will-change: background; font: menu; }',
    // Strings may hold escapes; relative units in a formula are not a token.
    '.a::before { content: "\\201C"; padding: calc(1vw + 10px); }',
    // A backslash or quote in a comment is not an escape.
    ".a { color: /* \\ ' */ var(--text); }",
    // Ratios on a `var()` are not constant arithmetic; `aspect-ratio` is not a formula.
    '.a { width: calc((100dvh - var(--viewer-reserve)) * 16 / 9); aspect-ratio: 16 / 9; }',
    '.a { --w: 44%; --o: calc(var(--control-size) / 2); right: calc(-1 * var(--o)); }',
    "@import '@fontsource/inter/700.css'; .a { background-image: url('/x.png'); }",
    "@import '@fontsource/inter/700.css' layer(base);",
    '@property --angle { syntax: "<angle>"; inherits: false; initial-value: 0deg; }',
    // The token definitions themselves.
    { code: ':root { --x: #fff; --y: 1rem; }', filename: TOKEN_FILE },
    {
      code: '@layer base, components; @layer base { :root { --x: #fff; --y: 1rem; } }',
      filename: TOKEN_FILE,
    },
  ],
  invalid: [
    { code: '.a { color: #fff; }', errors: [{ messageId: 'colour' }] },
    { code: '.a { background: white; }', errors: [{ messageId: 'colour' }] },
    { code: '.a { border-color: oklch(0.5 0 0); }', errors: [{ messageId: 'colour' }] },
    { code: '.a { box-shadow: 0 0 0 1px var(--border); }', errors: [{ messageId: 'shadow' }] },
    { code: '.a { filter: drop-shadow(0 0 1px var(--text)); }', errors: [{ messageId: 'shadow' }] },
    {
      code: '.a { margin: 0.5rem 1.5rem; }',
      errors: [{ messageId: 'token' }, { messageId: 'token' }],
    },
    { code: '.a { font-size: 0.875rem; }', errors: [{ messageId: 'token' }] },
    { code: '.a { border-radius: 4px; }', errors: [{ messageId: 'token' }] },
    { code: '.a { width: 36px; }', errors: [{ messageId: 'token' }] },
    { code: '.a { font-weight: 600; }', errors: [{ messageId: 'token' }] },
    { code: '.a { transition: color 150ms ease; }', errors: [{ messageId: 'token' }] },
    // Custom property values and `var()` fallbacks.
    { code: '.a { --local: #ff0000; color: var(--local); }', errors: [{ messageId: 'colour' }] },
    { code: '.a { --c: light-dark(#fff, #000); }', errors: [{ messageId: 'colour' }] },
    {
      code: '.a { --f: drop-shadow(0 2px 4px var(--text)); }',
      errors: [{ messageId: 'literal' }, { messageId: 'shadow' }],
    },
    { code: '.a { --pad: 1rem; }', errors: [{ messageId: 'literal' }, { messageId: 'token' }] },
    { code: '.a { color: var(--missing, red); }', errors: [{ messageId: 'colour' }] },
    { code: '.a { padding: var(--missing, 1rem); }', errors: [{ messageId: 'token' }] },
    { code: '.a { --shadow-raised: none; }', errors: [{ messageId: 'redefine' }] },
    // Shadows only from tokens that exist, in every shadow property.
    { code: '.a { box-shadow: var(--shadow-fake); }', errors: [{ messageId: 'shadow' }] },
    {
      code: '.a { -webkit-box-shadow: 0 4px 8px var(--relief-dark); }',
      errors: [{ messageId: 'shadow' }],
    },
    // System colours.
    {
      code: '.a { color: Highlight; background: ButtonFace; }',
      errors: [{ messageId: 'colour' }, { messageId: 'colour' }],
    },
    // Spellings of the same quantity, shorthands and composite tokens.
    { code: '.a { padding: .5rem 0.50rem 1REM; margin-top: -0.5rem; }', errors: 4 },
    { code: '.a { transition: color 0.15s ease; transition-duration: 150ms; }', errors: 2 },
    { code: '.a { font: 600 0.875rem/1.5 sans-serif; }', errors: 2 },
    {
      code: '.a { font-size: clamp(1.375rem, 1.1rem + 1.1vw, 2rem); }',
      errors: [{ messageId: 'token' }],
    },
    {
      code: ".a { font-family: 'Outfit', 'IBM Plex Sans JP', var(--font-system); }",
      errors: [{ messageId: 'token' }],
    },
    // Custom property names are case-sensitive, so a differently cased name is not a token.
    {
      code: '.a { --Shadow-Raised: none; box-shadow: var(--Shadow-Raised); }',
      errors: [{ messageId: 'shadow' }],
    },
    // Composite tokens in any spelling, inside shorthands and in fallbacks.
    { code: '.a { font-family: "Outfit", "IBM Plex Sans JP", var(--font-system); }', errors: 1 },
    { code: '.a { padding-block: clamp(1.25rem,3vw,2.25rem) 0; }', errors: 1 },
    { code: '.a { font: 400 clamp(1.375rem, 1.1rem + 1.1vw, 2rem)/1.2 sans-serif; }', errors: 1 },
    { code: '.a { font-size: var(--x, clamp(1.375rem, 1.1rem + 1.1vw, 2rem)); }', errors: 1 },
    // Deprecated system colours.
    {
      code: '.a { color: WindowText; background: ThreeDFace; border-color: ButtonShadow; }',
      errors: 3,
    },
    // Only the first `:root` of the token file, outside any at-rule but a layer, defines tokens.
    {
      code: ':root { --x: #fff; } @media (prefers-color-scheme: dark) { :root { --y: #fff; } } :root { --z: #fff; }',
      filename: TOKEN_FILE,
      errors: 2,
    },
    {
      code: '@media (prefers-color-scheme: dark) { @layer base { :root { --x: #fff; } } }',
      filename: TOKEN_FILE,
      errors: 1,
    },
    // Flex and scroll spacing.
    {
      code: '.a { flex: 0 0 36px; scroll-padding-top: 1rem; scroll-margin-top: 1rem; }',
      errors: 3,
    },
    // Composite tokens inside a longer value and in other spellings.
    {
      code: ".a { font: 500 20px/1.5 'Outfit', 'IBM Plex Sans JP', var(--font-system); }",
      errors: 1,
    },
    {
      code: ".a { font-family: Outfit, 'IBM Plex Sans JP', var(--font-system), monospace; }",
      errors: 1,
    },
    { code: '.a { font-family: Inter, var(--font-system); }', errors: 1 },
    { code: '.a { padding-block: clamp(1.25rem, 3.0vw, 2.25rem); }', errors: 1 },
    { code: '.a { font-size: clamp(1.375rem, 1.1rem + 1.1vw, 2.0rem); }', errors: 1 },
    {
      code: '.a { height: calc(var(--header-height) + var(--page-padding) + 4.0rem); }',
      errors: 1,
    },
    // `@property` neither redefines a token nor registers a literal.
    {
      code: "@property --shadow-raised { syntax: '*'; inherits: false; initial-value: 0 5px 10px red; }",
      errors: 2,
    },
    {
      code: "@property --pad { syntax: '*'; inherits: false; initial-value: 1rem; } @property --c { syntax: '<length>'; inherits: false; initial-value: 36px; }",
      errors: 2,
    },
    // Deprecated system colours that are also keywords elsewhere.
    { code: '.a { color: Background; background-color: Menu; }', errors: 2 },
    // Scientific notation, px for rem, legacy aliases and vendor prefixes.
    { code: '.a { padding: 1e0rem; font-weight: 6e2; transition-duration: 1.5e2ms; }', errors: 3 },
    { code: '.a { padding: 16px; }', errors: 1 },
    {
      code: '.a { grid-gap: 1rem; -webkit-border-radius: 4px; -webkit-transition: color 150ms ease; }',
      errors: 3,
    },
    // Composite tokens registered by `@property`.
    {
      code: "@property --f { syntax: '*'; inherits: false; initial-value: 'Outfit', 'IBM Plex Sans JP', var(--font-system); }",
      errors: 1,
    },
    {
      code: "@property --r { syntax: '*'; inherits: false; initial-value: calc(var(--header-height) + var(--page-padding) + 4rem); }",
      errors: 1,
    },
    // Absolute units and formulas that compute a token value.
    {
      code: '.a { padding: 12pt; margin: 0.5pc; width: 27pt; font-size: 12pt; border-radius: 3pt; }',
      errors: 5,
    },
    { code: '.a { padding: calc(0.4rem + 0.6rem); width: max(30px, 6px * 6); }', errors: 2 },
    // Escapes.
    { code: '.a { color: r\\65 d; }', errors: 1 },
    {
      code: '.a { box-sh\\61 dow: 0 5px 10px var(--relief-dark); --sh\\61 dow-raised: none; }',
      errors: 2,
    },
    { code: '@prop\\65 rty --x { syntax: "*"; inherits: false; initial-value: 1px; }', errors: 1 },
    // Composite tokens behind a `var()` fallback, a nested `calc()` or a reordered formula.
    {
      code: ".a { font-family: 'Outfit', 'IBM Plex Sans JP', var(--font-system, sans-serif); }",
      errors: 1,
    },
    {
      code: '.a { height: calc(var(--header-height, 0px) + var(--page-padding) + 4rem); }',
      errors: 2,
    },
    { code: '.a { height: calc(4rem + var(--page-padding) + var(--header-height)); }', errors: 1 },
    { code: '.a { font-size: clamp(1.375rem, calc(1.1rem + 1.1vw), 2rem); }', errors: 1 },
    // Grid tracks and table spacing.
    {
      code: '.a { grid-template-columns: 36px 1fr; grid-template-rows: 3.5rem 1fr; border-spacing: 0.5rem; }',
      errors: 3,
    },
    // Newer colour functions.
    {
      code: '.a { color: contrast-color(var(--bg)); background-color: device-cmyk(0 1 1 0); }',
      errors: 2,
    },
    // Formulas inside custom properties and fallbacks are evaluated without a source location.
    { code: '.a { --pad: calc(0.4rem + 0.6rem); --w: min(36px, 50px); }', errors: 4 },
    {
      code: '.a { padding: var(--missing, calc(0.4rem + 0.6rem)); width: var(--missing, max(30px, 6px * 6)); }',
      errors: 2,
    },
    // Quotes in comments do not hide an escape.
    { code: ".a { color: /* ' */ r\\65 d /* ' */; }", errors: 1 },
    { code: ".a { font-family: /* ' */ r\\65 d, 'sans'; }", errors: 1 },
    // Font lists inside `var()` fallbacks.
    {
      code: ".a { font-family: var(--missing, 'Outfit', 'IBM Plex Sans JP', var(--font-system)); }",
      errors: 1,
    },
    { code: ".a { --f: var(--missing, 'Inter', var(--font-system)); }", errors: 1 },
    // The `columns` shorthand.
    { code: '.a { columns: 36px 2; }', errors: 1 },
    // Other math functions.
    {
      code: '.a { padding: abs(-0.4rem - 0.6rem); margin: round(15.5px, 2px); gap: calc(pow(4, 2) * 1px); inset: calc(sqrt(256) * 1px); }',
      errors: 4,
    },
    // Constant arithmetic beside relative units hides a token value.
    { code: '.a { padding: min(10px + 6px, 100%); }', errors: 1 },
    { code: '.a { padding: calc(10px + 6px + 0vw); width: calc(18px + 18px + 0%); }', errors: 2 },
    { code: '.a { padding-block: clamp(1.25rem, 3vw, calc(18px + 18px)); }', errors: 2 },
    { code: '.a { font-size: clamp(1.375rem, calc(10px + 7.6px) + 1.1vw, 2rem); }', errors: 2 },
    {
      code: '.a { height: calc(var(--header-height) + var(--page-padding) + 4rem + 0px); }',
      errors: 2,
    },
    { code: '.a { margin: calc(var(--x) - -10px); }', errors: 1 },
    // Vendor colour keywords.
    { code: '.a { outline-color: -webkit-focus-ring-color; color: -webkit-link; }', errors: 2 },
    // Groups, nested formulas, constants and zeros of relative units do not hide constant arithmetic.
    { code: '.a { padding: calc((10px) + (6px) + 0vw); }', errors: 1 },
    { code: '.a { padding: calc((10px + 1vw) + 6px); }', errors: 1 },
    { code: '.a { padding: calc(10px + calc(6px + 1vw)); }', errors: 1 },
    { code: '.a { padding: min((10px) + (6px), 100%); }', errors: 1 },
    { code: '.a { width: calc(3 * (12px) + 1vw); }', errors: 1 },
    { code: '.a { padding: calc(var(--x) - (-10px)); }', errors: 1 },
    { code: '.a { padding: calc(max(10px, 0%) + 6px); }', errors: 1 },
    { code: '.a { padding: calc(min(infinity * 1px, 10px) + 6px); }', errors: 1 },
    // A formula whose value reads no variable, however it is spelled.
    { code: '.a { padding: calc(min(infinity, 16) * 1px); }', errors: 1 },
    { code: '.a { padding: calc(max(-infinity, 16) * 1px); }', errors: 1 },
    { code: '.a { padding: calc(10px + sign(infinity) * 6px); }', errors: 1 },
    { code: '.a { padding: calc(10px + 1 * (6px + 1vw) - 1vw); }', errors: 1 },
    { code: '.a { padding: calc(10px + (6px + 1vw) / 1 - 1vw); }', errors: 1 },
    { code: '.a { padding: calc(48px / 3px * 1px); }', errors: 1 },
    { code: '.a { font-weight: calc(1200px / 2px); }', errors: 1 },
    { code: '.a { padding: calc(10px + clamp(6px, 1vw, 6px)); }', errors: 1 },
    { code: '.a { padding: calc(10px + max(6px, min(6px, var(--x)))); }', errors: 1 },
    { code: '.a { padding: calc(10px + sign(hypot(1vw, 1px)) * 6px); }', errors: 1 },
    { code: '.a { padding: calc(10px + 0 * (1px / (1vw + 1px)) + 6px * 1); }', errors: 1 },
    { code: '.a { font-weight: calc(var(--x) * 0 + 600); }', errors: 1 },
    // A fixed part equal to a token, or two literals with a unit in one product.
    { code: '.a { padding: calc(var(--x) + 10px + 1 * (6px + 1vw) - 1vw); }', errors: 1 },
    { code: '.a { padding: calc(var(--n) * 32px / 2px * 1px); }', errors: 4 },
    // Composite formulas behind `1 * (...)`.
    { code: '.a { font-size: clamp(1.375rem, 1 * (1.1rem + 1.1vw), 2rem); }', errors: 1 },
    {
      code: '.a { height: calc(var(--header-height) + 1 * (var(--page-padding) + 4rem)); }',
      errors: 1,
    },
    // Only sums of scaled values and bounds around them; nothing to evaluate beyond that.
    { code: '.a { padding: calc(7px + mod(9px, 10px + 1vw)); }', errors: 1 },
    { code: '.a { padding: calc(10px + max(6px + 1vw, 1vw) - 1vw); }', errors: 1 },
    { code: '.a { padding: calc(10px + abs(6px + 1vw) - 1vw); }', errors: 1 },
    { code: '.a { padding: calc(10px + 6px * pow(var(--x, 5), 0)); }', errors: 2 },
    { code: '.a { padding: calc(7px + 9px * (var(--k) + 1) / (var(--k) + 1)); }', errors: 2 },
    { code: '.a { padding: calc(10px + var(--missing, 6px)); }', errors: 1 },
    { code: '.a { padding: calc(var(--x) * 1vw); }', errors: 1 },
    // A literal length held in a custom property could add up to a token where it is used.
    { code: '.b { --a: 10px; --b: 6px; padding: calc(var(--a) + var(--b)); }', errors: 2 },
    { code: '.b { --a: calc(10px + 1vw); }', errors: 1 },
    // `min(c, max(a, x))` is `clamp(a, x, c)`.
    { code: '.a { font-size: min(2rem, max(1.375rem, 1.1rem + 1.1vw)); }', errors: 1 },
    { code: '.a { padding-block: min(2.25rem, max(1.25rem, 3vw)); }', errors: 1 },
    // Inline stylesheets and images.
    { code: '@import url("data:text/css,.a{color:red}");', errors: [{ messageId: 'inline' }] },
    { code: "@import url('./x.css');", errors: [{ messageId: 'inline' }] },
    { code: '@import "https://x.test/a.css";', errors: [{ messageId: 'inline' }] },
    { code: '@import "//x.test/a.css";', errors: [{ messageId: 'inline' }] },
    { code: '@import "./local.css";', errors: [{ messageId: 'inline' }] },
    { code: '@import "./local.css" layer(base);', errors: [{ messageId: 'inline' }] },
    // `transparent` is the `--clear` token.
    { code: '.a { background: transparent; }', errors: [{ messageId: 'token' }] },
    {
      code: "@import '@fontsource/inter/../../../public/x.css';",
      errors: [{ messageId: 'inline' }],
    },
    { code: "@import '@fontsource/inter/./x.css';", errors: [{ messageId: 'inline' }] },
    {
      code: '.a { background-image: url("da\tta:image/png,AA"); }',
      errors: [{ messageId: 'inline' }],
    },
    {
      code: '.a { background-image: url("\u0001data:image/png,AA"); }',
      errors: [{ messageId: 'inline' }],
    },
    {
      code: '.a { background-image: image-set("DATA:image/png;base64,AA" 1x); }',
      errors: [{ messageId: 'inline' }],
    },
    {
      code: '.a { background-image: url("data:image/svg+xml,<svg/>"); }',
      errors: [{ messageId: 'inline' }],
    },
    // `max(a, min(b, c))` is `clamp(a, b, c)`.
    { code: '.a { font-size: max(1.375rem, min(1.1rem + 1.1vw, 2rem)); }', errors: 1 },
    { code: '.a { padding-block: max(1.25rem, min(3vw, 2.25rem)); }', errors: 1 },
  ],
});
