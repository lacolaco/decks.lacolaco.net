import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID, Service, inject, signal } from '@angular/core';
import { ADMIN_SESSION_API_PATH } from '../../data/deck-entry';

/**
 * Whether the visitor is signed in to the admin screen. Pages are cached for everyone, so the browser asks:
 * Cloudflare Access lets the request through only with a session and otherwise answers a redirect to its login,
 * which `redirect: 'manual'` keeps from being followed. Behind Access the Worker answers whether the token holds.
 */
@Service()
export class AdminSession {
  readonly signedIn = signal(false);

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return;
    }
    fetch(ADMIN_SESSION_API_PATH, { redirect: 'manual' })
      .then(async (response) => {
        if (response.ok) {
          const body = (await response.json()) as { signedIn: boolean };
          this.signedIn.set(body.signedIn);
        }
      })
      .catch(() => undefined);
  }
}
