import { TestBed } from '@angular/core/testing';
import { SiteFooter } from './site-footer';

describe('SiteFooter', () => {
  it('is one footer landmark with the copyright and no links', async () => {
    const fixture = TestBed.createComponent(SiteFooter);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelectorAll('footer')).toHaveLength(1);
    expect(root.querySelectorAll('footer a')).toHaveLength(0);
    expect(root.querySelector('footer small')?.textContent.trim()).toBe('© lacolaco');
  });
});
