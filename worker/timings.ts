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
  const durations = new Map<TimingName, number>();
  return {
    async measure(name, work) {
      const start = performance.now();
      const result = await work();
      durations.set(name, (durations.get(name) ?? 0) + performance.now() - start);
      return result;
    },
    header() {
      if (durations.size === 0) {
        return null;
      }
      return Array.from(durations, ([name, ms]) => `${name};dur=${ms.toFixed(1)}`).join(', ');
    },
  };
}
