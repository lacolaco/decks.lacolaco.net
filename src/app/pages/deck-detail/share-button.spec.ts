import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ShareButton } from './share-button';

@Component({
  imports: [ShareButton],
  template: `<deck-share-button title="Deck title" />`,
})
class Host {}

async function render(): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('ShareButton', () => {
  afterEach(() => {
    delete (navigator as { share?: unknown }).share;
  });

  it('is hidden in a browser without the Web Share API', async () => {
    const element = await render();

    expect(element.querySelector('button')).toBeNull();
  });

  it('is shown when the browser has the Web Share API', async () => {
    Object.assign(navigator, { share: vi.fn().mockResolvedValue(undefined) });

    const element = await render();

    expect(element.querySelector('button')?.getAttribute('aria-label')).toBe('Share');
  });

  it('shares the deck title and the canonical URL on click', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { share });
    history.pushState({}, '', '/deck-slug?utm=1#top');

    const element = await render();
    element.querySelector('button')?.click();

    expect(share).toHaveBeenCalledExactlyOnceWith({
      title: 'Deck title',
      url: `${location.origin}/deck-slug`,
    });
  });

  // Vitest fails the run on an unhandled rejection, so reaching the end proves none escaped.
  it('ignores the rejection when the visitor closes the share sheet', async () => {
    const share = vi.fn().mockRejectedValue(new DOMException('closed', 'AbortError'));
    Object.assign(navigator, { share });

    const element = await render();
    element.querySelector('button')?.click();
    await new Promise((resolve) => setTimeout(resolve));

    expect(share).toHaveBeenCalledOnce();
  });
});
