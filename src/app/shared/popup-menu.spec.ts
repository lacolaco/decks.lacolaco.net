import { Component, ElementRef, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { injectPopupMenu } from './popup-menu';

const LABELS = ['First', 'Second', 'Third'] as const;

@Component({
  host: {
    '(document:click)': 'closeIfOutside($event)',
  },
  template: `
    <div #area>
      <button
        type="button"
        class="opener"
        aria-haspopup="menu"
        [attr.aria-expanded]="menu.isOpen()"
        (click)="menu.toggle(labels)"
      >
        Open
      </button>
      @if (menu.content(); as items) {
        <ul role="menu" tabindex="-1" (keydown)="menu.onKeydown($event)">
          @for (label of items; track label) {
            <li role="none">
              <button
                type="button"
                class="item"
                role="menuitem"
                [class.initial]="label === 'Second'"
                (click)="menu.close()"
              >
                {{ label }}
              </button>
            </li>
          }
        </ul>
      }
    </div>
    <button type="button" class="outside">Outside</button>
  `,
})
class Host {
  readonly menu = injectPopupMenu<readonly string[]>({
    button: '.opener',
    items: '.item',
    initial: '.initial',
  });
  readonly area = viewChild.required<ElementRef<HTMLElement>>('area');
  readonly labels = () => LABELS;

  closeIfOutside(event: Event): void {
    this.menu.dismissIfOutside(event, this.area().nativeElement);
  }
}

interface Rendered {
  readonly fixture: ComponentFixture<Host>;
  readonly element: HTMLElement;
  readonly opener: HTMLElement;
}

function find(element: HTMLElement, selector: string): HTMLElement {
  const found = element.querySelector<HTMLElement>(selector);
  if (!found) {
    throw new Error(`No element matches ${selector}`);
  }
  return found;
}

const items = (element: HTMLElement) => [...element.querySelectorAll<HTMLElement>('.item')];

async function openMenu(): Promise<Rendered> {
  const fixture = TestBed.createComponent(Host);
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  await fixture.whenStable();
  const opener = find(element, '.opener');
  opener.click();
  await fixture.whenStable();
  return { fixture, element, opener };
}

function press(key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  document.activeElement?.dispatchEvent(event);
  return event;
}

describe('popup menu', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('opens with the content `toggle` gives and focuses the initial item', async () => {
    const { element, opener, fixture } = await openMenu();

    expect(opener.getAttribute('aria-expanded')).toBe('true');
    expect(fixture.componentInstance.menu.content()).toEqual(LABELS);
    expect(items(element).map((item) => item.textContent.trim())).toEqual([...LABELS]);
    expect(document.activeElement).toBe(items(element)[1]);
  });

  it('closes when toggled again', async () => {
    const { fixture, element, opener } = await openMenu();

    opener.click();
    await fixture.whenStable();

    expect(opener.getAttribute('aria-expanded')).toBe('false');
    expect(fixture.componentInstance.menu.content()).toBeNull();
    expect(items(element)).toHaveLength(0);
  });

  it('moves the focus with the arrow keys, wrapping at both ends, and with Home and End', async () => {
    const { element } = await openMenu();
    const all = items(element);

    const moves: [string, HTMLElement][] = [
      ['ArrowDown', all[2]],
      ['ArrowDown', all[0]],
      ['ArrowUp', all[2]],
      ['ArrowUp', all[1]],
      ['Home', all[0]],
      ['End', all[2]],
    ];
    for (const [key, expected] of moves) {
      expect(press(key).defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(expected);
    }
  });

  it('keeps every key pressed in the menu from the window', async () => {
    await openMenu();
    const atWindow = vi.fn();
    window.addEventListener('keydown', atWindow);

    for (const key of ['ArrowDown', 'ArrowRight', 'Home', 'a', 'Escape']) {
      press(key);
    }
    window.removeEventListener('keydown', atWindow);

    expect(atWindow).not.toHaveBeenCalled();
  });

  it('closes on Escape and returns the focus to its button', async () => {
    const { fixture, element, opener } = await openMenu();

    press('Escape');
    await fixture.whenStable();

    expect(items(element)).toHaveLength(0);
    expect(document.activeElement).toBe(opener);
  });

  it('on Tab, takes itself out of the tab order and closes, leaving the browser to move the focus on', async () => {
    const { fixture, element, opener } = await openMenu();
    const menu = find(element, '[role="menu"]');

    const tab = press('Tab');

    expect(tab.defaultPrevented).toBe(false);
    expect(menu.inert).toBe(true);
    expect(document.activeElement).toBe(opener);
    await fixture.whenStable();
    expect(items(element)).toHaveLength(0);
  });

  it('closes and returns the focus when an item calls close', async () => {
    const { fixture, element, opener } = await openMenu();

    items(element)[0].click();
    await fixture.whenStable();

    expect(items(element)).toHaveLength(0);
    expect(document.activeElement).toBe(opener);
  });

  it('stays open on a click inside its area and dismisses on a click outside, leaving the focus there', async () => {
    const { fixture, element } = await openMenu();
    const outside = find(element, '.outside');

    find(element, '[role="menu"]').click();
    await fixture.whenStable();
    expect(items(element)).toHaveLength(3);

    outside.focus();
    outside.click();
    await fixture.whenStable();

    expect(items(element)).toHaveLength(0);
    expect(document.activeElement).toBe(outside);
  });

  it('dismisses without moving the focus', async () => {
    const { fixture, element } = await openMenu();
    const outside = find(element, '.outside');
    outside.focus();

    fixture.componentInstance.menu.dismiss();
    await fixture.whenStable();

    expect(items(element)).toHaveLength(0);
    expect(document.activeElement).toBe(outside);
  });
});
