// @ts-check
// Extracts the inline `<script>` elements of an HTML page as virtual `.js` files, so the script lint reaches them.
// Angular's template parser drops `<script>` from the template tree, and the page itself stays linted as HTML.

/** @type {Map<string, { line: number, column: number }[]>} Where each page's scripts start, by page path. */
const offsets = new Map();

/** @type {import('eslint').Linter.Processor} */
module.exports = {
  meta: { name: 'inline-scripts' },
  supportsAutofix: false,
  preprocess(text, filename) {
    const lines = [];
    const blocks = [];
    for (const match of text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
      const start = match.index + match[0].indexOf('>') + 1;
      const before = text.slice(0, start).split('\n');
      lines.push({ line: before.length - 1, column: before[before.length - 1].length });
      blocks.push({ text: match[1], filename: `${blocks.length}.js` });
    }
    offsets.set(filename, lines);
    return [text, ...blocks];
  },
  postprocess(messages, filename) {
    const lines = offsets.get(filename) ?? [];
    return messages.flatMap((list, index) =>
      index === 0
        ? list
        : list.map((message) => {
            const start = lines[index - 1];
            const shift = (line, column) => (line === 1 ? column + start.column : column);
            return {
              ...message,
              line: message.line + start.line,
              column: shift(message.line, message.column),
              endLine: message.endLine === undefined ? undefined : message.endLine + start.line,
              endColumn:
                message.endLine === undefined || message.endColumn === undefined
                  ? undefined
                  : shift(message.endLine, message.endColumn),
            };
          }),
    );
  },
};
