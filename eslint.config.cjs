// @ts-check
const eslint = require('@eslint/js');
const { defineConfig } = require('eslint/config');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');
const css = require('@eslint/css').default;
const noHardcodedValues = require('./scripts/eslint/no-hardcoded-values.cjs');
const noStyleElement = require('./scripts/eslint/no-style-element.cjs');

const STYLE_OUTSIDE_CSS =
  "Write styles in the component's CSS file, where design tokens are enforced.";
/** Attributes that paint a colour: SVG presentation attributes and legacy HTML ones. */
const COLOUR_ATTRIBUTES = 'fill|stroke|color|bgcolor|stop-color|flood-color|lighting-color';

module.exports = defineConfig([
  {
    ignores: ['dist/**', '.angular/**', '.cloudflare/**', '.cache/**', '.verify/**', 'public/**'],
  },
  {
    files: ['src/**/*.ts', 'worker/**/*.ts', 'scripts/**/*.ts', 'scripts/**/*.mts'],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parserOptions: {
        projectService: true,
      },
    },
    rules: {
      // Numbers in template literals are unambiguous; wrapping them in String() only adds noise.
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['src/**/*.ts'],
    extends: [angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'deck',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'deck',
          style: 'kebab-case',
        },
      ],
      '@angular-eslint/prefer-standalone': ['error', { allowExplicitStandalone: false }],
      '@angular-eslint/prefer-on-push-component-change-detection': [
        'error',
        { allowExplicitOnPush: false },
      ],
      '@angular-eslint/prefer-host-metadata-property': 'error',
      '@angular-eslint/prefer-signals': 'error',
      '@angular-eslint/prefer-output-emitter-ref': 'error',
      '@angular-eslint/prefer-output-readonly': 'error',
      '@angular-eslint/prefer-signal-model': 'error',
      '@angular-eslint/prefer-service-decorator': 'error',
      '@angular-eslint/relative-url-prefix': 'error',
      '@angular-eslint/no-uncalled-signals': 'error',
      '@angular-eslint/computed-must-return': 'error',
      '@angular-eslint/no-global-document': 'error',
      '@angular-eslint/prefer-inject': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "Decorator[expression.callee.name='Component'] Property:matches([key.name='templateUrl'], [key.value='templateUrl'])",
          message: 'Write the template inline.',
        },
        {
          selector:
            "Decorator[expression.callee.name='Component'] Property:matches([key.name='styles'], [key.value='styles'])",
          message: 'Write styles in a CSS file referenced by styleUrl.',
        },
        {
          selector: "Decorator[expression.callee.name='NgModule']",
          message: 'Use standalone components, directives and pipes instead of an NgModule.',
        },
        {
          selector: "Property[key.name='styleUrl'] > Literal[value=/^(?!\\.\\.?\\/)/]",
          message: 'Use a path relative to the component file, starting with `./` or `../`.',
        },
        // Styles outside the CSS files would escape their design-token lint. Component metadata is a literal object
        // with plain keys, so the selectors below see every key.
        ...[
          'Decorator > CallExpression[callee.name=/^(Component|Directive)$/] > *.arguments:not(ObjectExpression)',
          'Decorator > CallExpression > ObjectExpression > :matches(SpreadElement, Property[computed=true])',
          "Decorator Property:matches([key.name='host'], [key.value='host'])[value.type!='ObjectExpression']",
          "Decorator Property:matches([key.name='host'], [key.value='host']) > ObjectExpression > :matches(SpreadElement, Property[computed=true])",
          `Decorator Property:matches([key.name='host'], [key.value='host']) > ObjectExpression > Property:matches([key.name=/^(style|${COLOUR_ATTRIBUTES})$/i], [key.value=/^(style|\\[style(\\..*)?\\]|(\\[attr\\.)?(style|${COLOUR_ATTRIBUTES})\\]?)$/i])`,
          "Decorator Property:matches([key.name='template'], [key.value='template'])[value.type!='TemplateLiteral'][value.type!='Literal']",
          "Decorator Property:matches([key.name='template'], [key.value='template']) > TemplateLiteral[expressions.length>0]",
          // Styles set from script: only an assignment to one property of `.style` (as `img.style.aspectRatio`),
          // with a value computed at run time.
          "MemberExpression:matches([property.name='style'], [property.value='style']):not(AssignmentExpression > MemberExpression.left > MemberExpression.object)",
          "AssignmentExpression[left.object.property.name='style']:matches([right.type='Literal'], [right.type='TemplateLiteral'][right.expressions.length=0])",
          'CallExpression[callee.property.name=/^(setStyle|setProperty|insertRule|replaceSync|animate)$/]',
          `CallExpression[callee.property.name='setAttribute']:matches([arguments.0.type!='Literal'], [arguments.0.value=/^(style|${COLOUR_ATTRIBUTES})$/i])`,
          `CallExpression[callee.property.name='setAttributeNS']:matches([arguments.1.type!='Literal'], [arguments.1.value=/^(style|${COLOUR_ATTRIBUTES})$/i])`,
          'MemberExpression[property.name=/^(adoptedStyleSheets|attributeStyleMap|cssText)$/]',
          "NewExpression[callee.name='CSSStyleSheet']",
          'CallExpression[callee.property.name=/^createElement(NS)?$/] > Literal[value=/^style$/i]',
        ].map((selector) => ({ selector, message: STYLE_OUTSIDE_CSS })),
      ],
      // Angular components/directives with metadata-only bodies are intentionally empty classes.
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
    },
  },
  {
    files: ['src/app/pdf-viewer/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@angular/forms',
              message: 'Use Signal Forms from `@angular/forms/signals`.',
            },
            {
              name: '@angular/common',
              importNames: ['CommonModule'],
              message:
                'Import only the directives and pipes the template uses, such as `AsyncPipe` or `DatePipe`.',
            },
          ],
          patterns: [
            {
              regex: '^\\.\\./',
              message:
                'The PDF viewer stays extractable: it imports nothing from the app and takes what it needs through inputs, outputs and injection tokens.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/**/*.ts'],
    ignores: ['src/app/pdf-viewer/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@angular/forms',
              message: 'Use Signal Forms from `@angular/forms/signals`.',
            },
            {
              name: '@angular/common',
              importNames: ['CommonModule'],
              message:
                'Import only the directives and pipes the template uses, such as `AsyncPipe` or `DatePipe`.',
            },
          ],
          patterns: [
            {
              regex: '/pdf-viewer/',
              message: 'Import the PDF viewer from its public API, `src/app/pdf-viewer/index.ts`.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
    plugins: { decks: { rules: { 'no-style-element': noStyleElement } } },
    rules: {
      '@angular-eslint/template/prefer-ngsrc': 'error',
      '@angular-eslint/template/prefer-class-binding': 'error',
      '@angular-eslint/template/prefer-style-binding': 'error',
      '@angular-eslint/template/no-any': 'error',
      '@angular-eslint/template/no-positive-tabindex': 'error',
      '@angular-eslint/template/button-has-type': 'error',
      '@angular-eslint/template/prefer-control-flow': 'error',
      '@angular-eslint/template/cyclomatic-complexity': ['error', { maxComplexity: 5 }],
      // Inline styles would escape the design-token lint of the CSS files; a style binding may only carry a value
      // computed at run time.
      'no-restricted-syntax': [
        'error',
        ...[
          'TextAttribute[name=/^style$/i]',
          'BoundAttribute[keySpan.details=/^(attr\\.)?style$/i]',
          // A style binding may only name the view transition of a shared element.
          "BoundAttribute[keySpan.details=/^style\\./i]:not([keySpan.details='style.view-transition-name'])",
          `TextAttribute[name=/^(${COLOUR_ATTRIBUTES})$/i]:not([value=/^(none|currentcolor|)$/i])`,
          `BoundAttribute[keySpan.details=/^(attr\\.)?(${COLOUR_ATTRIBUTES})$/i]`,
          // SVG animation elements set colours through their own attributes.
          'Element[name=/(^|:)(animate|animatecolor|set)$/i]',
        ].map((selector) => ({ selector, message: STYLE_OUTSIDE_CSS })),
      ],
      'decks/no-style-element': 'error',
    },
  },
  {
    files: ['src/**/*.css'],
    language: 'css/css',
    plugins: { css, decks: { rules: { 'no-hardcoded-values': noHardcodedValues } } },
    rules: {
      'css/use-baseline': ['error', { available: 'newly' }],
      'decks/no-hardcoded-values': 'error',
    },
  },
  {
    files: ['scripts/**/*.mjs', '.claude/**/*.mjs'],
    extends: [eslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        Buffer: 'readonly',
        URL: 'readonly',
        console: 'readonly',
        document: 'readonly',
        fetch: 'readonly',
        process: 'readonly',
        setTimeout: 'readonly',
        window: 'readonly',
      },
    },
    rules: {
      'no-unused-vars': ['error', { ignoreRestSiblings: true }],
    },
  },
]);
