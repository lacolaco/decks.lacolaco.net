export type TimingName = 'cache' | 'db' | 'r2' | 'render';

/**
 * The time one request waited on the edge cache, D1, R2 and the Angular render, reported in a `Server-Timing` header.
 * In the Workers runtime the clock advances only across I/O, so `render` reads near zero unless rendering awaits I/O.
 */
export interface Timings {
  /** Runs `work` and adds its wall-clock duration to `name`. */
  measure<T>(name: TimingName, work: () => Promise<T>): Promise<T>;
  /** The `Server-Timing` value in first-measured order, or `null` when nothing was measured. */
  header(): string | null;
}

export function createTimings(): Timings {
  return new RequestTimings();
}

class RequestTimings implements Timings {
  private readonly durations = new Map<TimingName, number>();

  async measure<T>(name: TimingName, work: () => Promise<T>): Promise<T> {
    const start = performance.now();
    const result = await work();
    this.add(name, start);
    return result;
  }

  header(): string | null {
    return this.durations.size === 0 ? null : formatDurations(this.durations);
  }

  private add(name: TimingName, start: number): void {
    this.durations.set(name, (this.durations.get(name) ?? 0) + performance.now() - start);
  }
}

function formatDurations(durations: ReadonlyMap<TimingName, number>): string {
  return Array.from(durations, ([name, ms]) => `${name};dur=${ms.toFixed(1)}`).join(', ');
}
