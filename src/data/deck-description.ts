import { Marked, type Token, type Tokens } from 'marked';

const markdown = new Marked({
  gfm: true,
  breaks: true,
  async: false,
  renderer: {
    html: () => '',
    image: () => '',
    link({ href, tokens }) {
      // Only web and mail links survive; any other scheme (javascript:, data:, vbscript:) keeps its text alone.
      return /^(https?:|mailto:|\/|#)/i.test(href) ? false : this.parser.parseInline(tokens);
    },
  },
});

/** The deck description's Markdown as HTML, without raw HTML or images. */
export function renderDescription(source: string): string {
  return markdown.parse(source) as string;
}

const tokenText = (token: Token): string => {
  if (token.type === 'html' || token.type === 'image') return '';
  if (token.type === 'list') return (token as Tokens.List).items.map(tokenText).join(' ');
  if (token.type === 'list_item') return (token as Tokens.ListItem).tokens.map(tokenText).join(' ');
  if ('tokens' in token && Array.isArray(token.tokens)) {
    return token.tokens.map(tokenText).join('');
  }
  if (token.type === 'space' || token.type === 'br' || token.type === 'hr') return ' ';
  return 'text' in token && typeof token.text === 'string' ? token.text : '';
};

/** The deck description's Markdown as one line of plain text, for meta tags and structured data. */
export function descriptionText(source: string): string {
  return markdown.lexer(source).map(tokenText).join(' ').replace(/\s+/g, ' ').trim();
}
