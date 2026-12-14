import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ShareButton } from './share-button';

@Component({
  imports: [ShareButton],
  template: `<decks-share-button title="Deck & title" /><a class="outside" href="#">Outside</a>`,
})
class Host {}

async function render(): Promise<{ fixture: ComponentFixture<Host>; element: HTMLElement }> {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  return { fixture, element: fixture.nativeElement as HTMLElement };
}

function find(element: HTMLElement, selector: string): HTMLElement {
  const found = element.querySelector<HTMLElement>(selector);
  if (!found) {
    throw new Error(`No element matches ${selector}`);
  }
  return found;
}

async function openMenu(): Promise<{
  fixture: ComponentFixture<Host>;
  element: HTMLElement;
  button: HTMLElement;
}> {
  history.pushState({}, '', '/deck-slug?utm=1#top');
  const { fixture, element } = await render();
  const button = find(element, 'button[aria-label="Share"]');
  button.click();
  await fixture.whenStable();
  return { fixture, element, button };
}

const items = (element: HTMLElement) => [
  ...element.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]'),
];

function press(key: string): void {
  document.activeElement?.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
  );
}

describe('ShareButton', () => {
  afterEach(() => {
    delete (navigator as { share?: unknown }).share;
  });

  describe('with the Web Share API', () => {
    function stubShare() {
      const share = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, { share });
      return share;
    }

    it('is a menu button, and pressing it alone does not share', async () => {
      const share = stubShare();

      const { button } = await openMenu();

      expect(button.getAttribute('aria-label')).toBe('Share');
      expect(button.getAttribute('aria-haspopup')).toBe('menu');
      expect(button.getAttribute('aria-expanded')).toBe('true');
      expect(share).not.toHaveBeenCalled();
    });

    it('starts the menu with a Web Share item, then the four services', async () => {
      stubShare();

      const { element } = await openMenu();

      expect(items(element).map((item) => [item.tagName, item.textContent.trim()])).toEqual([
        ['BUTTON', 'Share via…'],
        ['A', 'X'],
        ['A', 'Bluesky'],
        ['A', 'Misskey'],
        ['A', 'Mastodon'],
      ]);
      expect(document.activeElement).toBe(items(element)[0]);
    });

    it('shares the deck title as title and text with the canonical URL, and closes the menu', async () => {
      const share = stubShare();

      const { fixture, element, button } = await openMenu();
      items(element)[0].click();
      await fixture.whenStable();

      expect(share).toHaveBeenCalledExactlyOnceWith({
        title: 'Deck & title',
        text: 'Deck & title',
        url: `${location.origin}/deck-slug`,
      });
      expect(element.querySelector('[role="menu"]')).toBeNull();
      expect(document.activeElement).toBe(button);
    });

    // Vitest fails the run on an unhandled rejection, so reaching the end proves none escaped.
    it('ignores the rejection when the visitor closes the share sheet', async () => {
      const share = vi.fn().mockRejectedValue(new DOMException('closed', 'AbortError'));
      Object.assign(navigator, { share });

      const { element } = await openMenu();
      items(element)[0].click();
      await new Promise((resolve) => setTimeout(resolve));

      expect(share).toHaveBeenCalledOnce();
    });

    it('moves between all five items with the arrow keys', async () => {
      stubShare();
      const { element } = await openMenu();

      press('ArrowUp');
      expect(document.activeElement).toBe(items(element)[4]);
      press('ArrowDown');
      expect(document.activeElement).toBe(items(element)[0]);
      press('End');
      expect(document.activeElement).toBe(items(element)[4]);
    });
  });

  describe('without the Web Share API', () => {
    it('shows a menu button', async () => {
      const { element } = await render();
      const button = element.querySelector('button');

      expect(button?.getAttribute('aria-label')).toBe('Share');
      expect(button?.getAttribute('aria-haspopup')).toBe('menu');
      expect(button?.getAttribute('aria-expanded')).toBe('false');
      expect(element.querySelector('[role="menu"]')).toBeNull();
    });

    it('opens a menu of only the four services with the deck title and canonical URL encoded', async () => {
      const { element, button } = await openMenu();
      const url = encodeURIComponent(`${location.origin}/deck-slug`);

      expect(button.getAttribute('aria-expanded')).toBe('true');
      expect(
        items(element).map((item) => ({
          name: item.textContent.trim(),
          href: item.getAttribute('href'),
          target: item.getAttribute('target'),
          rel: item.getAttribute('rel'),
        })),
      ).toEqual([
        {
          name: 'X',
          href: `https://twitter.com/intent/tweet?text=Deck%20%26%20title&url=${url}`,
          target: '_blank',
          rel: 'noopener',
        },
        {
          name: 'Bluesky',
          href: `https://bsky.app/intent/compose?text=Deck%20%26%20title%20${url}`,
          target: '_blank',
          rel: 'noopener',
        },
        {
          name: 'Misskey',
          href: `https://misskey-hub.net/share/?text=Deck%20%26%20title&url=${url}&visibility=public&localOnly=0`,
          target: '_blank',
          rel: 'noopener',
        },
        {
          name: 'Mastodon',
          href: `https://donshare.net/share.html?text=Deck%20%26%20title&url=${url}`,
          target: '_blank',
          rel: 'noopener',
        },
      ]);
      expect(document.activeElement).toBe(items(element)[0]);
    });

    it('moves between items with the arrow keys and keeps the keys from the page', async () => {
      const { element } = await openMenu();
      const atWindow = vi.fn();
      window.addEventListener('keydown', atWindow);

      press('ArrowUp');
      expect(document.activeElement).toBe(items(element)[3]);
      press('ArrowDown');
      expect(document.activeElement).toBe(items(element)[0]);
      press('ArrowDown');
      expect(document.activeElement).toBe(items(element)[1]);
      press('ArrowRight');
      window.removeEventListener('keydown', atWindow);

      expect(atWindow).not.toHaveBeenCalled();
    });

    it('closes on Escape and returns the focus to the button', async () => {
      const { fixture, element, button } = await openMenu();

      items(element)[0].dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
      await fixture.whenStable();

      expect(element.querySelector('[role="menu"]')).toBeNull();
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(document.activeElement).toBe(button);
    });

    it('closes when an item is chosen', async () => {
      const { fixture, element } = await openMenu();

      // The test page must not navigate; the item's own click handler still runs.
      items(element)[1].addEventListener('click', (event) => {
        event.preventDefault();
      });
      items(element)[1].click();
      await fixture.whenStable();

      expect(element.querySelector('[role="menu"]')).toBeNull();
    });

    it.each([
      [
        'a click outside',
        (outside: HTMLElement) => {
          outside.click();
        },
      ],
      [
        'the focus moving outside',
        (outside: HTMLElement) => {
          outside.focus();
        },
      ],
      [
        'the window losing focus',
        () => {
          window.dispatchEvent(new Event('blur'));
        },
      ],
    ])('closes on %s', async (_, act) => {
      const { fixture, element } = await openMenu();
      const outside = find(element, '.outside');
      outside.addEventListener('click', (event) => {
        event.preventDefault();
      });

      act(outside);
      await fixture.whenStable();

      expect(element.querySelector('[role="menu"]')).toBeNull();
    });

    it('closes when the button is pressed again', async () => {
      const { fixture, element, button } = await openMenu();

      button.click();
      await fixture.whenStable();

      expect(element.querySelector('[role="menu"]')).toBeNull();
    });
  });
});
