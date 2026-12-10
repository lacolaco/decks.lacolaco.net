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
  'contrast-color',
  'color-contrast',
  'device-cmyk',
]);
const MATH_FUNCTIONS = new Set(
  'calc min max clamp abs sign round mod rem pow sqrt hypot exp log sin cos tan asin acos atan atan2'.split(
    ' ',
  ),
);

/** Which properties each token group sizes. A custom property may hold any of them. */
const GROUPS = [
  {
    tokens: /^--space-/,
    properties:
      /^(margin|padding|scroll-margin|scroll-padding|gap|row-gap|column-gap|grid-(row-|column-)?gap|inset|top|right|bottom|left)(-|$)|^(border-spacing|text-indent)$/,
  },
  { tokens: /^--font-size-/, properties: /^font(-size)?$/ },
  { tokens: /^--font-weight-/, properties: /^font(-weight)?$/ },
  { tokens: /^--radius-/, properties: /^border(-[a-z]+)*-radius$/ },
  {
    tokens: /^--(control-size|icon-size|header-height|container-max)$/,
    properties:
      /^(min-|max-)?(width|height|inline-size|block-size)$|^flex(-basis)?$|^grid(-template|-auto)?(-columns|-rows)?$|^column(s|-width)$/,
  },
  { tokens: /^--transition-/, properties: /^transition(-duration)?$/ },
];

/** Child nodes: an array in ESLint's tree, a css-tree `List` in a tree parsed here. */
const kids = (/** @type {any} */ node) =>
  /** @type {any[]} */ (Array.isArray(node.children) ? node.children : node.children.toArray());

/**
 * Units with a fixed ratio to px or ms. rem counts at the browser's default root size of 16px, which the site keeps.
 * @type {Record<string, [number, string]>}
 */
const UNITS = {
  px: [1, 'px'],
  rem: [16, 'px'],
  in: [96, 'px'],
  cm: [96 / 2.54, 'px'],
  mm: [96 / 25.4, 'px'],
  q: [96 / 101.6, 'px'],
  pt: [96 / 72, 'px'],
  pc: [16, 'px'],
  s: [1000, 'ms'],
  ms: [1, 'ms'],
  rad: [1, 'rad'],
  deg: [Math.PI / 180, 'rad'],
  grad: [Math.PI / 200, 'rad'],
  turn: [2 * Math.PI, 'rad'],
};

/** A magnitude in a common unit, or `null` for a unit without a fixed ratio (`vw`, `em`, `%`). */
function measure(/** @type {number} */ number, /** @type {string} */ unit) {
  const lower = unit.toLowerCase();
  if (lower === '') return { number, unit: '' };
  const ratio = UNITS[lower];
  return ratio ? { number: number * ratio[0], unit: ratio[1] } : null;
}

const spell = (/** @type {{ number: number, unit: string }} */ m) =>
  `${Number(Math.abs(m.number).toFixed(6))}${m.unit}`;

/**
 * A number with its unit, compared by value: `.5rem`, `0.50rem`, `5e-1REM`, `8px` and `6pt` are one quantity. A unit
 * without a fixed ratio keeps its own name.
 */
function quantity(/** @type {string} */ text) {
  const match = /^[-+]?(\d*\.?\d+(?:e[-+]?\d+)?)([a-z%]*)$/i.exec(text.trim());
  if (!match) return null;
  const number = Number(match[1]);
  const m = measure(number, match[2]);
  return m ? spell(m) : `${Number(number.toFixed(6))}${match[2].toLowerCase()}`;
}

/** @typedef {{ number: number, unit: string }} Amount */

/** Rounding strategies of `round()`. @type {Record<string, (x: number) => number>} */
const ROUNDING = {
  nearest: (x) => Math.floor(x + 0.5),
  up: Math.ceil,
  down: Math.floor,
  'to-zero': Math.trunc,
};

/**
 * Evaluates a math function (`calc()`, `clamp()`, `round()`, `pow()` and the rest) whose operands all have fixed
 * units, so `calc(0.4rem + 0.6rem)` is 16px. `null` when an operand is relative (`vw`, `%`) or a `var()`.
 * @returns {Amount | null}
 */
function evaluate(/** @type {any} */ fn) {
  const items = kids(fn).filter((/** @type {any} */ n) => n.type !== 'WhiteSpace');
  const name = fn.type === 'Function' ? fn.name.toLowerCase() : 'calc';
  if (name === 'calc') return expression(items);
  /** @type {any[][]} */
  const args = [[]];
  for (const item of items) {
    if (item.type === 'Operator' && item.value.trim() === ',') args.push([]);
    else args.at(-1)?.push(item);
  }
  let strategy = 'nearest';
  if (name === 'round' && args[0].length === 1 && args[0][0].type === 'Identifier') {
    strategy = args.shift()?.[0].name.toLowerCase();
  }
  const values = args.map((arg) => expression(arg));
  if (values.some((v) => v === null)) return null;
  const v = /** @type {Amount[]} */ (values);
  const sameUnit = v.every((x) => x.unit === v[0].unit);
  const unitless = v.every((x) => x.unit === '');
  const n = v.map((x) => x.number);
  const unit = v[0]?.unit ?? '';
  const of = (/** @type {number} */ number, u = unit) => ({ number, unit: u });
  switch (name) {
    case 'min':
      return sameUnit ? of(Math.min(...n)) : null;
    case 'max':
      return sameUnit ? of(Math.max(...n)) : null;
    case 'clamp':
      return sameUnit && n.length === 3 ? of(Math.max(n[0], Math.min(n[1], n[2]))) : null;
    case 'abs':
      return of(Math.abs(n[0]));
    case 'sign':
      return of(Math.sign(n[0]), '');
    case 'round': {
      const step = v.length > 1 ? v[1] : { number: 1, unit };
      const round = ROUNDING[strategy];
      if (!round || step.unit !== unit || step.number === 0) return null;
      return of(round(n[0] / step.number) * step.number);
    }
    case 'mod':
      return sameUnit && n[1] ? of(n[0] - n[1] * Math.floor(n[0] / n[1])) : null;
    case 'rem':
      return sameUnit && n[1] ? of(n[0] - n[1] * Math.trunc(n[0] / n[1])) : null;
    case 'hypot':
      return sameUnit ? of(Math.hypot(...n)) : null;
    case 'pow':
      return unitless ? of(n[0] ** n[1], '') : null;
    case 'sqrt':
      return unitless ? of(Math.sqrt(n[0]), '') : null;
    case 'exp':
      return unitless ? of(Math.exp(n[0]), '') : null;
    case 'log':
      return unitless ? of(Math.log(n[0]) / (n.length > 1 ? Math.log(n[1]) : 1), '') : null;
    case 'sin':
    case 'cos':
    case 'tan':
      return unit === 'rad' || unit === '' ? of(Math[name](n[0]), '') : null;
    case 'asin':
    case 'acos':
    case 'atan':
      return unitless ? of(Math[name](n[0]), 'rad') : null;
    case 'atan2':
      return sameUnit ? of(Math.atan2(n[0], n[1]), 'rad') : null;
  }
  return null;
}

/** `+ - * /` over fixed-unit operands, with the usual precedence. */
function expression(/** @type {any[]} */ items) {
  let i = 0;
  const operand = () => {
    const node = items[i++];
    if (!node) return null;
    if (node.type === 'Dimension') return measure(Number(node.value), node.unit);
    if (node.type === 'Number') return { number: Number(node.value), unit: '' };
    if (node.type === 'Identifier') {
      /** @type {Record<string, number>} */
      const constants = { pi: Math.PI, e: Math.E };
      const value = constants[node.name.toLowerCase()];
      return value === undefined ? null : { number: value, unit: '' };
    }
    if (node.type === 'Parentheses') return evaluate(node);
    if (node.type === 'Function' && MATH_FUNCTIONS.has(node.name.toLowerCase()))
      return evaluate(node);
    return null;
  };
  const term = () => {
    let left = operand();
    while (left && items[i]?.type === 'Operator' && '*/'.includes(items[i].value.trim())) {
      const op = items[i++].value.trim();
      const right = operand();
      if (!right) return null;
      if (op === '*') {
        if (left.unit && right.unit) return null;
        left = { number: left.number * right.number, unit: left.unit || right.unit };
      } else {
        if (right.unit || right.number === 0) return null;
        left = { number: left.number / right.number, unit: left.unit };
      }
    }
    return left;
  };
  let total = term();
  while (total && items[i]?.type === 'Operator' && '+-'.includes(items[i].value.trim())) {
    const op = items[i++].value.trim();
    const right = term();
    if (!right || right.unit !== total.unit) return null;
    total = {
      number: op === '+' ? total.number + right.number : total.number - right.number,
      unit: total.unit,
    };
  }
  return i === items.length ? total : null;
}

/**
 * A math function as the sorted list of its operands and operators: nested `calc()` and parentheses do not count, a
 * `var()` counts by its name only, and operand order does not matter. Two spellings of one formula get one key.
 */
function mathKey(/** @type {any} */ fn) {
  /** @type {string[]} */
  const leaves = [];
  kids(fn).forEach(function collect(/** @type {any} */ node) {
    switch (node.type) {
      case 'Function': {
        const name = node.name.toLowerCase();
        if (name === 'var') {
          leaves.push(`var:${kids(node)[0]?.name}`);
          return;
        }
        // `clamp(a, b, c)` is `max(a, min(b, c))`: the nesting of these functions does not tell formulas apart.
        if (!['calc', 'min', 'max', 'clamp'].includes(name)) leaves.push(`${name}(`);
        kids(node).forEach(collect);
        return;
      }
      case 'Parentheses':
        kids(node).forEach(collect);
        return;
      case 'Raw': {
        const parsed = parseRaw(node.value);
        if (parsed) kids(parsed).forEach(collect);
        return;
      }
      case 'Dimension':
        leaves.push(quantity(`${node.value}${node.unit}`) ?? '');
        return;
      case 'Number':
        leaves.push(quantity(String(node.value)) ?? '');
        return;
      case 'Percentage':
        leaves.push(`${Number(node.value)}%`);
        return;
      case 'Identifier':
        leaves.push(node.name.toLowerCase());
        return;
      case 'Operator':
        leaves.push(node.value.trim());
        return;
    }
  });
  const name = fn.name.toLowerCase();
  return [
    ['calc', 'min', 'max', 'clamp'].includes(name) ? '' : name,
    leaves
      .filter((leaf) => leaf !== ',')
      .sort()
      .join(' '),
  ].join('|');
}

/** Every math function in a value, `var()` fallbacks and custom property values included. */
function mathFunctions(/** @type {any} */ tree, /** @type {any[]} */ out = []) {
  walk(tree, (/** @type {any} */ node) => {
    if (node.type === 'Raw') {
      const parsed = parseRaw(node.value);
      if (parsed) mathFunctions(parsed, out);
    } else if (node.type === 'Function' && MATH_FUNCTIONS.has(node.name.toLowerCase())) {
      out.push(node);
    }
  });
  return out;
}

/**
 * The operations of one math argument as a tree, `*` and `/` binding tighter and both levels left to right, so
 * `x * 16 / 9` is `(x * 16) / 9`. Operands stay css-tree nodes.
 * @returns {any}
 */
function operations(/** @type {any[]} */ items) {
  let i = 0;
  const level = (/** @type {string} */ ops, /** @type {() => any} */ next) => {
    let left = next();
    while (items[i]?.type === 'Operator' && ops.includes(items[i].value.trim())) {
      const op = items[i++].value.trim();
      left = { op, left, right: next() };
    }
    return left;
  };
  // `(x)` and `calc(x)` group like the operations around them, so `(10px) + (6px)` is a sum of two literals.
  const operand = () => {
    const node = items[i++];
    const inner =
      node?.type === 'Parentheses' ||
      (node?.type === 'Function' && node.name.toLowerCase() === 'calc');
    return inner
      ? operations(kids(node).filter((/** @type {any} */ n) => n.type !== 'WhiteSpace'))
      : node;
  };
  const term = () => level('*/', operand);
  return level('+-', term);
}

const CONSTANTS = new Set(['infinity', '-infinity', 'pi', 'e']);

const isLiteral = (/** @type {any} */ node) =>
  node.type === 'Dimension' ||
  node.type === 'Number' ||
  node.type === 'Percentage' ||
  (node.type === 'Identifier' && CONSTANTS.has(node.name.toLowerCase()));

/** What a literal can be added to: its common unit (`px` for any length), `%`, or `''` for a plain number. */
function kindOf(/** @type {any} */ node) {
  if (node.type === 'Number' || node.type === 'Identifier') return '';
  if (node.type === 'Percentage') return '%';
  const unit = node.unit.toLowerCase();
  return UNITS[unit]?.[1] ?? unit;
}

/** Text with its comments and strings removed, to find escapes outside them. */
const outsideStrings = (/** @type {string} */ text) =>
  text.replace(/\/\*[\s\S]*?\*\/|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '');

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
  const closed = new WeakSet();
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
          out.push(node.value.trim());
          return;
        case 'Function':
          // A `var()` is the property it names; its fallback is checked on its own.
          if (node.name.toLowerCase() === 'var') {
            out.push('var(', kids(node)[0]?.name ?? '', ')');
            closed.add(node);
            return walk.skip;
          }
          out.push(`${node.name.toLowerCase()}(`);
          return;
        case 'Parentheses':
          out.push('(');
          return;
      }
    },
    leave(/** @type {any} */ node) {
      if ((node.type === 'Function' || node.type === 'Parentheses') && !closed.has(node)) {
        out.push(')');
      }
    },
  });
  return out;
}

/** The parts of a value and, separately, of each `var()` fallback and custom property value inside it. */
function sequences(/** @type {any} */ tree, /** @type {string[][]} */ out = []) {
  out.push(parts(tree));
  walk(tree, (/** @type {any} */ node) => {
    if (node.type === 'Raw') {
      const parsed = parseRaw(node.value);
      if (parsed) sequences(parsed, out);
    }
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
    const tree =
      amount === null && !/^var\(--[\w-]+\)$/.test(text) ? parse(text, { context: 'value' }) : null;
    const only = tree && kids(tree).length === 1 ? kids(tree)[0] : null;
    const formula =
      only?.type === 'Function' && MATH_FUNCTIONS.has(only.name.toLowerCase())
        ? mathKey(only)
        : null;
    const composite = tree && !formula ? parts(tree) : null;
    return { name, text, quantity: amount, composite, formula };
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
      fold: 'Write the result of `{{ value }}` as one value, so it is checked against the design tokens.',
      vendor: 'Use a design token or a standard value instead of the vendor keyword `{{ value }}`.',
      escape: 'Write CSS names without escapes so the design-token checks can read them.',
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

    const sameQuantity = (
      /** @type {string | null} */ amount,
      /** @type {typeof GROUPS} */ groups,
    ) =>
      tokens.filter(
        (t) =>
          t.quantity !== null && t.quantity === amount && groups.some((g) => g.tokens.test(t.name)),
      );

    /** Reports a value that repeats a composite token: a font list anywhere in it, or a formula in any spelling. */
    function checkComposites(/** @type {any} */ value, /** @type {any} */ loc) {
      const lists = sequences(value);
      const keys = new Set(mathFunctions(value).map(mathKey));
      const same = tokens.filter(
        (t) =>
          (t.composite &&
            lists.some((list) => contains(list, /** @type {string[]} */ (t.composite)))) ||
          (t.formula && keys.has(t.formula)),
      );
      if (same.length > 0) {
        context.report({
          loc,
          messageId: 'token',
          data: { tokens: tokenList(same), value: sourceCode.getText(value).trim() },
        });
      }
    }

    /** Literals already reported as foldable: nested groups are visited again on their own. */
    const reported = new WeakSet();

    const textOf = (/** @type {any} */ node) =>
      node.loc ? sourceCode.getText(node) : generate(node);

    /**
     * Reports each operation on two literals that one literal could replace (`10px + 6px`, `1vw * 2`, `a - -4px`):
     * unfolded, the sum could equal a token that no single literal in it equals.
     */
    function reportFoldable(/** @type {any} */ container, /** @type {any} */ loc) {
      const items = kids(container).filter((/** @type {any} */ n) => n.type !== 'WhiteSpace');
      /** @type {any[][]} */
      const args = [[]];
      for (const item of items) {
        if (item.type === 'Operator' && item.value.trim() === ',') args.push([]);
        else args.at(-1)?.push(item);
      }
      for (const arg of args) visit(operations(arg));
      // A zero of a relative unit (`max(10px, 0%)`, `10px + 0vw`) only hides the constant beside it.
      for (const item of items) {
        if (
          isLiteral(item) &&
          item.type !== 'Identifier' &&
          Number(item.value) === 0 &&
          !['', 'px', 'ms', 'rad'].includes(kindOf(item)) &&
          !reported.has(item)
        ) {
          reported.add(item);
          context.report({
            loc: item.loc ?? loc,
            messageId: 'fold',
            data: { value: generate(item) },
          });
        }
      }

      /** Reports a chain of `+ -` (or of `* /`) holding two literals that one could replace, then its operands. */
      function visit(/** @type {any} */ node) {
        if (!node?.op) return;
        const additive = '+-'.includes(node.op);
        /** @type {{ sign: string, node: any }[]} */
        const operands = [];
        (function flatten(/** @type {any} */ n, /** @type {string} */ sign) {
          if (n?.op && '+-'.includes(n.op) === additive) {
            flatten(n.left, sign);
            flatten(n.right, n.op);
          } else {
            operands.push({ sign, node: n });
          }
        })(node, '');
        const literals = operands.filter((o) => o.node && isLiteral(o.node));
        const kinds = literals.map((o) => kindOf(o.node));
        const foldable = additive
          ? new Set(kinds).size < kinds.length ||
            literals.some((o) => o.sign !== '' && String(o.node.value).startsWith('-'))
          : // A plain ratio (`x * 16 / 9`) hides no length; a length scaled by a literal does.
            kinds.includes('') && kinds.some((k) => k !== '');
        if (foldable && !reported.has(literals[0].node)) {
          for (const o of literals) reported.add(o.node);
          context.report({
            loc: literals[0].node.loc ?? loc,
            messageId: 'fold',
            data: {
              value: literals
                .map((o) => `${o.sign} ${generate(o.node)}`)
                .join(' ')
                .trim(),
            },
          });
        }
        for (const o of operands) visit(o.node);
      }
    }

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
          case 'Parentheses':
            reportFoldable(node, at);
            return;
          case 'Function': {
            const name = node.name.toLowerCase();
            if (MATH_FUNCTIONS.has(name)) {
              // A formula of constants hides its value from the token checks: write the value instead.
              if (evaluate(node)) {
                context.report({ loc: at, messageId: 'fold', data: { value: textOf(node) } });
                return walk.skip;
              }
              reportFoldable(node, at);
            }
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
            } else if (/^-(webkit|moz|ms|o|apple|khtml)-/.test(name)) {
              context.report({ loc: at, messageId: 'vendor', data: { value: node.name } });
            }
            return;
          case 'Dimension':
          case 'Number': {
            const literal =
              node.type === 'Dimension' ? `${node.value}${node.unit}` : String(node.value);
            const matches = sameQuantity(quantity(literal), groups);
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
        const head = node.prelude ? `${node.name} ${sourceCode.getText(node.prelude)}` : node.name;
        if (outsideStrings(head).includes('\\')) {
          context.report({ loc: node.loc, messageId: 'escape' });
        }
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
        // An escape (`r\\65 d`, `p\\61 dding`) spells a name the checks below would not recognise.
        if (outsideStrings(sourceCode.getText(node)).includes('\\')) {
          context.report({ loc: node.loc, messageId: 'escape' });
          return;
        }
        if (own && node.property.toLowerCase() === 'initial-value') {
          checkComposites(node.value, node.loc);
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
        checkComposites(node.value, node.loc);
        check(node.value, property, node.loc);
      },
    };
  },
};
