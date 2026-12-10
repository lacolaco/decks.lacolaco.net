import { templateParser } from 'angular-eslint';
import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';
import processor from './inline-scripts.cjs';

const page = [
  '<!doctype html>',
  '<html>',
  '  <head>',
  '    <script>document.body.style.color = "red";',
  '      eval("1");</script>',
  '  </head>',
  '</html>',
].join('\n');

describe('inline-scripts', () => {
  it('lints each inline script and reports at its place in the page', () => {
    const linter = new Linter();
    const messages = linter.verify(
      page,
      [
        { files: ['**/*.html'], processor, languageOptions: { parser: templateParser } },
        {
          files: ['**/*.html/*.js'],
          rules: {
            'no-eval': 'error',
            'no-restricted-syntax': ['error', "Identifier[name='style']"],
          },
        },
      ],
      'page.html',
    );
    expect(messages.map(({ ruleId, line, column }) => ({ ruleId, line, column }))).toEqual([
      { ruleId: 'no-restricted-syntax', line: 4, column: 27 },
      { ruleId: 'no-eval', line: 5, column: 7 },
    ]);
  });
});
