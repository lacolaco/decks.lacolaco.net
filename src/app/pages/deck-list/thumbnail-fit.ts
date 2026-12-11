/**
 * Gives a thumbnail's box the slide's own aspect, so a 4:3 slide shows its own rounded corners. A lazy image gets
 * `sizes="auto"` from NgOptimizedImage, and the browser then sizes its box as 300x150 whatever the image, so CSS alone
 * cannot.
 */
function fitToSlide(img: HTMLImageElement): void {
  img.style.aspectRatio = `${img.naturalWidth} / ${img.naturalHeight}`;
}

function isThumbnail(target: EventTarget | null): target is HTMLImageElement {
  return target instanceof HTMLImageElement && target.classList.contains('thumbnail-image');
}

function isLoaded(img: HTMLImageElement): boolean {
  return img.complete && img.naturalWidth > 0;
}

function fitLoadedThumbnail(event: Event): void {
  if (isThumbnail(event.target)) {
    fitToSlide(event.target);
  }
}

function fitIfLoaded(img: HTMLImageElement): void {
  if (isLoaded(img)) {
    fitToSlide(img);
  }
}

/**
 * Fits every thumbnail inside `host`. Listened for here, not in a template event: that would change the inline
 * event-dispatch script, whose hash the CSP pins. Load does not bubble but passes the host in the capture phase.
 * A thumbnail that loaded before this ran is fitted at once.
 */
export function fitThumbnails(host: HTMLElement): void {
  host.addEventListener('load', fitLoadedThumbnail, { capture: true });
  host.querySelectorAll<HTMLImageElement>('img.thumbnail-image').forEach(fitIfLoaded);
}
