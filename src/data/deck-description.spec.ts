import { describe, expect, it } from 'vitest';
import { descriptionText, renderDescription } from './deck-description';

describe('renderDescription', () => {
  it('renders emphasis, links, lists, inline code and line breaks', () => {
    const html = renderDescription(
      'Talk about **signals** and `computed`.\nSee [the docs](https://angular.dev).\n\n- one\n- two',
    );
    expect(html).toContain('<strong>signals</strong>');
    expect(html).toContain('<code>computed</code>');
    expect(html).toContain('<br>');
    expect(html).toContain('<a href="https://angular.dev">the docs</a>');
    expect(html).toContain('<li>one</li>');
  });

  it('drops raw HTML and images', () => {
    const html = renderDescription(
      '<script>alert(1)</script>\n\nText ![alt](https://x.test/a.png) <b>bold</b>',
    );
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<b>');
  });
});

describe('renderDescription links', () => {
  it.each(['javascript:alert(1)', 'data:text/html,x', 'vbscript:alert(1)', 'JaVaScRiPt:alert(1)'])(
    'keeps only the text of a %s link',
    (href) => {
      const html = renderDescription(`[x](${href})`);
      expect(html).not.toContain('<a');
      expect(html).toContain('x');
    },
  );

  it('keeps https, mailto and site-relative links', () => {
    const html = renderDescription('[a](https://a.test) [b](mailto:b@a.test) [c](/c)');
    expect(html).toContain('href="https://a.test"');
    expect(html).toContain('href="mailto:b@a.test"');
    expect(html).toContain('href="/c"');
  });
});

describe('descriptionText', () => {
  it('separates nested list items', () => {
    expect(descriptionText('- item 1\n  - nested 1\n- item 2')).toBe('item 1 nested 1 item 2');
  });

  it('is empty for a description of only an image', () => {
    expect(descriptionText('![alt](https://x.test/a.png)')).toBe('');
  });

  it('flattens Markdown to one line of text', () => {
    expect(
      descriptionText(
        'Talk about **signals**.\nSee [the docs](https://angular.dev).\n\n- one\n- two <b>x</b>',
      ),
    ).toBe('Talk about signals. See the docs. one two x');
  });
});
