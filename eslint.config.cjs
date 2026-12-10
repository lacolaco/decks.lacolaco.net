// @ts-check
const eslint = require('@eslint/js');
const { defineConfig } = require('eslint/config');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');
const css = require('@eslint/css').default;
const noHardcodedValues = require('./scripts/eslint/no-hardcoded-values.cjs');
const noStyleElement = require('./scripts/eslint/no-style-element.cjs');
const noAngularAlias = require('./scripts/eslint/no-angular-alias.cjs');

const STYLE_OUTSIDE_CSS =
  "Write styles in the component's CSS file, where design tokens are enforced.";
/** Attributes that paint a colour: SVG presentation attributes and legacy HTML ones. */
const COLOUR_ATTRIBUTES = 'fill|stroke|color|bgcolor|stop-color|flood-color|lighting-color';
/** DOM and Angular APIs that write styles or unsanitised HTML from script. */
const STYLE_APIS = [
  'CSSStyleSheet',
  'adoptedStyleSheets',
  'attributeStyleMap',
  'cssText',
  'innerHTML',
  'outerHTML',
  'insertAdjacentHTML',
  'srcdoc',
  'setHTMLUnsafe',
  'parseHTMLUnsafe',
  'createContextualFragment',
  'createAttribute',
  'createAttributeNS',
  'setAttributeNode',
  'setAttributeNodeNS',
  'bypassSecurityTrustStyle',
  'bypassSecurityTrustHtml',
  'setStyle',
  'setProperty',
  'insertRule',
  'replaceSync',
  'animate',
  'Animation',
  'KeyframeEffect',
  'DOMParser',
  'parseFromString',
  'XSLTProcessor',
  'write',
  'writeln',
  'execCommand',
  'styleMap',
  'setHTML',
  'parseHTML',
  'registerProperty',
  'addRule',
  // Canvas paint: colours and shadows drawn from script.
  'fillStyle',
  'strokeStyle',
  'shadowColor',
  'shadowBlur',
  'shadowOffsetX',
  'shadowOffsetY',
  'addColorStop',
  // Existing stylesheets and the rules in them.
  'styleSheets',
  'sheet',
  'ownerNode',
  'cssRules',
  'appendRule',
  'setKeyframes',
].join('|');
/** `data:` as a URL parser reads it: tabs and line breaks inside the scheme and control characters before it drop out. */
const DATA_URL = '^[\\x00-\\x20]*d[\\t\\n\\r]*a[\\t\\n\\r]*t[\\t\\n\\r]*a[\\t\\n\\r]*:';
/** DOM methods whose arguments the selectors check. */
const DOM_METHODS = '(setAttribute|setAttributeNS|createElement|createElementNS)';
/** Elements that paint or animate without a stylesheet: SVG filters and SMIL animations. */
const PAINT_ELEMENTS = '(^|:)(filter|fe[a-z]+|animate[a-z]*|set)$';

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
      'no-eval': 'error',
      'no-new-func': 'error',
      // Numbers in template literals are unambiguous; wrapping them in String() only adds noise.
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['src/**/*.ts'],
    extends: [angular.configs.tsRecommended],
    processor: angular.processInlineTemplates,
    plugins: { decks: { rules: { 'no-angular-alias': noAngularAlias } } },
    rules: {
      'decks/no-angular-alias': 'error',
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
          // `import()` and `require()` reach the modules `no-restricted-imports` checks.
          selector:
            "ImportExpression[source.type!='Literal'], ImportExpression[source.value=/^@angular\\/forms(\\/(?!signals$).*)?$/], ImportDeclaration[source.value=/^@angular\\/forms\\/(?!signals$)/], ExportNamedDeclaration[source.value=/^@angular\\/forms(\\/(?!signals$).*)?$/], ExportAllDeclaration[source.value=/^@angular\\/forms(\\/(?!signals$).*)?$/], CallExpression[callee.name='require']",
          message: 'Use Signal Forms from `@angular/forms/signals`, imported statically.',
        },
        {
          selector: "Decorator[expression.callee.name='NgModule']",
          message: 'Use standalone components, directives and pipes instead of an NgModule.',
        },
        {
          // A CSS file beside the component, inside `src/` where the design-token lint runs.
          selector:
            "Decorator Property:matches([key.name='styleUrl'], [key.value='styleUrl']):not([value.value=/^\\.\\/[\\w.-]+\\.css$/])",
          message: 'Reference a CSS file beside the component, such as `./name.css`.',
        },
        {
          selector: "Decorator Property:matches([key.name='styleUrls'], [key.value='styleUrls'])",
          message: 'Use one `styleUrl` with a CSS file beside the component.',
        },
        // Styles outside the CSS files would escape their design-token lint. Component metadata is a literal object
        // with plain keys, so the selectors below see every key.
        ...[
          'Decorator > CallExpression[callee.name=/^(Component|Directive)$/] > *.arguments:not(ObjectExpression)',
          "Decorator > CallExpression > ObjectExpression > :matches(SpreadElement, Property[computed=true], Property[key.type!='Identifier'])",
          "Decorator > :not(CallExpression[callee.type='Identifier'])",
          "Decorator Property:matches([key.name='host'], [key.value='host'])[value.type!='ObjectExpression']",
          "Decorator Property:matches([key.name='host'], [key.value='host']) > ObjectExpression > :matches(SpreadElement, Property[computed=true])",
          // Host metadata may only listen to events and set classes, ARIA, role, tabindex and data attributes.
          "Decorator Property:matches([key.name='host'], [key.value='host']) > ObjectExpression > Property:not([key.value=/^(\\([\\w:.-]+\\)|\\[class\\.[\\w-]+\\]|\\[attr\\.(aria-[\\w-]+|role|tabindex|data-[\\w-]+)\\]|class|role|tabindex|aria-[\\w-]+|data-[\\w-]+)$/]):not([key.name=/^(class|role|tabindex)$/])",
          "Decorator Property:matches([key.name='template'], [key.value='template'])[value.type!='TemplateLiteral'][value.type!='Literal']",
          "Decorator Property:matches([key.name='template'], [key.value='template']) > TemplateLiteral[expressions.length>0]",
          // Component and Directive under their own names, so the selectors above find every decorator.
          'ImportDeclaration[source.value=/^@angular\\//] > ImportNamespaceSpecifier',
          // Styles set from script: only `<element>.style.aspectRatio`, a slide's own shape, which no token holds.
          "Identifier[name='style']:not(MemberExpression[property.name='aspectRatio'] > MemberExpression.object > Identifier.property)",
          ':matches(Literal[value=/^style$|stylesheet/i], TemplateElement[value.raw=/^style$|stylesheet/i])',
          // A template literal without expressions is a string like any other.
          `TemplateElement[value.raw=/^(${STYLE_APIS}|filter)$/i], TemplateElement[value.raw=/^${DOM_METHODS}$/]`,
          `Identifier[name=/^(${STYLE_APIS})$/], Literal[value=/^(${STYLE_APIS})$/i]`,
          // A canvas filter draws shadows; `filter` is otherwise an array method, so only an assignment counts.
          "MemberExpression[property.name='filter']:not(CallExpression > MemberExpression.callee)",
          "Property[key.name='filter'], Literal[value=/^filter$/i]",
          // DOM methods checked by their arguments below are called directly, never through `.call()` or a copy.
          `MemberExpression[property.name=/^${DOM_METHODS}$/]:not(CallExpression > MemberExpression.callee), Literal[value=/^${DOM_METHODS}$/]`,
          `CallExpression[callee.property.name='setAttribute']:matches([arguments.0.type!='Literal'], [arguments.0.value=/^(${COLOUR_ATTRIBUTES})$/i])`,
          `CallExpression[callee.property.name='setAttributeNS']:matches([arguments.1.type!='Literal'], [arguments.1.value=/^(${COLOUR_ATTRIBUTES})$/i])`,
          `CallExpression[callee.property.name='createElement']:matches([arguments.0.type!='Literal'], [arguments.0.value=/${PAINT_ELEMENTS}/i])`,
          `CallExpression[callee.property.name='createElementNS']:matches([arguments.1.type!='Literal'], [arguments.1.value=/${PAINT_ELEMENTS}/i])`,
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
          // Stylesheets and unsanitised HTML.
          'TextAttribute[name=/^(rel|as)$/i][value=/^(.*\\s)?(stylesheet|style)(\\s.*)?$/i]',
          'BoundAttribute[keySpan.details=/^(attr\\.)?(rel|as|srcdoc|outerhtml)$/i]',
          'TextAttribute[name=/^srcdoc$/i]',
          // Inline images and the browser's theme colour.
          `TextAttribute[value=/${DATA_URL}/i]`,
          // Template statements and expressions reach the same DOM and style APIs as scripts do.
          `PropertyRead[name=/^(style|${STYLE_APIS}|filter|textContent)$/i]`,
          `LiteralPrimitive[value=/^(style|${STYLE_APIS}|filter|textContent)$/i], LiteralPrimitive[value=/^${DOM_METHODS}$/], PropertyRead[name=/^${DOM_METHODS}$/]`,
          'Element[name=/^meta$/i] > TextAttribute[name=/^name$/i][value=/^theme-color$/i]',
          // SVG filters paint shadows; SVG animation elements set colours through their own attributes.
          `Element[name=/${PAINT_ELEMENTS}/i]`,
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
