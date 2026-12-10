// @ts-check
// Flags literal values in CSS where a design token must be used: any colour, any shadow other than
// a `--shadow-*` token, and any length, weight or transition that equals a token of `:root` in `src/styles.css`.
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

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
    'whitesmoke yellow yellowgreen canvas canvastext'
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

/** Which properties each token group sizes. */
const GROUPS = [
  {
    tokens: /^--space-/,
    properties: /^(margin|padding|gap|row-gap|column-gap|inset|top|right|bottom|left)(-|$)/,
  },
  { tokens: /^--font-size-/, properties: /^font-size$/ },
  { tokens: /^--font-weight-/, properties: /^font-weight$/ },
  { tokens: /^--radius-/, properties: /^border(-[a-z]+)*-radius$/ },
  {
    tokens: /^--(control-size|icon-size|header-height|container-max)$/,
    properties: /^(min-|max-)?(width|height|inline-size|block-size)$|^flex-basis$/,
  },
];
const SIMPLE_VALUE = /^-?\d*\.?\d+[a-z%]*$/;

function readTokens() {
  const css = readFileSync(TOKEN_FILE, 'utf8');
  const root = css.slice(css.indexOf(':root {'), css.indexOf('\n}', css.indexOf(':root {')));
  const tokens = [];
  for (const [, name, value] of root.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
    tokens.push({ name, value: value.trim().replace(/\s+/g, ' ') });
  }
  return tokens;
}

/** @type {import('eslint').Rule.RuleModule} */
module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Use design tokens instead of literal colours, shadows and token-valued lengths',
    },
    messages: {
      colour: 'Use a colour token from `:root` of `src/styles.css` instead of `{{ value }}`.',
      shadow: 'Relief comes only from the `--shadow-*` tokens; use one of them.',
      token: 'Use {{ tokens }} instead of the literal `{{ value }}`.',
    },
    schema: [],
  },
  create(context) {
    const { sourceCode } = context;
    const tokens = readTokens();
    const isTokenFile = resolve(context.filename) === TOKEN_FILE;
    const preludes = [];
    /** @type {any} */
    let declaration = null;
    let exempt = false;

    const tokensFor = (/** @type {string} */ value) => {
      const property = declaration.property.toLowerCase();
      const groups = GROUPS.filter((group) => group.properties.test(property));
      return tokens
        .filter((t) => SIMPLE_VALUE.test(t.value) && t.value === value)
        .filter((t) => groups.some((group) => group.tokens.test(t.name)))
        .map((t) => `\`var(${t.name})\``);
    };

    return {
      Rule(/** @type {any} */ node) {
        preludes.push(sourceCode.getText(node.prelude));
      },
      'Rule:exit'() {
        preludes.pop();
      },
      Declaration(/** @type {any} */ node) {
        declaration = node;
        // The token definitions themselves: custom properties of `:root` in the token file.
        exempt =
          isTokenFile &&
          node.property.startsWith('--') &&
          preludes.some((p) => p.startsWith(':root'));
        if (exempt) return;
        const property = node.property.toLowerCase();
        const value = sourceCode.getText(node.value).trim();
        if (/^(box-shadow|text-shadow)$/.test(property)) {
          if (!/^(none|var\(--shadow-[\w-]+\)(\s*,\s*var\(--shadow-[\w-]+\))*)$/.test(value)) {
            context.report({ loc: node.loc, messageId: 'shadow' });
          }
          exempt = true;
          return;
        }
        if (property.startsWith('transition')) {
          for (const t of tokens.filter((t) => t.name.startsWith('--transition-'))) {
            if (value.includes(t.value)) {
              context.report({
                loc: node.loc,
                messageId: 'token',
                data: { tokens: `\`var(${t.name})\``, value: t.value },
              });
            }
          }
        }
      },
      'Declaration:exit'() {
        declaration = null;
        exempt = false;
      },
      Hash(/** @type {any} */ node) {
        if (declaration && !exempt) {
          context.report({ loc: node.loc, messageId: 'colour', data: { value: `#${node.value}` } });
        }
      },
      Function(/** @type {any} */ node) {
        if (declaration && !exempt && COLOUR_FUNCTIONS.has(node.name.toLowerCase())) {
          context.report({ loc: node.loc, messageId: 'colour', data: { value: `${node.name}()` } });
        }
        if (declaration && !exempt && node.name.toLowerCase() === 'drop-shadow') {
          context.report({ loc: node.loc, messageId: 'shadow' });
        }
      },
      Identifier(/** @type {any} */ node) {
        if (declaration && !exempt && NAMED_COLOURS.has(node.name.toLowerCase())) {
          context.report({ loc: node.loc, messageId: 'colour', data: { value: node.name } });
        }
      },
      Dimension(/** @type {any} */ node) {
        if (!declaration || exempt) return;
        const value = `${node.value}${node.unit}`;
        const matches = tokensFor(value);
        if (matches.length > 0) {
          context.report({
            loc: node.loc,
            messageId: 'token',
            data: { tokens: matches.join(' or '), value },
          });
        }
      },
      Number(/** @type {any} */ node) {
        if (!declaration || exempt) return;
        const matches = tokensFor(String(node.value));
        if (matches.length > 0) {
          context.report({
            loc: node.loc,
            messageId: 'token',
            data: { tokens: matches.join(' or '), value: node.value },
          });
        }
      },
    };
  },
};
