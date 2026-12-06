import { TestBed } from '@angular/core/testing';
import { SiteFooter } from './site-footer';

describe('SiteFooter', () => {
  it('is one footer landmark with the author link, the feed link and the copyright', async () => {
    const fixture = TestBed.createComponent(SiteFooter);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelectorAll('footer')).toHaveLength(1);
    const links = [...root.querySelectorAll('footer a')];
    expect(links.map((a) => [a.textContent.trim(), a.getAttribute('href')])).toEqual([
      ['lacolaco', 'https://lacolaco.net'],
      ['Feed', '/feed.xml'],
    ]);
    expect(links.every((a) => !a.hasAttribute('target'))).toBe(true);
    expect(root.querySelector('footer small')?.textContent.trim()).toBe('© lacolaco');
  });
});
