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

const joinTexts = (tokens: readonly Token[], separator: string): string =>
  tokens.map(tokenText).join(separator);

// Token types whose text is not the concatenation of their children.
const textOfType: Partial<Record<string, (token: Token) => string>> = {
  html: () => '',
  image: () => '',
  list: (token) => joinTexts((token as Tokens.List).items, ' '),
  list_item: (token) => joinTexts((token as Tokens.ListItem).tokens, ' '),
  space: () => ' ',
  br: () => ' ',
  hr: () => ' ',
};

const childTokens = (token: Token): readonly Token[] | undefined =>
  'tokens' in token && Array.isArray(token.tokens) ? token.tokens : undefined;

const ownText = (token: Token): string =>
  'text' in token && typeof token.text === 'string' ? token.text : '';

const structuralText = (token: Token): string =>
  childTokens(token)?.map(tokenText).join('') ?? ownText(token);

const textReader = (token: Token): ((token: Token) => string) =>
  textOfType[token.type] ?? structuralText;

function tokenText(token: Token): string {
  return textReader(token)(token);
}

/** The deck description's Markdown as one line of plain text, for meta tags and structured data. */
export function descriptionText(source: string): string {
  return markdown.lexer(source).map(tokenText).join(' ').replace(/\s+/g, ' ').trim();
}
