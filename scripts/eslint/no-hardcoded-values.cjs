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

/** `data:` as a URL parser reads it: tabs and line breaks inside the scheme and control characters before it drop out. */
const DATA_URL = /^[\x00-\x20]*d[\t\n\r]*a[\t\n\r]*t[\t\n\r]*a[\t\n\r]*:/i;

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

/** A math function applied to operands that are all constants. `null` when the units do not fit. */
function apply(
  /** @type {string} */ name,
  /** @type {string} */ strategy,
  /** @type {Amount[]} */ v,
) {
  const sameUnit = v.every((x) => x.unit === v[0].unit);
  const unitless = v.every((x) => x.unit === '');
  const n = v.map((x) => x.number);
  const unit = v[0]?.unit ?? '';
  const of = (/** @type {number} */ number, u = unit) => ({ number, unit: u });
  switch (name) {
    case 'calc':
      return v.length === 1 ? v[0] : null;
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

/**
 * A formula as a polynomial in its variables. A factor is a fixed unit (`px`, `ms`, `rad`), a relative unit (`vw`,
 * `%`), a `var()`, or a sub-formula that is not a polynomial (`[min(...)]`), each with its power. Fixed units are
 * factors like any other, so `48px / 3px` is the plain number 16 and `x - x` is nothing.
 * @typedef {{ coef: number, factors: Map<string, number> }} Term
 * @typedef {Map<string, Term>} Poly
 * @typedef {[number, number]} Range
 */

const FIXED = new Set(['px', 'ms', 'rad']);
const EPSILON = 1e-9;
const ANY = /** @type {Range} */ ([-Infinity, Infinity]);

/** The range each non-polynomial sub-formula takes, by its key. A key always names the same formula. */
/** @type {Map<string, Range>} */
const RANGES = new Map();

/** The arguments of each `min()` and `max()` sub-formula, so nested ones flatten into one. */
/** @type {Map<string, { name: string, args: Poly[] }>} */
const EXTREMA = new Map();

const termKey = (/** @type {Map<string, number>} */ factors) =>
  [...factors]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([f, e]) => (e === 1 ? f : `${f}^${e}`))
    .join('·');

function poly(/** @type {number} */ coef, /** @type {Map<string, number>} */ factors = new Map()) {
  /** @type {Poly} */
  const p = new Map();
  if (!(Math.abs(coef) < EPSILON)) p.set(termKey(factors), { coef, factors });
  return p;
}

const factor = (/** @type {string} */ name) => poly(1, new Map([[name, 1]]));

function add(/** @type {Poly} */ a, /** @type {Poly} */ b, sign = 1) {
  const sum = new Map(a);
  for (const [key, term] of b) {
    const coef = (sum.get(key)?.coef ?? 0) + sign * term.coef;
    if (Math.abs(coef) < EPSILON) sum.delete(key);
    else sum.set(key, { coef, factors: term.factors });
  }
  return sum;
}

function multiply(/** @type {Poly} */ a, /** @type {Poly} */ b) {
  /** @type {Poly} */
  let product = new Map();
  for (const x of a.values()) {
    for (const y of b.values()) {
      const factors = new Map(x.factors);
      for (const [f, e] of y.factors) {
        const power = (factors.get(f) ?? 0) + e;
        if (power === 0) factors.delete(f);
        else factors.set(f, power);
      }
      product = add(product, poly(x.coef * y.coef, factors));
    }
  }
  return product;
}

/** `a / b` for a divisor of one term; `null` for a sum, which is no polynomial. */
function divide(/** @type {Poly} */ a, /** @type {Poly} */ b) {
  const [only] = b.values();
  if (b.size !== 1 || only.coef === 0) return null;
  const inverse = new Map([...only.factors].map(([f, e]) => [f, -e]));
  return multiply(a, poly(1 / only.coef, inverse));
}

/** A formula that depends on no variable: every factor is a fixed unit. */
const isConstant = (/** @type {Poly} */ p) =>
  [...p.values()].every((t) => [...t.factors.keys()].every((f) => FIXED.has(f)));

/** A constant formula as one amount, or `null` when its terms mix units. */
function amountOf(/** @type {Poly} */ p) {
  if (!isConstant(p) || p.size > 1) return null;
  const [only] = p.values();
  if (!only) return { number: 0, unit: '' };
  const [f, e] = [...only.factors][0] ?? ['', 1];
  return only.factors.size <= 1 && e === 1 ? { number: only.coef, unit: f } : null;
}

/** The fixed-unit part of a formula (`16px` in `100% + 16px`), as one amount per unit. */
const constantTerms = (/** @type {Poly} */ p) =>
  [...p.values()]
    .filter((t) => t.factors.size === 1 && FIXED.has([...t.factors.keys()][0]))
    .map((t) => ({ number: t.coef, unit: [...t.factors.keys()][0] }));

const fromAmount = (/** @type {Amount} */ a) =>
  poly(a.number, a.unit ? new Map([[a.unit, 1]]) : new Map());

/** One key per formula, whatever its spelling: terms sorted, coefficients rounded. */
const polyKey = (/** @type {Poly} */ p) =>
  [...p]
    .map(([key, t]) => `${Number(t.coef.toFixed(6))}*${key}`)
    .sort()
    .join('+') || '0';

/** Interval product, with `0 * ∞` as 0. */
function times(/** @type {Range} */ a, /** @type {Range} */ b) {
  const products = [a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1]].map((x) =>
    Number.isNaN(x) ? 0 : x,
  );
  return /** @type {Range} */ ([Math.min(...products), Math.max(...products)]);
}

function power(/** @type {Range} */ r, /** @type {number} */ e) {
  if (e < 0) {
    const [lo, hi] = power(r, -e);
    return lo <= 0 && hi >= 0 ? ANY : /** @type {Range} */ ([1 / hi, 1 / lo]);
  }
  let out = /** @type {Range} */ ([1, 1]);
  for (let i = 0; i < e; i++) out = times(out, r);
  return out;
}

/** The values a formula can take: lengths in px, relative units never negative, a `var()` anything. */
function range(/** @type {Poly} */ p) {
  let lo = 0;
  let hi = 0;
  for (const t of p.values()) {
    let r = /** @type {Range} */ ([t.coef, t.coef]);
    for (const [f, e] of t.factors) {
      const of = FIXED.has(f)
        ? /** @type {Range} */ ([1, 1])
        : (RANGES.get(f) ?? (f.startsWith('var(') ? ANY : /** @type {Range} */ ([0, Infinity])));
      r = times(r, power(of, e));
    }
    lo += r[0];
    hi += r[1];
  }
  return /** @type {Range} */ ([
    Number.isNaN(lo) ? -Infinity : lo,
    Number.isNaN(hi) ? Infinity : hi,
  ]);
}

/** The fixed unit of the first constant term among some formulas, for a sub-formula that turns out constant. */
function unitOf(/** @type {Poly[]} */ args) {
  for (const p of args) {
    for (const t of p.values()) {
      const [f] = t.factors.keys();
      if (t.factors.size === 1 && FIXED.has(f)) return f;
    }
  }
  return '';
}

/** A sub-formula that is no polynomial: a constant when its range is one value, else a factor of its own. */
function opaque(/** @type {string} */ key, /** @type {Range} */ r, /** @type {string} */ unit) {
  if (r[0] === r[1] && Number.isFinite(r[0])) return fromAmount({ number: r[0], unit });
  const name = `[${key}]`;
  RANGES.set(name, r);
  return factor(name);
}

/**
 * The key of a formula held between two constant bounds: `max(a, min(x, c))` and `min(c, max(a, x))` are both
 * `clamp(a, x, c)` when `a <= c`. `null` for any other `min()` or `max()`.
 */
function bounded(/** @type {'min' | 'max'} */ name, /** @type {Poly[]} */ list) {
  if (list.length !== 2) return null;
  const bound = list.find((p) => amountOf(p) !== null);
  const other = list.find((p) => p !== bound);
  if (!bound || !other) return null;
  const [only] = other.values();
  const inner =
    other.size === 1 && only.coef === 1 && only.factors.size === 1
      ? EXTREMA.get([...only.factors.keys()][0])
      : undefined;
  if (!inner || inner.name === name || inner.args.length !== 2) return null;
  const innerBound = inner.args.find((p) => amountOf(p) !== null);
  const x = inner.args.find((p) => p !== innerBound);
  if (!innerBound || !x) return null;
  const [lo, hi] = name === 'max' ? [bound, innerBound] : [innerBound, bound];
  const [a, c] = [amountOf(lo), amountOf(hi)];
  if (!a || !c || a.unit !== c.unit || a.number > c.number) return null;
  return `clamp(${polyKey(lo)},${polyKey(x)},${polyKey(hi)})`;
}

/** `min()` or `max()` of formulas: nested ones of the same name flatten, duplicates go, and order does not count. */
function extremum(/** @type {'min' | 'max'} */ name, /** @type {Poly[]} */ args) {
  /** @type {Map<string, Poly>} */
  const flat = new Map();
  for (const arg of args) {
    const [only] = arg.values();
    const nested =
      arg.size === 1 && only.coef === 1 && only.factors.size === 1
        ? EXTREMA.get([...only.factors.keys()][0])
        : undefined;
    for (const p of nested?.name === name ? nested.args : [arg]) flat.set(polyKey(p), p);
  }
  const list = [...flat.values()];
  if (list.length === 1) return list[0];
  const amounts = list.map(amountOf);
  if (amounts.every((a) => a !== null)) {
    const result = apply(name, '', /** @type {Amount[]} */ (amounts));
    if (result) return fromAmount(result);
  }
  const ranges = list.map(range);
  const pick = name === 'min' ? Math.min : Math.max;
  const r = /** @type {Range} */ ([
    pick(...ranges.map((x) => x[0])),
    pick(...ranges.map((x) => x[1])),
  ]);
  const result = opaque(
    bounded(name, list) ?? `${name}(${[...flat.keys()].sort().join(',')})`,
    r,
    unitOf(list),
  );
  const [only] = result.values();
  if (result.size === 1 && only.factors.size === 1 && !isConstant(result)) {
    EXTREMA.set([...only.factors.keys()][0], { name, args: list });
  }
  return result;
}
/**
 * A math function (`calc()`, `clamp()`, `round()`, `pow()` and the rest) as a polynomial in the variables it reads.
 * @returns {Poly}
 */
function formula(/** @type {any} */ fn) {
  const items = kids(fn).filter((/** @type {any} */ n) => n.type !== 'WhiteSpace');
  const name = fn.type === 'Function' ? fn.name.toLowerCase() : 'calc';
  /** @type {any[][]} */
  const groups = [[]];
  for (const item of items) {
    if (item.type === 'Operator' && item.value.trim() === ',') groups.push([]);
    else groups.at(-1)?.push(item);
  }
  let strategy = 'nearest';
  if (name === 'round' && groups[0].length === 1 && groups[0][0].type === 'Identifier') {
    strategy = groups.shift()?.[0].name.toLowerCase();
  }
  const args = groups.map(expression);
  if (args.some((a) => a === null)) return opaque(generate(fn), ANY, '');
  const polys = /** @type {Poly[]} */ (args);
  if (name === 'calc') return polys[0];
  if (name === 'min' || name === 'max') return extremum(name, polys);
  if (name === 'clamp') {
    return polys.length === 3
      ? extremum('max', [polys[0], extremum('min', [polys[1], polys[2]])])
      : opaque(generate(fn), ANY, '');
  }
  const amounts = polys.map(amountOf);
  const result = amounts.every((a) => a !== null)
    ? apply(name, strategy, /** @type {Amount[]} */ (amounts))
    : null;
  // The other math functions are not allowed outside the tokens (see `checkGrammar`); only their constants count.
  return result ? fromAmount(result) : opaque(generate(fn), ANY, '');
}

/** `+ - * /` over the operands of one argument, with the usual precedence; `null` when it does not parse. */
function expression(/** @type {any[]} */ items) {
  let i = 0;
  /** @returns {Poly | null} */
  const operand = () => {
    const node = items[i++];
    if (!node) return null;
    switch (node.type) {
      case 'Dimension': {
        const m = measure(Number(node.value), node.unit);
        return m
          ? fromAmount(m)
          : poly(Number(node.value), new Map([[node.unit.toLowerCase(), 1]]));
      }
      case 'Percentage':
        return poly(Number(node.value), new Map([['%', 1]]));
      case 'Number':
        return poly(Number(node.value));
      case 'Identifier': {
        /** @type {Record<string, number>} */
        const constants = { pi: Math.PI, e: Math.E, infinity: Infinity, '-infinity': -Infinity };
        const value = constants[node.name.toLowerCase()];
        return value === undefined ? opaque(node.name, ANY, '') : poly(value);
      }
      case 'Parentheses':
        return formula(node);
      case 'Function': {
        const name = node.name.toLowerCase();
        if (name === 'var') return factor(`var(${kids(node)[0]?.name})`);
        if (MATH_FUNCTIONS.has(name)) return formula(node);
        return opaque(generate(node), ANY, '');
      }
    }
    return opaque(generate(node), ANY, '');
  };
  const term = () => {
    let left = operand();
    while (left && items[i]?.type === 'Operator' && '*/'.includes(items[i].value.trim())) {
      const op = items[i++].value.trim();
      const right = operand();
      if (!right) return null;
      // A sum as divisor is no polynomial: its reciprocal becomes a factor of its own.
      left =
        op === '*'
          ? multiply(left, right)
          : (divide(left, right) ??
            multiply(left, opaque(`1/(${polyKey(right)})`, power(range(right), -1), '')));
    }
    return left;
  };
  let total = term();
  while (total && items[i]?.type === 'Operator' && '+-'.includes(items[i].value.trim())) {
    const op = items[i++].value.trim();
    const right = term();
    if (!right) return null;
    total = add(total, right, op === '+' ? 1 : -1);
  }
  return i === items.length ? total : null;
}

/** One key per formula, whatever its spelling: `clamp(a, b, c)` and `max(a, min(c, b))` share it. */
const mathKey = (/** @type {any} */ fn) => polyKey(formula(fn));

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
  // The first `:root` rule of the token file holds the tokens, wherever it is nested.
  /** @type {any} */
  let block = null;
  walk(parse(css, { positions: true }), {
    visit: 'Rule',
    enter(/** @type {any} */ node) {
      if (!block && generate(node.prelude) === ':root') {
        block = node.block;
      }
    },
  });
  if (!block) {
    throw new Error(`No :root rule in ${TOKEN_FILE}`);
  }
  const root = css.slice(block.loc.start.offset, block.loc.end.offset);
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
      grammar:
        'Write formulas with `calc()`, `min()`, `max()` and `clamp()`, adding terms and scaling them by plain numbers, so the design-token checks can read them: `{{ value }}`.',
      inline:
        'Reference a file instead of a `data:` URL or an imported URL, so the design-token lint reads every style.',
      literal:
        'Write `{{ value }}` in the property that uses it, or add a design token to `:root` of `src/styles.css`.',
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
    /** The names of the enclosing at-rules, outermost first. */
    /** @type {string[]} */
    const atrules = [];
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
          : // A plain ratio (`x * 16 / 9`) hides no length; two literals with a unit between them do.
            kinds.length > 1 && kinds.some((k) => k !== '');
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

    /** Formulas inside one already checked by `checkGrammar`. */
    const nested = new WeakSet();

    /**
     * Reports what a formula may not use outside the tokens: math functions other than `calc()`, `min()`, `max()` and
     * `clamp()`; `min()`, `max()` and `clamp()` as operands of arithmetic; a divisor other than a plain number; a
     * product of two values that are not plain numbers; a `var()` fallback. What remains is a sum of terms, each a
     * value scaled by plain numbers, and bounds around such sums, whose value the token checks evaluate exactly.
     */
    function checkGrammar(/** @type {any} */ fn, /** @type {any} */ at) {
      if (nested.has(fn)) return;
      walk(fn, (/** @type {any} */ n) => {
        if (n !== fn) nested.add(n);
      });
      const seen = new WeakSet();
      const report = (/** @type {any} */ x) => {
        // An operation tree is reported at its first operand.
        let n = x;
        while (n?.op) n = n.left;
        if (!n || seen.has(n)) return;
        seen.add(n);
        context.report({ loc: n.loc ?? at, messageId: 'grammar', data: { value: textOf(n) } });
      };
      const isNumber = (/** @type {any} */ n) => n?.type === 'Number';
      const isBound = (/** @type {any} */ n) =>
        n?.type === 'Function' && ['min', 'max', 'clamp'].includes(n.name.toLowerCase());

      /** A css-tree node in a formula: a math function, a `var()`, or a literal. */
      function leaf(/** @type {any} */ n) {
        if (n?.type !== 'Function') return;
        const name = n.name.toLowerCase();
        if (name === 'var') {
          if (kids(n).some((/** @type {any} */ k) => k.type === 'Raw' || k.type === 'Operator')) {
            report(n);
          }
          return;
        }
        if (!['calc', 'min', 'max', 'clamp'].includes(name)) {
          if (MATH_FUNCTIONS.has(name)) report(n);
          return;
        }
        const items = kids(n).filter((/** @type {any} */ k) => k.type !== 'WhiteSpace');
        /** @type {any[][]} */
        const args = [[]];
        for (const item of items) {
          if (item.type === 'Operator' && item.value.trim() === ',') args.push([]);
          else args.at(-1)?.push(item);
        }
        for (const arg of args) tree(operations(arg));
      }

      /** An operation tree from `operations()`, or a leaf of it. */
      function tree(/** @type {any} */ n) {
        if (!n?.op) return leaf(n);
        /** @type {{ op: string, node: any }[]} */
        const operands = [];
        const product = '*/'.includes(n.op);
        (function flatten(/** @type {any} */ x, /** @type {string} */ op) {
          if (x?.op && '*/'.includes(x.op) === product) {
            flatten(x.left, op);
            flatten(x.right, x.op);
          } else {
            operands.push({ op, node: x });
          }
        })(n, product ? '*' : '+');
        for (const o of operands) {
          if (isBound(o.node) || (o.op === '/' && !isNumber(o.node))) report(o.node);
        }
        if (product && operands.filter((o) => !isNumber(o.node)).length > 1) {
          report(operands.find((o) => !isNumber(o.node))?.node);
        }
        for (const o of operands) tree(o.node);
      }

      if (fn.type === 'Function') leaf(fn);
      else tree(operations(kids(fn).filter((/** @type {any} */ k) => k.type !== 'WhiteSpace')));
    }

    /**
     * Reports a formula whose value reads no variable (`calc(48px / 3px * 1px)`, `clamp(6px, 1vw, 6px)`), then one
     * whose fixed part equals a token (`100% + 10px + 6px`). Returns `walk.skip` for a constant formula.
     */
    function checkFormula(
      /** @type {any} */ node,
      /** @type {typeof GROUPS} */ groups,
      /** @type {any} */ at,
    ) {
      /** @type {any[]} */
      const leaves = [];
      walk(node, (/** @type {any} */ n) => {
        if (n.type === 'Dimension' || n.type === 'Number') leaves.push(n);
      });
      // A group inside a formula already reported is part of that report.
      if (leaves.length > 0 && leaves.every((n) => reported.has(n))) return walk.skip;
      const value = formula(node);
      if (isConstant(value)) {
        walk(node, (/** @type {any} */ n) => {
          nested.add(n);
        });
        for (const n of leaves) reported.add(n);
        context.report({ loc: at, messageId: 'fold', data: { value: textOf(node) } });
        return walk.skip;
      }
      checkGrammar(node, at);
      reportFoldable(node, at);
      if (leaves.some((n) => reported.has(n))) return undefined;
      const literals = new Set(
        leaves.map((n) =>
          quantity(n.type === 'Dimension' ? `${n.value}${n.unit}` : String(n.value)),
        ),
      );
      for (const amount of constantTerms(value)) {
        const spelled = spell(amount);
        const matches = literals.has(spelled) ? [] : sameQuantity(spelled, groups);
        if (matches.length > 0) {
          context.report({
            loc: at,
            messageId: 'token',
            data: { tokens: tokenList(matches), value: textOf(node) },
          });
        }
      }
      return undefined;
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
          case 'String':
            if (DATA_URL.test(node.value)) context.report({ loc: at, messageId: 'inline' });
            return;
          case 'Url':
            // An inline image or stylesheet carries colours the lint cannot read.
            if (DATA_URL.test(node.value)) context.report({ loc: at, messageId: 'inline' });
            return;
          case 'Hash':
            context.report({ loc: at, messageId: 'colour', data: { value: `#${node.value}` } });
            return;
          case 'Parentheses':
            return checkFormula(node, groups, at);
          case 'Function': {
            const name = node.name.toLowerCase();
            if (MATH_FUNCTIONS.has(name) && checkFormula(node, groups, at)) return walk.skip;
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
        atrules.push(node.name.toLowerCase());
        const head = node.prelude ? `${node.name} ${sourceCode.getText(node.prelude)}` : node.name;
        if (outsideStrings(head).includes('\\')) {
          context.report({ loc: node.loc, messageId: 'escape' });
        }
        const name =
          node.name.toLowerCase() === 'property' && node.prelude
            ? sourceCode.getText(node.prelude).trim()
            : null;
        registered.push(name);
        // A stylesheet is imported from a package by name only (`'@fontsource/inter/700.css'`), into a named cascade
        // layer or none; a URL or a file path could bring in one the lint never reads.
        if (
          node.name.toLowerCase() === 'import' &&
          !/^(['"])(@[\w-]+\/)?[\w-]+(\/[\w-]+(\.[\w-]+)*)*\.css\1(\s+layer\([\w-]+\))?$/.test(
            sourceCode.getText(node.prelude ?? node).trim(),
          )
        ) {
          context.report({ loc: node.loc, messageId: 'inline' });
        }
        if (name !== null && tokenNames.has(name)) {
          context.report({ loc: node.loc, messageId: 'redefine', data: { name } });
        }
      },
      'Atrule:exit'() {
        atrules.pop();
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
          // The token definitions: custom properties of the first `:root` rule in the token file, at the top level or
          // in a cascade layer.
          if (
            isTokenFile &&
            atrules.every((name) => name === 'layer') &&
            rules.length === 1 &&
            rules[0].loc.start.offset === tokenOffset
          ) {
            return;
          }
          if (tokenNames.has(node.property)) {
            context.report({ loc: node.loc, messageId: 'redefine', data: { name: node.property } });
            return;
          }
          // A literal length or time held apart from where it is used could add up to a token there.
          const local = node.value.type === 'Raw' ? parseRaw(node.value.value) : node.value;
          /** @type {any} */
          let literal = null;
          if (local) {
            walk(local, (/** @type {any} */ n) => {
              if (n.type === 'Dimension' && Number(n.value) !== 0 && measure(1, n.unit)?.unit) {
                literal ??= n;
              }
            });
          }
          if (literal) {
            context.report({
              loc: node.loc,
              messageId: 'literal',
              data: { value: generate(literal) },
            });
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
