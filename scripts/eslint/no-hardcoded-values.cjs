// @ts-check
// Flags literal values in CSS where a design token of `:root` in `src/styles.css` must be used: any colour, any
// shadow other than a `--shadow-*` token, any length, weight or duration equal to a token, and any value equal to a
// composite token. Custom property values and `var()` fallbacks are checked like any other value.
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { parse, walk } = require('@eslint/css-tree');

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
    // Deprecated system colours browsers still paint.
    'activeborder activecaption appworkspace background buttonhighlight buttonshadow captiontext inactiveborder ' +
    'inactivecaption inactivecaptiontext infobackground infotext menu menutext scrollbar threeddarkshadow threedface ' +
    'threedhighlight threedlightshadow threedshadow window windowframe windowtext'
  ).split(' '),
);
/** Where a colour name is another keyword: `transition: background` names a property, `font: menu` a system font. */
/** @type {Record<string, RegExp>} */
const NOT_COLOUR = {
  background: /^(transition(-property)?|will-change)$/,
  menu: /^font$/,
};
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
      /^(margin|padding|scroll-margin|scroll-padding|gap|row-gap|column-gap|grid-(row-|column-)?gap|inset|top|right|bottom|left)(-|$)/,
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

/**
 * A number with its unit, compared by value: `.5rem`, `0.50rem`, `5e-1REM` and `8px` are one quantity. Seconds become
 * ms and rem become px at the browser's default root size of 16px, which the site keeps.
 */
function quantity(/** @type {string} */ text) {
  const match = /^[-+]?(\d*\.?\d+(?:e[-+]?\d+)?)([a-z%]*)$/i.exec(text.trim());
  if (!match) return null;
  let number = Number(match[1]);
  let unit = match[2].toLowerCase();
  if (unit === 's') {
    number *= 1000;
    unit = 'ms';
  } else if (unit === 'rem') {
    number *= 16;
    unit = 'px';
  }
  return `${number}${unit}`;
}

/** Parses a custom property value or a `var()` fallback; `null` when it is not a value. */
function parseRaw(/** @type {string} */ text) {
  try {
    return parse(text, { context: 'value' });
  } catch {
    return null;
  }
}

/**
 * A value as a list of comparable parts: numbers by quantity, names and strings by their lowercased words (so
 * `'IBM Plex Sans JP'` and `IBM Plex Sans JP` are one font), functions as `name(` ... `)`, and no whitespace.
 */
function parts(/** @type {any} */ tree, /** @type {string[]} */ out = []) {
  walk(tree, {
    enter(/** @type {any} */ node) {
      switch (node.type) {
        case 'Raw': {
          const parsed = parseRaw(node.value);
          if (parsed) parts(parsed, out);
          return;
        }
        case 'Dimension':
          out.push(quantity(`${node.value}${node.unit}`) ?? `${node.value}${node.unit}`);
          return;
        case 'Number':
          out.push(quantity(String(node.value)) ?? String(node.value));
          return;
        case 'Percentage':
          out.push(`${Number(node.value)}%`);
          return;
        case 'Identifier':
          out.push(node.name.toLowerCase());
          return;
        case 'String':
          out.push(...node.value.toLowerCase().trim().split(/\s+/));
          return;
        case 'Hash':
          out.push(`#${node.value.toLowerCase()}`);
          return;
        case 'Operator':
          out.push(node.value);
          return;
        case 'Function':
          out.push(`${node.name.toLowerCase()}(`);
          return;
        case 'Parentheses':
          out.push('(');
          return;
      }
    },
    leave(/** @type {any} */ node) {
      if (node.type === 'Function' || node.type === 'Parentheses') out.push(')');
    },
  });
  return out;
}

/** Whether `needle` occurs in `haystack` as a run of consecutive parts. */
function contains(/** @type {string[]} */ haystack, /** @type {string[]} */ needle) {
  for (let i = 0; i + needle.length <= haystack.length; i++) {
    if (needle.every((part, k) => haystack[i + k] === part)) return true;
  }
  return false;
}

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
    // A composite token (`clamp()`, a font list) is matched by its parts wherever they occur in a value; an alias
    // such as `--focus: var(--text)` names a role and is not a literal.
    const composite =
      amount === null && !/^var\(--[\w-]+\)$/.test(text)
        ? parts(parse(text, { context: 'value' }))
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
    /** The custom property each enclosing `@property` registers; its `initial-value` is that property's value. */
    /** @type {(string | null)[]} */
    const registered = [];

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
        switch (node.type) {
          case 'Raw': {
            const tree = parseRaw(node.value);
            if (tree) check(tree, property, at);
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
            const name = node.name.toLowerCase();
            if (NAMED_COLOURS.has(name) && !NOT_COLOUR[name]?.test(property)) {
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
      Atrule(/** @type {any} */ node) {
        atrules++;
        const name =
          node.name.toLowerCase() === 'property' && node.prelude
            ? sourceCode.getText(node.prelude).trim()
            : null;
        registered.push(name);
        if (name !== null && tokenNames.has(name)) {
          context.report({ loc: node.loc, messageId: 'redefine', data: { name } });
        }
      },
      'Atrule:exit'() {
        atrules--;
        registered.pop();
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
        const own = registered.at(-1);
        if (own && node.property.toLowerCase() === 'initial-value') {
          check(node.value, own, node.loc);
          return;
        }
        // `-webkit-box-shadow` paints what `box-shadow` paints.
        const property = node.property.toLowerCase().replace(/^-(webkit|moz|ms|o)-/, '');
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
        const valueParts = parts(node.value);
        const same = tokens.filter((t) => t.composite && contains(valueParts, t.composite));
        if (same.length > 0) {
          context.report({
            loc: node.loc,
            messageId: 'token',
            data: { tokens: tokenList(same), value: sourceCode.getText(node.value).trim() },
          });
        }
        check(node.value, property, node.loc);
      },
    };
  },
};
