import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SITE_DESCRIPTION, SITE_NAME } from '../../../data/deck/deck';
import { SiteHeader } from './site-header';

describe('SiteHeader theme menu', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset['theme'];
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  async function setup() {
    const fixture = TestBed.createComponent(SiteHeader);
    document.body.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const button = host.querySelector<HTMLButtonElement>('button.theme-button');
    if (!button) {
      throw new Error('theme button not found');
    }
    const options = () => [...host.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')];
    const checked = () =>
      options()
        .filter((option) => option.getAttribute('aria-checked') === 'true')
        .map((option) => option.textContent.trim());
    return { fixture, button, options, checked };
  }

  it('opens a menu of three settings with the current one checked and focused', async () => {
    const { fixture, button, options, checked } = await setup();
    expect(button.getAttribute('aria-label')).toBe('Theme');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(options()).toHaveLength(0);

    button.click();
    await fixture.whenStable();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(options().map((option) => option.textContent.trim())).toEqual([
      'System',
      'Light',
      'Dark',
    ]);
    expect(checked()).toEqual(['System']);
    expect(document.activeElement).toBe(options()[0]);
  });

  it('selecting a setting applies it, closes the menu and returns the focus', async () => {
    const { fixture, button, options, checked } = await setup();
    button.click();
    await fixture.whenStable();
    options()[2].click();
    await fixture.whenStable();
    expect(localStorage.getItem('theme')).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(options()).toHaveLength(0);
    expect(document.activeElement).toBe(button);

    button.click();
    await fixture.whenStable();
    expect(checked()).toEqual(['Dark']);
    options()[0].click();
    await fixture.whenStable();
    expect(localStorage.getItem('theme')).toBeNull();
    expect(document.documentElement.dataset['theme']).toBeUndefined();
  });

  it('closes on Escape and on a click outside, and moves the focus with the arrow keys', async () => {
    const { fixture, button, options } = await setup();
    button.click();
    await fixture.whenStable();
    options()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(options()[1]);
    options()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(options()).toHaveLength(0);
    expect(document.activeElement).toBe(button);

    button.click();
    await fixture.whenStable();
    document.body.click();
    await fixture.whenStable();
    expect(options()).toHaveLength(0);
  });

  it('closes when the focus or the window leaves: Tab, focus elsewhere, window blur', async () => {
    const { fixture, button, options } = await setup();
    const leave: (() => void)[] = [
      () => options()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })),
      () => document.body.dispatchEvent(new FocusEvent('focusin', { bubbles: true })),
      () => window.dispatchEvent(new Event('blur')),
    ];
    for (const action of leave) {
      button.click();
      await fixture.whenStable();
      expect(options()).toHaveLength(3);
      action();
      await fixture.whenStable();
      expect(options()).toHaveLength(0);
    }
  });
});

describe('SiteHeader profile link', () => {
  it('ends the header actions with the profile icon linking to lacolaco.net in a new tab', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(SiteHeader);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const last = host.querySelector('.header-actions')?.lastElementChild;
    expect(last?.getAttribute('href')).toBe('https://lacolaco.net');
    expect(last?.getAttribute('target')).toBe('_blank');
    expect(last?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(last?.querySelector('img')?.getAttribute('alt')).toBe('Profile');
  });
});

describe('SiteHeader admin link', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function render(answer: { ok: boolean; json?: () => Promise<unknown> }) {
    const fetchSpy = vi.fn(() => Promise.resolve(answer));
    vi.stubGlobal('fetch', fetchSpy);
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(SiteHeader);
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await fixture.whenStable();
    const link = (fixture.nativeElement as HTMLElement).querySelector('a[aria-label="Admin"]');
    return { fetchSpy, link };
  }

  it('links to the admin screen when the session check passes', async () => {
    const { fetchSpy, link } = await render({
      ok: true,
      json: () => Promise.resolve({ signedIn: true }),
    });
    expect(fetchSpy).toHaveBeenCalledWith('/admin/api/session', { redirect: 'manual' });
    expect(link?.getAttribute('href')).toBe('/admin');
  });

  it('shows no admin link when the Worker finds no valid token', async () => {
    const { link } = await render({ ok: true, json: () => Promise.resolve({ signedIn: false }) });
    expect(link).toBeNull();
  });

  it('shows no admin link when Access answers with its login redirect', async () => {
    const { link } = await render({ ok: false });
    expect(link).toBeNull();
  });
});

describe('SiteHeader brand', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  it.each([true, false])(
    'puts the site description right after the title (home: %s)',
    async (isHome) => {
      const fixture = TestBed.createComponent(SiteHeader);
      fixture.componentRef.setInput('isHome', isHome);
      await fixture.whenStable();
      const brand = (fixture.nativeElement as HTMLElement).querySelector('header .site-brand');

      expect(brand?.firstElementChild?.textContent.trim()).toBe(SITE_NAME);
      expect(brand?.lastElementChild?.textContent.trim()).toBe(SITE_DESCRIPTION);
    },
  );
});
