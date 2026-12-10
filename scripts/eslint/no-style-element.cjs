// @ts-check
// Flags `<style>` elements in HTML files and inline templates. Angular's template parser drops them from the template
// tree, so a selector cannot see them; their CSS would escape the design-token lint of the CSS files.

/** @type {import('eslint').Rule.RuleModule} */
module.exports = {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow `<style>` elements in HTML' },
    messages: {
      style: "Write styles in the component's CSS file, where design tokens are enforced.",
    },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        const { sourceCode } = context;
        // Comments count too: telling a comment from an attribute value needs a full HTML parse.
        for (const match of sourceCode.text.matchAll(/<([\w-]+:)?style[\s>/]/gi)) {
          context.report({
            loc: sourceCode.getLocFromIndex(match.index),
            messageId: 'style',
          });
        }
      },
    };
  },
};
