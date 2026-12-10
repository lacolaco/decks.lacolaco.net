import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  signal,
} from '@angular/core';

interface ShareLink {
  readonly name: string;
  readonly href: string;
  readonly icon: string;
}

// Icons: Simple Icons 15.22.0 (CC0), https://simpleicons.org
const SHARE_TARGETS: readonly {
  name: string;
  icon: string;
  href: (title: string, url: string) => string;
}[] = [
  {
    name: 'X',
    icon: 'M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z',
    href: (title, url) =>
      `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`,
  },
  {
    name: 'Bluesky',
    icon: 'M5.202 2.857C7.954 4.922 10.913 9.11 12 11.358c1.087-2.247 4.046-6.436 6.798-8.501C20.783 1.366 24 .213 24 3.883c0 .732-.42 6.156-.667 7.037-.856 3.061-3.978 3.842-6.755 3.37 4.854.826 6.089 3.562 3.422 6.299-5.065 5.196-7.28-1.304-7.847-2.97-.104-.305-.152-.448-.153-.327 0-.121-.05.022-.153.327-.568 1.666-2.782 8.166-7.847 2.97-2.667-2.737-1.432-5.473 3.422-6.3-2.777.473-5.899-.308-6.755-3.369C.42 10.04 0 4.615 0 3.883c0-3.67 3.217-2.517 5.202-1.026',
    href: (title, url) =>
      `https://bsky.app/intent/compose?text=${encodeURIComponent(`${title} ${url}`)}`,
  },
  {
    name: 'Misskey',
    icon: 'M8.91076 16.8915c-1.03957.0038-1.93213-.6294-2.35267-1.366-.22516-.3217-.66989-.4364-.6761 0v2.0148c0 .8094-.29152 1.5097-.87581 2.1002-.56755.573-1.25977.8595-2.0779.8595-.80014 0-1.49298-.2865-2.07727-.8601C.28408 19.05 0 18.3497 0 17.5403V6.45968c0-.62378.17553-1.18863.52599-1.69455.36657-.52284.83426-.88582 1.4018-1.08769a2.84574 2.84574 0 0 1 1.00049-.17742c.90125 0 1.65239.35421 2.25281 1.06262l2.99713 3.51572c.06699.05016.263.43696.73192.43696.47016 0 .6916-.3868.75796-.43758l2.9717-3.5151c.6178-.70841 1.377-1.06262 2.2782-1.06262.3337 0 .6675.05893 1.0012.17742.5669.20187 1.0259.56422 1.377 1.08769.3665.50592.5501 1.07077.5501 1.69455V17.5403c0 .8094-.2915 1.5097-.8758 2.1002-.5675.573-1.2604.8595-2.0779.8595-.8008 0-1.493-.2865-2.0779-.8601-.5669-.5899-.8504-1.2902-.8504-2.0996v-2.0148c-.0496-.5499-.5303-.2032-.7009 0-.4503.8431-1.31369 1.3616-2.35264 1.366ZM21.447 8.60998c-.7009 0-1.3015-.24449-1.8019-.73348-.4838-.50571-.7257-1.11277-.7257-1.82118s.2419-1.30711.7257-1.79611c.5004-.50571 1.101-.75856 1.8019-.75856.7009 0 1.3017.25285 1.8025.75856.5003.489.7505 1.0877.7505 1.79611 0 .70841-.2502 1.31547-.7505 1.82118-.5008.48899-1.1016.73348-1.8025.73348Zm.0248.50655c.7009 0 1.2935.25285 1.7777.75856.5003.50571.7505 1.11301.7505 1.82181v6.2484c0 .7084-.2502 1.3155-.7505 1.8212-.4838.489-1.0764.7335-1.7777.7335-.7005 0-1.3011-.2445-1.8019-.7335-.5003-.5057-.7505-1.1128-.7505-1.8212v-6.2484c0-.7084.2502-1.3157.7505-1.82181.5004-.50571 1.101-.75856 1.8019-.75856Z',
    href: (title, url) =>
      `https://misskey-hub.net/share/?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}&visibility=public&localOnly=0`,
  },
  {
    name: 'Mastodon',
    icon: 'M23.268 5.313c-.35-2.578-2.617-4.61-5.304-5.004C17.51.242 15.792 0 11.813 0h-.03c-3.98 0-4.835.242-5.288.309C3.882.692 1.496 2.518.917 5.127.64 6.412.61 7.837.661 9.143c.074 1.874.088 3.745.26 5.611.118 1.24.325 2.47.62 3.68.55 2.237 2.777 4.098 4.96 4.857 2.336.792 4.849.923 7.256.38.265-.061.527-.132.786-.213.585-.184 1.27-.39 1.774-.753a.057.057 0 0 0 .023-.043v-1.809a.052.052 0 0 0-.02-.041.053.053 0 0 0-.046-.01 20.282 20.282 0 0 1-4.709.545c-2.73 0-3.463-1.284-3.674-1.818a5.593 5.593 0 0 1-.319-1.433.053.053 0 0 1 .066-.054c1.517.363 3.072.546 4.632.546.376 0 .75 0 1.125-.01 1.57-.044 3.224-.124 4.768-.422.038-.008.077-.015.11-.024 2.435-.464 4.753-1.92 4.989-5.604.008-.145.03-1.52.03-1.67.002-.512.167-3.63-.024-5.545zm-3.748 9.195h-2.561V8.29c0-1.309-.55-1.976-1.67-1.976-1.23 0-1.846.79-1.846 2.35v3.403h-2.546V8.663c0-1.56-.617-2.35-1.848-2.35-1.112 0-1.668.668-1.67 1.977v6.218H4.822V8.102c0-1.31.337-2.35 1.011-3.12.696-.77 1.608-1.164 2.74-1.164 1.311 0 2.302.5 2.962 1.498l.638 1.06.638-1.06c.66-.999 1.65-1.498 2.96-1.498 1.13 0 2.043.395 2.74 1.164.675.77 1.012 1.81 1.012 3.12z',
    href: (title, url) =>
      `https://donshare.net/share.html?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`,
  },
];

@Component({
  selector: 'deck-share-button',
  host: {
    '(document:click)': 'closeIfOutside($event)',
    '(document:focusin)': 'closeIfOutside($event)',
    // A click or focus inside the cross-origin slide iframe reaches the document as neither.
    '(window:blur)': 'menu.set(null)',
  },
  template: `
    @if (canShare() !== null) {
      <!-- Keys pressed on the button belong to it; the PDF viewer turns pages on arrow keys at the window. -->
      <button
        type="button"
        class="control icon-button share-button"
        aria-label="Share"
        aria-haspopup="menu"
        [attr.aria-expanded]="menu() !== null"
        (click)="toggle()"
        (keydown)="$event.stopPropagation()"
      >
        <!-- Icon: Lucide (ISC), https://lucide.dev -->
        <svg
          aria-hidden="true"
          class="share-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M12 2v13" />
          <path d="m16 6-4-4-4 4" />
          <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
        </svg>
      </button>
      @if (menu(); as links) {
        <ul
          class="share-menu"
          role="menu"
          tabindex="-1"
          aria-label="Share"
          (keydown)="onMenuKeydown($event)"
        >
          @if (canShare()) {
            <li role="none">
              <button type="button" class="share-target" role="menuitem" (click)="shareNative()">
                <svg
                  aria-hidden="true"
                  class="target-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <path d="M12 2v13" />
                  <path d="m16 6-4-4-4 4" />
                  <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                </svg>
                Share via…
              </button>
            </li>
          }
          @for (link of links; track link.name) {
            <li role="none">
              <a
                class="share-target"
                role="menuitem"
                target="_blank"
                rel="noopener"
                [href]="link.href"
                (click)="close()"
              >
                <svg aria-hidden="true" class="target-icon" viewBox="0 0 24 24" fill="currentColor">
                  <path [attr.d]="link.icon" />
                </svg>
                {{ link.name }}
              </a>
            </li>
          }
        </ul>
      }
    }
  `,
  styles: `
    .share-button {
      width: var(--control-size);
      height: var(--control-size);
      padding: 0;
    }

    .share-icon {
      width: var(--icon-size);
      height: var(--icon-size);
    }

    /* The host's box reaches past the viewer's edge by --share-overhang; the menu's right edge stays on the viewer's. */
    .share-menu {
      position: absolute;
      top: calc(100% + 6px);
      right: var(--share-overhang, 0px);
      z-index: 1;
      min-width: 10rem;
      margin: 0;
      padding: 4px;
      list-style: none;
      border: 1px solid var(--border-control);
      border-radius: var(--radius-md);
      background-color: var(--surface);
      box-shadow: 0 6px 20px -8px rgb(0 0 0 / 0.25);
      transform-origin: top right;
      animation: share-menu-in 120ms ease-out;
    }

    @keyframes share-menu-in {
      from {
        opacity: 0;
        transform: scale(0.96) translateY(-4px);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .share-menu {
        animation: none;
      }
    }

    .share-target {
      display: flex;
      align-items: center;
      gap: var(--space-sm);
      width: 100%;
      min-height: var(--control-size);
      padding: 0 10px;
      border: 0;
      border-radius: var(--radius-sm);
      background: none;
      color: var(--text);
      font: inherit;
      font-size: var(--font-size-sm);
      text-align: left;
      text-decoration: none;
      cursor: pointer;
    }

    .share-target:hover {
      background-color: var(--surface-subtle);
    }

    /* Simple Icons fill their whole box; at 1rem they weigh about as much as a 20px Lucide icon. The Web Share item's
       Lucide icon takes the same size so the labels line up. */
    .target-icon {
      flex-shrink: 0;
      width: 1rem;
      height: 1rem;
    }
  `,
})
export class ShareButton {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  readonly title = input.required<string>();

  // Null on the server and until the first browser render, so both render the same markup (no button).
  // True where the Web Share API exists: the menu then starts with an item that opens the OS share sheet.
  protected readonly canShare = signal<boolean | null>(null);
  /** The open menu's links, or null while it is closed. */
  protected readonly menu = signal<readonly ShareLink[] | null>(null);

  constructor() {
    afterNextRender(() => {
      this.canShare.set(typeof navigator.share === 'function');
    });
  }

  protected toggle(): void {
    if (this.menu()) {
      this.menu.set(null);
      return;
    }
    const url = location.origin + location.pathname;
    this.menu.set(
      SHARE_TARGETS.map((target) => ({
        name: target.name,
        icon: target.icon,
        href: target.href(this.title(), url),
      })),
    );
    afterNextRender(() => this.host.querySelector<HTMLElement>('.share-target')?.focus(), {
      injector: this.injector,
    });
  }

  protected onMenuKeydown(event: KeyboardEvent): void {
    // Keys pressed in the menu belong to it; the PDF viewer turns pages on arrow keys at the window.
    event.stopPropagation();
    if (event.key === 'Escape' || event.key === 'Tab') {
      // The menu stays in the DOM until the next render; inert takes it out of the tab order,
      // so Tab moves on from the button to what follows the menu.
      (event.currentTarget as HTMLElement).inert = true;
      this.close();
      return;
    }
    const items = [...this.host.querySelectorAll<HTMLElement>('.share-target')];
    const current = items.indexOf(event.target as HTMLElement);
    const next = {
      ArrowDown: (current + 1) % items.length,
      ArrowUp: (current - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      items[next].focus();
    }
  }

  protected close(): void {
    this.menu.set(null);
    this.host.querySelector<HTMLElement>('.share-button')?.focus();
  }

  protected closeIfOutside(event: Event): void {
    if (this.menu() && !this.host.contains(event.target as Node)) {
      this.menu.set(null);
    }
  }

  // Called straight from the click, so the browser still counts the share as the visitor's action.
  protected shareNative(): void {
    this.close();
    // Many share targets ignore `title`; `text` carries the title to them as well.
    void navigator
      .share({ title: this.title(), text: this.title(), url: location.origin + location.pathname })
      .catch((error: unknown) => {
        // Closing the share sheet rejects with AbortError; it is not a failure.
        if (!(error instanceof DOMException && error.name === 'AbortError')) {
          throw error;
        }
      });
  }
}
