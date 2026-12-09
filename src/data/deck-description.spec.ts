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

describe('descriptionText', () => {
  it('flattens Markdown to one line of text', () => {
    expect(
      descriptionText(
        'Talk about **signals**.\nSee [the docs](https://angular.dev).\n\n- one\n- two <b>x</b>',
      ),
    ).toBe('Talk about signals. See the docs. one two x');
  });
});
