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
  ],
});
