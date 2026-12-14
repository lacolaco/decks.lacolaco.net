import {
  effect,
  EffectCleanupRegisterFn,
  ElementRef,
  Signal,
  untracked,
  WritableSignal,
} from '@angular/core';

export interface StageSize {
  width: number;
  height: number;
}
type StageElement = Signal<ElementRef<HTMLElement> | undefined>;
type SizeSignal = WritableSignal<StageSize>;

function measure(stage: HTMLElement): StageSize {
  return { width: stage.clientWidth, height: stage.clientHeight };
}

function differs(a: StageSize, b: StageSize): boolean {
  return Math.abs(a.width - b.width) >= 1 || Math.abs(a.height - b.height) >= 1;
}

function reportedSize(entries: ResizeObserverEntry[], stage: HTMLElement): StageSize {
  const rect = entries.at(0)?.contentRect;
  return { width: rect?.width ?? stage.clientWidth, height: rect?.height ?? stage.clientHeight };
}

function writeSize(stageSize: SizeSignal, size: StageSize): void {
  stageSize.set(size);
}

function readSize(stageSize: SizeSignal): StageSize {
  return untracked(stageSize);
}

function commitIfChanged(size: StageSize, stageSize: SizeSignal): void {
  if (differs(size, readSize(stageSize))) {
    writeSize(stageSize, size);
  }
}

function resizeTo(entries: ResizeObserverEntry[], stage: HTMLElement, stageSize: SizeSignal): void {
  commitIfChanged(reportedSize(entries, stage), stageSize);
}

function observeResize(stage: HTMLElement, stageSize: SizeSignal): () => void {
  const observer = new ResizeObserver((entries) => {
    resizeTo(entries, stage, stageSize);
  });
  observer.observe(stage);
  return () => {
    observer.disconnect();
  };
}

function observeResizeIfSupported(
  stage: HTMLElement,
  stageSize: SizeSignal,
  onCleanup: EffectCleanupRegisterFn,
): void {
  if (typeof ResizeObserver !== 'undefined') {
    onCleanup(observeResize(stage, stageSize));
  }
}

function observeStage(
  stage: HTMLElement,
  stageSize: SizeSignal,
  onCleanup: EffectCleanupRegisterFn,
): void {
  writeSize(stageSize, measure(stage));
  observeResizeIfSupported(stage, stageSize, onCleanup);
}

function observeIfPresent(
  stage: HTMLElement | undefined,
  stageSize: SizeSignal,
  onCleanup: EffectCleanupRegisterFn,
): void {
  if (stage) {
    observeStage(stage, stageSize, onCleanup);
  }
}

/** Keeps `stageSize` equal to the size of the stage element for as long as the element exists. */
export function trackStageSize(stageRef: StageElement, stageSize: SizeSignal): void {
  effect((onCleanup) => {
    observeIfPresent(stageRef()?.nativeElement, stageSize, onCleanup);
  });
}
