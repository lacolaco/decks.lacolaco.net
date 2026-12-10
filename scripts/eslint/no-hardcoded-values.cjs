// @ts-check
// Flags literal values in CSS where a design token of `:root` in `src/styles.css` must be used: any colour, any
// shadow other than a `--shadow-*` token, any length, weight or duration equal to a token, and any value equal to a
// composite token. Custom property values and `var()` fallbacks are checked like any other value.
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { generate, parse, walk } = require('@eslint/css-tree');

const TOKEN_FILE = resolve(__dirname, '../../src/styles.css');

const NAMED_COLOURS = new Set(
  (
    'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood ' +
    'cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray ' +
    'darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen ' +
    'darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue ' +
    'firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew ' +
    'hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
    'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray ' +
    'lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue ' +
    'mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred ' +
    'midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid ' +
    'palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple ' +
    'rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue ' +
    'slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white ' +
    'whitesmoke yellow yellowgreen ' +
    // CSS Color 4 system colours.
    'accentcolor accentcolortext activetext buttonborder buttonface buttontext canvas canvastext field fieldtext ' +
    'graytext highlight highlighttext linktext mark marktext selecteditem selecteditemtext visitedtext ' +
    // Deprecated system colours browsers still paint; `background` and `menu` are left out as they are also keywords.
    'activeborder activecaption appworkspace buttonhighlight buttonshadow captiontext inactiveborder ' +
    'inactivecaption inactivecaptiontext infobackground infotext menutext scrollbar threeddarkshadow threedface ' +
    'threedhighlight threedlightshadow threedshadow window windowframe windowtext'
  ).split(' '),
);
const COLOUR_FUNCTIONS = new Set([
  'rgb',
  'rgba',
  'hsl',
  'hsla',
  'hwb',
  'lab',
  'lch',
  'oklab',
  'oklch',
  'color',
  'color-mix',
  'light-dark',
]);

/** Which properties each token group sizes. A custom property may hold any of them. */
const GROUPS = [
  {
    tokens: /^--space-/,
    properties:
      /^(margin|padding|scroll-margin|scroll-padding|gap|row-gap|column-gap|inset|top|right|bottom|left)(-|$)/,
  },
  { tokens: /^--font-size-/, properties: /^font(-size)?$/ },
  { tokens: /^--font-weight-/, properties: /^font(-weight)?$/ },
  { tokens: /^--radius-/, properties: /^border(-[a-z]+)*-radius$/ },
  {
    tokens: /^--(control-size|icon-size|header-height|container-max)$/,
    properties: /^(min-|max-)?(width|height|inline-size|block-size)$|^flex(-basis)?$/,
  },
  { tokens: /^--transition-/, properties: /^transition(-duration)?$/ },
];

/** A number with its unit, compared by value: `.5rem`, `0.50rem` and `0.5REM` are one quantity; seconds become ms. */
function quantity(/** @type {string} */ text) {
  const match = /^[-+]?(\d*\.?\d+)([a-z%]*)$/i.exec(text.trim());
  if (!match) return null;
  let number = Number(match[1]);
  let unit = match[2].toLowerCase();
  if (unit === 's') {
    number *= 1000;
    unit = 'ms';
  }
  return `${number}${unit}`;
}

/** One spelling of a value: quotes, spaces and letter case no longer tell two equal values apart. */
const canonical = (/** @type {any} */ tree) => generate(tree).toLowerCase();

function readTokens() {
  const css = readFileSync(TOKEN_FILE, 'utf8');
  // The first top-level `:root` rule of the token file holds the tokens.
  const start = css.indexOf(':root {');
  const root = css.slice(start, css.indexOf('\n}', start));
  return [...root.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => {
    const text = value.trim().replace(/\s+/g, ' ');
    // A transition token is its duration and easing; its duration is what a literal can repeat.
    const first = name.startsWith('--transition-') ? text.split(' ')[0] : text;
    const amount = quantity(first);
    // A composite token (`clamp()`, a font list) is matched by its canonical spelling; an alias such as
    // `--focus: var(--text)` names a role and is not a literal.
    const composite =
      amount === null && !/^var\(--[\w-]+\)$/.test(text)
        ? canonical(parse(text, { context: 'value' }))
        : null;
    return { name, text, quantity: amount, composite };
  });
}

/** @type {import('eslint').Rule.RuleModule} */
module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Use design tokens instead of literal colours, shadows and token-valued literals',
    },
    messages: {
      colour: 'Use a colour token from `:root` of `src/styles.css` instead of `{{ value }}`.',
      shadow:
        'Relief comes only from the `--shadow-*` tokens of `:root` in `src/styles.css`; use one of them.',
      token: 'Use {{ tokens }} instead of the literal `{{ value }}`.',
      redefine:
        '`{{ name }}` is a design token; define tokens only in `:root` of `src/styles.css`.',
    },
    schema: [],
  },
  create(context) {
    const { sourceCode } = context;
    const tokens = readTokens();
    const tokenNames = new Set(tokens.map((t) => t.name));
    const isTokenFile = resolve(context.filename) === TOKEN_FILE;
    const tokenOffset = sourceCode.text.indexOf(':root {');
    /** @type {any[]} */
    const rules = [];
    let atrules = 0;
    let atrulePrelude = 0;

    const tokenList = (/** @type {{ name: string }[]} */ list) =>
      list.map((t) => `\`var(${t.name})\``).join(' or ');

    /** Checks one value tree, parsing the `Raw` parts (custom property values, `var()` fallbacks) on the way. */
    function check(
      /** @type {any} */ value,
      /** @type {string} */ property,
      /** @type {any} */ loc,
    ) {
      const groups = property.startsWith('--')
        ? GROUPS
        : GROUPS.filter((g) => g.properties.test(property));
      walk(value, (/** @type {any} */ node) => {
        const at = node.loc ?? loc;
        if (node.type === 'Value' || node.type === 'Function') {
          const spelling = canonical(node);
          const same = tokens.filter((t) => t.composite === spelling);
          if (same.length > 0) {
            context.report({
              loc: at,
              messageId: 'token',
              data: { tokens: tokenList(same), value: generate(node) },
            });
            return walk.skip;
          }
        }
        switch (node.type) {
          case 'Raw': {
            let tree;
            try {
              tree = parse(node.value, { context: 'value' });
            } catch {
              return;
            }
            check(tree, property, at);
            return;
          }
          case 'Hash':
            context.report({ loc: at, messageId: 'colour', data: { value: `#${node.value}` } });
            return;
          case 'Function': {
            const name = node.name.toLowerCase();
            // One report per colour or shadow: its arguments are part of the same literal.
            if (COLOUR_FUNCTIONS.has(name)) {
              context.report({ loc: at, messageId: 'colour', data: { value: `${node.name}()` } });
              return walk.skip;
            }
            if (name === 'drop-shadow') {
              context.report({ loc: at, messageId: 'shadow' });
              return walk.skip;
            }
            return;
          }
          case 'Identifier':
            if (NAMED_COLOURS.has(node.name.toLowerCase())) {
              context.report({ loc: at, messageId: 'colour', data: { value: node.name } });
            }
            return;
          case 'Dimension':
          case 'Number': {
            const literal =
              node.type === 'Dimension' ? `${node.value}${node.unit}` : String(node.value);
            const amount = quantity(literal);
            const matches = tokens.filter(
              (t) =>
                t.quantity !== null &&
                t.quantity === amount &&
                groups.some((g) => g.tokens.test(t.name)),
            );
            if (matches.length > 0) {
              context.report({
                loc: at,
                messageId: 'token',
                data: { tokens: tokenList(matches), value: literal },
              });
            }
            return;
          }
        }
      });
    }

    return {
      Rule(/** @type {any} */ node) {
        rules.push(node);
      },
      'Rule:exit'() {
        rules.pop();
      },
      Atrule() {
        atrules++;
      },
      'Atrule:exit'() {
        atrules--;
      },
      AtrulePrelude() {
        atrulePrelude++;
      },
      'AtrulePrelude:exit'() {
        atrulePrelude--;
      },
      Declaration(/** @type {any} */ node) {
        // A condition such as `@supports (color: oklch(0 0 0))` tests a feature; it styles nothing.
        if (atrulePrelude > 0) return;
        const property = node.property.toLowerCase();
        if (property.startsWith('--')) {
          // The token definitions: custom properties of the first top-level `:root` rule in the token file.
          if (
            isTokenFile &&
            atrules === 0 &&
            rules.length === 1 &&
            rules[0].loc.start.offset === tokenOffset
          ) {
            return;
          }
          if (tokenNames.has(node.property)) {
            context.report({ loc: node.loc, messageId: 'redefine', data: { name: node.property } });
            return;
          }
        }
        // Custom property names are case-sensitive: `var(--Shadow-Raised)` is not the `--shadow-raised` token.
        const text = sourceCode.getText(node.value).trim().replace(/\s+/g, ' ');
        if (/(^|-)(box|text)-shadow$/.test(property)) {
          const parts = text.split(',').map((part) => part.trim());
          const shadowTokens = parts.map((part) => /^var\((--shadow-[\w-]+)\)$/.exec(part)?.[1]);
          if (
            text.toLowerCase() !== 'none' &&
            !shadowTokens.every((name) => name !== undefined && tokenNames.has(name))
          ) {
            context.report({ loc: node.loc, messageId: 'shadow' });
          }
          return;
        }
        check(node.value, property, node.loc);
      },
    };
  },
};
