// @ts-check
// Flags `<style>` elements in HTML files and inline templates. Angular's template parser drops them from the template
// tree, so a selector cannot see them; their CSS would escape the design-token lint of the CSS files. The parser drops
// `<link rel="stylesheet">` and `<script>` too: a link may only name the page's feed, icons and manifest, and a script
// is written inline, where the script lint reads it.

/** `rel` values a link may carry: none of them loads styles or scripts. */
const LINK_RELS = new Set(['alternate', 'icon', 'apple-touch-icon', 'manifest', 'canonical']);

/** @type {import('eslint').Rule.RuleModule} */
module.exports = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow `<style>` elements, stylesheet links and external scripts in HTML',
    },
    messages: {
      style: "Write styles in the component's CSS file, where design tokens are enforced.",
      link: 'A link may only carry `rel` values that load no styles or scripts: {{rels}}.',
      script: 'Write scripts inline in the page, where the script lint reads them.',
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
        for (const match of sourceCode.text.matchAll(/<link\b([^>]*)>/gi)) {
          const rel = /\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(match[1]);
          const tokens = (rel?.[1] ?? rel?.[2] ?? rel?.[3] ?? '')
            .toLowerCase()
            .split(/\s+/)
            .filter(Boolean);
          if (tokens.every((token) => LINK_RELS.has(token))) continue;
          context.report({
            loc: sourceCode.getLocFromIndex(match.index),
            messageId: 'link',
            data: { rels: [...LINK_RELS].join(', ') },
          });
        }
        for (const match of sourceCode.text.matchAll(/<script\b[^>]*\bsrc\b/gi)) {
          context.report({ loc: sourceCode.getLocFromIndex(match.index), messageId: 'script' });
        }
      },
    };
  },
};
