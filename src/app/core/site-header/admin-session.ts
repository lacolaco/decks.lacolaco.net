import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID, Service, inject, signal } from '@angular/core';
import { ADMIN_SESSION_API_PATH } from '../../../data/deck-entry/deck-entry';

async function signedInOf(response: Response): Promise<boolean> {
  const body = (await response.json()) as { signedIn: boolean };
  return body.signedIn;
}

async function fetchSignedIn(): Promise<boolean> {
  const response = await fetch(ADMIN_SESSION_API_PATH, { redirect: 'manual' });
  const { ok } = response;
  return ok ? signedInOf(response) : false;
}

/**
 * Whether the visitor is signed in to the admin screen. Pages are cached for everyone, so the browser asks:
 * Cloudflare Access lets the request through only with a session and otherwise answers a redirect to its login,
 * which `redirect: 'manual'` keeps from being followed. Behind Access the Worker answers whether the token holds.
 */
@Service()
export class AdminSession {
  readonly signedIn = signal(false);

  constructor() {
    this.refreshInBrowser(isPlatformBrowser(inject(PLATFORM_ID)));
  }

  private refreshInBrowser(browser: boolean): void {
    if (browser) {
      this.refresh();
    }
  }

  private refresh(): void {
    fetchSignedIn()
      .then((signedIn) => {
        this.signedIn.set(signedIn);
      })
      .catch(() => undefined);
  }
}
