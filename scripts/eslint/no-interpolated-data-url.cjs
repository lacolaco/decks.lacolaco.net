// @ts-check
// Flags `data:` URLs in the static text of an interpolated attribute (`href="data:text/html,{{ x }}"`). The text is an
// array on the template tree, which a `no-restricted-syntax` selector cannot match with a regular expression.

/** `data:` as a URL parser reads it, anywhere in the value: `srcset` lists several URLs. */
const DATA_URL = /(^|[^\w])[\x00-\x20]*d[\t\n\r]*a[\t\n\r]*t[\t\n\r]*a[\t\n\r]*:/i;

/** @type {import('eslint').Rule.RuleModule} */
module.exports = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow `data:` URLs in the text of interpolated attributes' },
    messages: {
      inline: "Write styles in the component's CSS file, where design tokens are enforced.",
    },
    schema: [],
  },
  create(context) {
    return {
      /** @param {any} node */
      Interpolation(node) {
        if (DATA_URL.test(node.strings.join(''))) context.report({ node, messageId: 'inline' });
      },
    };
  },
};
