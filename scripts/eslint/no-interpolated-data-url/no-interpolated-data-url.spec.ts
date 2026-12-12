import { templateParser } from 'angular-eslint';
import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';
import rule from './no-interpolated-data-url.cjs';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({
  languageOptions: { parser: templateParser },
});

tester.run('no-interpolated-data-url', rule, {
  valid: [
    '<a href="/decks/{{ id }}">a</a>',
    '<p title="metadata: {{ x }}">a</p>',
    '<p>data: {{ x }}</p>',
  ],
  invalid: [
    { code: '<a href="data:text/html,{{ x }}">a</a>', errors: 1 },
    { code: '<img srcset="a.png 1x, data:image/png;base64,{{ x }} 2x" alt="" />', errors: 1 },
    { code: '<a href="da{{ \'\' }}ta:text/html,x">a</a>', errors: 1 },
    { code: '<a href="&#9;DATA:text/html,{{ x }}">a</a>', errors: 1 },
  ],
});
