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
      inline:
        'Reference a file instead of a `data:` URL: an inline image can carry colours the design tokens do not hold.',
    },
    schema: [],
  },
  create(context) {
    return {
      /** @param {any} node */
      Interpolation(node) {
        // Text content is no URL; only an attribute value is.
        const inAttribute = context.sourceCode
          .getAncestors(node)
          .some((n) => n.type === 'BoundAttribute');
        if (inAttribute && DATA_URL.test(node.strings.join('')))
          context.report({ node, messageId: 'inline' });
      },
    };
  },
};
