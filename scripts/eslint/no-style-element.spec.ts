import { templateParser } from 'angular-eslint';
import { RuleTester } from 'eslint';
import { describe, it } from 'vitest';
import rule from './no-style-element.cjs';

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const tester = new RuleTester({
  languageOptions: { parser: templateParser },
});

tester.run('no-style-element', rule, {
  valid: ['<p class="a">text</p>', '<p>&lt;style&gt;</p>'],
  invalid: [
    { code: '<style>.a { color: red; }</style>', errors: 1 },
    { code: '<div title="<!--"></div><style>.a {}</style><div title="-->"></div>', errors: 1 },
    { code: '<p>text</p><STYLE media="all">.a {}</STYLE>', errors: 1 },
    { code: '<svg:style>.a { color: red; }</style>', errors: 1 },
    { code: '<xhtml:style>.a { color: red; }</style>', errors: 1 },
  ],
});
