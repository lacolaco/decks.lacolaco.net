import css from '@eslint/css';
import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';
import rule from './no-hardcoded-values.cjs';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({ plugins: { css }, language: 'css/css' });

tester.run('no-hardcoded-values', rule, {
  valid: [
    '.a { color: var(--text); box-shadow: var(--shadow-raised-sm), var(--shadow-menu); }',
    '.a { box-shadow: none; background: transparent; color: currentColor; }',
    // A literal that equals a token of another group is not that token: 2px is a radius, not a thickness.
    '.a { text-decoration-thickness: 2px; padding: 10px; }',
    '.a { transition: color var(--transition-fast); font-weight: 700; }',
    // Local custom properties derived from tokens, and fallbacks that equal no token.
    '.a { --overhang: calc((var(--control-size) - var(--icon-size)) / 2); right: var(--overhang, 0px); }',
    '.a { outline-color: var(--focus); }',
    '@supports (color: oklch(0.5 0 0)) { .a { color: var(--text); } }',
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
    { code: '.a { --f: drop-shadow(0 2px 4px var(--text)); }', errors: [{ messageId: 'shadow' }] },
    { code: '.a { --pad: 1rem; }', errors: [{ messageId: 'token' }] },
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
  ],
});
