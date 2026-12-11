import { type Signal, type WritableSignal, effect } from '@angular/core';

const ANNOUNCE_DELAY_MS = 250;

function announceLater(
  announced: WritableSignal<number>,
  count: number,
): ReturnType<typeof setTimeout> {
  return setTimeout(() => {
    announced.set(count);
  }, ANNOUNCE_DELAY_MS);
}

/** Copies the count of `visible` into `announced` once it has stopped changing. */
export function settleAnnouncedCount(
  visible: Signal<readonly unknown[]>,
  announced: WritableSignal<number>,
): void {
  effect((onCleanup) => {
    const timer = announceLater(announced, visible().length);
    onCleanup(() => {
      clearTimeout(timer);
    });
  });
}
