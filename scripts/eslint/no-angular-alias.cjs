// @ts-check

/**
 * Angular APIs under their own names only. The selectors that keep styles in CSS files find decorators, host bindings
 * and metadata by these names, so an alias (`Component as Directive`, `HostBinding as HB`), a re-export or a copy into
 * a variable would hide them.
 * @type {import('eslint').Rule.RuleModule}
 */
const DECORATORS = new Set(['Component', 'Directive', 'HostBinding']);

module.exports = {
  meta: {
    type: 'problem',
    docs: { description: 'Use Angular APIs under their own names.' },
    messages: {
      alias:
        'Use `{{ name }}` from `{{ source }}` under its own name, so the style checks can find it.',
    },
    schema: [],
  },
  create(context) {
    const isAngular = (/** @type {unknown} */ source) =>
      typeof source === 'string' && source.startsWith('@angular/');
    /** Local names bound to an Angular import, with the module each comes from. */
    /** @type {Map<string, string>} */
    const imported = new Map();
    const nameOf = (/** @type {any} */ node) => node.name ?? node.value;

    return {
      ImportDeclaration(node) {
        if (!isAngular(node.source.value)) return;
        const source = String(node.source.value);
        for (const specifier of node.specifiers) {
          if (specifier.type !== 'ImportSpecifier') continue;
          const name = nameOf(specifier.imported);
          imported.set(specifier.local.name, source);
          if (name !== specifier.local.name) {
            context.report({ node: specifier, messageId: 'alias', data: { name, source } });
          }
          if (!DECORATORS.has(name)) continue;
          // A decorator is used only as one: `@Component({...})`, never copied or called elsewhere.
          for (const variable of context.sourceCode.getDeclaredVariables(specifier)) {
            for (const reference of variable.references) {
              const id = /** @type {any} */ (reference.identifier);
              if (
                id.parent?.type === 'CallExpression' &&
                id.parent.callee === id &&
                id.parent.parent?.type === 'Decorator'
              ) {
                continue;
              }
              context.report({ node: id, messageId: 'alias', data: { name, source } });
            }
          }
        }
      },
      'ExportNamedDeclaration, ExportAllDeclaration'(/** @type {any} */ node) {
        if (isAngular(node.source?.value)) {
          context.report({
            node,
            messageId: 'alias',
            data: { name: '*', source: String(node.source.value) },
          });
        }
      },
      ExportSpecifier(node) {
        const name = nameOf(node.local);
        const source = imported.get(name);
        if (source) context.report({ node, messageId: 'alias', data: { name, source } });
      },
    };
  },
};
