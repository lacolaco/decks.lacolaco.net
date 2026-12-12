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
  valid: [
    '<p class="a">text</p>',
    '<p>&lt;style&gt;</p>',
    '<link rel="icon" href="/favicon.ico" /><link rel="alternate" type="application/atom+xml" href="/feed.xml" />',
    '<link rel="Alternate" href="/feed.xml" /><link rel="apple-touch-icon" href="/a.png" /><link rel="manifest" href="/m.webmanifest" />',
    '<script>document.documentElement.dataset.theme = "dark";</script>',
  ],
  invalid: [
    { code: '<style>.a { color: red; }</style>', errors: 1 },
    { code: '<div title="<!--"></div><style>.a {}</style><div title="-->"></div>', errors: 1 },
    { code: '<p>text</p><STYLE media="all">.a {}</STYLE>', errors: 1 },
    { code: '<svg:style>.a { color: red; }</style>', errors: 1 },
    { code: '<xhtml:style>.a { color: red; }</style>', errors: 1 },
    { code: '<link rel="stylesheet" href="x.css" />', errors: [{ messageId: 'link' }] },
    {
      code: '<link rel=Stylesheet href="https://example.com/x.css">',
      errors: [{ messageId: 'link' }],
    },
    {
      code: '<link href="x.css" rel="icon preload" as="style" />',
      errors: [{ messageId: 'link' }],
    },
    { code: '<link rel="&#115;tylesheet" href="x.css" />', errors: [{ messageId: 'link' }] },
    { code: '<script src="x.js"></script>', errors: [{ messageId: 'script' }] },
  ],
});
