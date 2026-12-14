// @ts-check
const eslint = require('@eslint/js');
const { defineConfig } = require('eslint/config');
const { readdirSync } = require('node:fs');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');
const css = require('@eslint/css').default;
const stoicAngular = require('eslint-plugin-stoic-angular').default;
const noHardcodedValues = require('./scripts/eslint/no-hardcoded-values/no-hardcoded-values.cjs');
const noStyleElement = require('./scripts/eslint/no-style-element/no-style-element.cjs');
const noAngularAlias = require('./scripts/eslint/no-angular-alias/no-angular-alias.cjs');
const noInterpolatedDataUrl = require('./scripts/eslint/no-interpolated-data-url/no-interpolated-data-url.cjs');

const STYLE_OUTSIDE_CSS =
  "Write styles in the component's CSS file, where design tokens are enforced.";
/** Attributes that paint a colour: SVG presentation attributes and legacy HTML ones. */
const COLOUR_ATTRIBUTES =
  'fill|stroke|color|bgcolor|stop-color|flood-color|lighting-color|mathcolor|mathbackground|text|link|vlink|alink';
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
const DATA_URL = '(^|[^\\w])[\\x00-\\x20]*d[\\t\\n\\r]*a[\\t\\n\\r]*t[\\t\\n\\r]*a[\\t\\n\\r]*:';
/** DOM methods whose arguments the selectors check. */
const DOM_METHODS = '(setAttribute|setAttributeNS|createElement|createElementNS)';
/** Elements that paint or animate without a stylesheet: SVG filters and SMIL animations. */
const PAINT_ELEMENTS = '(^|:)(filter|fe[a-z]+|animate[a-z]*|set)$';

/** Inline images; tests of URL sanitising name them on purpose. */
const DATA_URL_SELECTOR = `Literal[value=/${DATA_URL}/i], TemplateElement[value.raw=/${DATA_URL}/i]`;

/** Selectors for scripts: inline scripts of HTML files reach the same DOM and style APIs as TypeScript does. */
const SCRIPT_SELECTORS = [
  // Styles set from script.
  "Identifier[name='style']",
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
  // `eval` and `Function` reached through any object.
  'MemberExpression:matches([property.name=/^(eval|Function)$/], [property.value=/^(eval|Function)$/])',
  DATA_URL_SELECTOR,
];

/** A route that names its component instead of loading it lazily; tests route to stub components. */
const EAGER_ROUTE_SELECTOR =
  "ObjectExpression:has(> Property:matches([key.name='path'], [key.value='path'])) > Property:matches([key.name='component'], [key.value='component'])";

/** Restricted syntax of the app's TypeScript. */
const TS_RESTRICTED_SYNTAX = [
  'error',
  {
    selector: EAGER_ROUTE_SELECTOR,
    message: 'Lazy-load the route with `loadComponent: () => import(...)`.',
  },
  {
    // `stoic-angular/no-legacy-forms` reports `@angular/forms` itself; these cover its subpaths other than `signals`,
    // which that rule leaves alone, and modules that a non-literal `import()`, `require()` or a `node_modules` path
    // would hide from the static checks.
    selector:
      "ImportExpression[source.type!='Literal'], CallExpression[callee.name='require'], :matches(ImportDeclaration, ImportExpression, ExportNamedDeclaration, ExportAllDeclaration)[source.value=/^@angular\\/forms\\/(?!signals$)/], TSImportType[argument.literal.value=/^@angular\\/forms\\/(?!signals$)/], TSImportType[argument.literal.value=/(^|\\/)node_modules(\\/|$)/], :matches(ImportDeclaration, ImportExpression, ExportNamedDeclaration, ExportAllDeclaration)[source.value=/(^|\\/)node_modules(\\/|$)/]",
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
    // Host bindings call the component's own methods and read its signals; the class body holds the logic.
    "Decorator Property:matches([key.name='host'], [key.value='host']) > ObjectExpression > Property[value.type!='Literal']",
    "Decorator Property:matches([key.name='host'], [key.value='host']) > ObjectExpression > Property[key.value=/^\\(/]:not([value.value=/^[a-z]\\w*(\\.set)?\\((\\$event|true|false|null)?\\)$/])",
    "Decorator Property:matches([key.name='host'], [key.value='host']) > ObjectExpression > Property[key.value=/^\\[/]:not([value.value=/^[a-z]\\w*(\\(\\))?$/])",
    "Decorator Property:matches([key.name='host'], [key.value='host']) > ObjectExpression > Property[value.value=/^(style|eval|Function|textContent|innerHTML|outerHTML|${STYLE_APIS})\\b/i]",
    "Decorator Property:matches([key.name='template'], [key.value='template'])[value.type!='TemplateLiteral'][value.type!='Literal']",
    "Decorator Property:matches([key.name='template'], [key.value='template']) > TemplateLiteral[expressions.length>0]",
    // Component and Directive under their own names, so the selectors above find every decorator.
    'ImportDeclaration[source.value=/^@angular\\//] > ImportNamespaceSpecifier',
    ...SCRIPT_SELECTORS,
  ].map((selector) => ({ selector, message: STYLE_OUTSIDE_CSS })),
];

/** Lints the inline scripts of an HTML page as virtual `.js` files beside the page. */
const inlineScripts = require('./scripts/eslint/inline-scripts/inline-scripts.cjs');

/** Each depth below `src/app/feature/` that holds a file, so the cross-feature rule covers every file. */
const FEATURE_DEPTHS = [
  ...new Set(
    readdirSync(`${__dirname}/src/app/feature`, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map(
        (entry) =>
          entry.parentPath.slice(`${__dirname}/src/app/feature`.length).split('/').length - 1,
      ),
  ),
];
const PDF_VIEWER_API = {
  regex: '/pdf-viewer/',
  message: 'Import the PDF viewer from its public API, `src/app/shared/pdf-viewer/index.ts`.',
};
const NO_FEATURE = {
  regex: '^(\\.\\./)+feature(/|$)',
  message: '`core/` and `shared/` import no feature, and a feature imports no other feature.',
};
const NO_CORE = {
  regex: '^(\\.\\./)+core(/|$)',
  message: '`shared/` imports nothing from `core/`: it holds parts that work in any app.',
};

/** `no-restricted-imports` for `files`: no `CommonModule`, plus `patterns`. A later entry replaces an earlier one. */
function restrictImports({ files, ignores = [], patterns }) {
  return {
    files,
    ignores,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@angular/common',
              importNames: ['CommonModule'],
              message:
                'Import only the directives and pipes the template uses, such as `NgOptimizedImage`.',
            },
          ],
          patterns,
        },
      ],
    },
  };
}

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
      'no-implied-eval': 'error',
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
          prefix: 'decks',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'decks',
          style: 'kebab-case',
        },
      ],
      '@angular-eslint/prefer-standalone': ['error', { allowExplicitStandalone: false }],
      '@angular-eslint/prefer-on-push-component-change-detection': [
        'error',
        { allowExplicitOnPush: false },
      ],
      '@angular-eslint/prefer-signal-model': 'error',
      '@angular-eslint/relative-url-prefix': 'error',
      '@angular-eslint/no-uncalled-signals': 'error',
      '@angular-eslint/computed-must-return': 'error',
      '@angular-eslint/no-global-document': 'error',
      '@angular-eslint/prefer-inject': 'error',
      'no-restricted-syntax': TS_RESTRICTED_SYNTAX,
      // Angular components/directives with metadata-only bodies are intentionally empty classes.
      '@typescript-eslint/no-extraneous-class': ['error', { allowWithDecorator: true }],
    },
  },
  {
    files: ['src/**/*.ts', 'worker/**/*.ts'],
    ignores: ['**/*.spec.ts'],
    extends: [stoicAngular.defaults()],
  },
  {
    // `defaults()` above leaves specs out; their test components follow the same Angular rules.
    files: ['src/**/*.spec.ts'],
    extends: [
      stoicAngular.configure({
        'no-template-url': true,
        'no-inline-styles': true,
        'no-legacy-forms': true,
        'readonly-framework-field': true,
        '@angular-eslint/prefer-host-metadata-property': true,
        '@angular-eslint/prefer-signals': true,
        '@angular-eslint/prefer-output-emitter-ref': true,
        '@angular-eslint/prefer-service-decorator': true,
      }),
    ],
    rules: {
      'no-restricted-syntax': TS_RESTRICTED_SYNTAX.filter(
        (entry) =>
          typeof entry !== 'object' ||
          ![DATA_URL_SELECTOR, EAGER_ROUTE_SELECTOR].includes(entry.selector),
      ),
    },
  },
  // Layers: `core/` never imports `feature/`; `shared/` never imports `core/` or `feature/`; a feature never imports
  // another feature. Everything outside the PDF viewer reaches it only through its public API.
  restrictImports({
    files: ['src/**/*.ts'],
    ignores: ['src/app/shared/pdf-viewer/**'],
    patterns: [PDF_VIEWER_API],
  }),
  restrictImports({ files: ['src/app/core/**/*.ts'], patterns: [PDF_VIEWER_API, NO_FEATURE] }),
  restrictImports({
    files: ['src/app/shared/**/*.ts'],
    ignores: ['src/app/shared/pdf-viewer/**'],
    patterns: [PDF_VIEWER_API, NO_CORE, NO_FEATURE],
  }),
  // A file `depth` directories below `src/app/feature/` leaves its own feature by climbing exactly `depth` levels.
  ...FEATURE_DEPTHS.map((depth) =>
    restrictImports({
      files: [`src/app/feature/${'*/'.repeat(depth)}*.ts`],
      patterns: [
        PDF_VIEWER_API,
        NO_FEATURE,
        {
          regex: `^(\\.\\./){${String(depth)}}(?!\\.\\./)`,
          message:
            'A feature imports no other feature. Move what two features share to `src/app/shared/` or `src/app/core/`.',
        },
      ],
    }),
  ),
  // The PDF viewer stays extractable: an import climbs at most to `src/app/shared/pdf-viewer/`, so a file in a
  // subdirectory may go up once.
  ...[
    { files: ['src/app/shared/pdf-viewer/*.ts'], outside: '^\\.\\./' },
    { files: ['src/app/shared/pdf-viewer/*/**/*.ts'], outside: '^(\\.\\./){2}' },
  ].map(({ files, outside }) =>
    restrictImports({
      files,
      patterns: [
        {
          regex: outside,
          message:
            'The PDF viewer stays extractable: it imports nothing from the app and takes what it needs through inputs, outputs and injection tokens.',
        },
      ],
    }),
  ),
  {
    files: ['**/*.html'],
    extends: [
      angular.configs.templateRecommended,
      angular.configs.templateAccessibility,
      stoicAngular.templateDefaults(),
    ],
    plugins: {
      decks: {
        rules: {
          'no-style-element': noStyleElement,
          'no-interpolated-data-url': noInterpolatedDataUrl,
        },
      },
    },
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
          `LiteralPrimitive[value=/${DATA_URL}/i], TemplateLiteralElement[text=/${DATA_URL}/i]`,
          'PropertyRead[name=/^(eval|Function)$/], LiteralPrimitive[value=/^(eval|Function)$/]',
          'Element[name=/^meta$/i] > TextAttribute[name=/^name$/i][value=/^theme-color$/i]',
          // SVG filters paint shadows; SVG animation elements set colours through their own attributes.
          `Element[name=/${PAINT_ELEMENTS}/i]`,
        ].map((selector) => ({ selector, message: STYLE_OUTSIDE_CSS })),
      ],
      'decks/no-style-element': 'error',
      'decks/no-interpolated-data-url': 'error',
    },
  },
  {
    files: ['src/index.html'],
    processor: inlineScripts,
  },
  {
    files: ['src/index.html/*.js'],
    languageOptions: {
      sourceType: 'script',
      // `no-implied-eval` follows these globals.
      globals: {
        setTimeout: 'readonly',
        setInterval: 'readonly',
        window: 'readonly',
        self: 'readonly',
      },
    },
    rules: {
      'no-eval': 'error',
      'no-new-func': 'error',
      'no-implied-eval': 'error',
      'no-restricted-syntax': [
        'error',
        ...SCRIPT_SELECTORS.map((selector) => ({ selector, message: STYLE_OUTSIDE_CSS })),
      ],
    },
  },
  {
    files: ['src/**/*.css'],
    language: 'css/css',
    extends: [stoicAngular.cssDefaults()],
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
