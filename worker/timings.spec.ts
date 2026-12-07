import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTimings } from './timings';

describe('createTimings', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('has no header when nothing was measured', () => {
    expect(createTimings().header()).toBeNull();
  });

  it('sums the durations of a name and lists the names in first-measured order', async () => {
    vi.spyOn(performance, 'now')
      .mockReturnValueOnce(100)
      .mockReturnValueOnce(112.34)
      .mockReturnValueOnce(200)
      .mockReturnValueOnce(204)
      .mockReturnValueOnce(300)
      .mockReturnValueOnce(301.5);
    const timings = createTimings();

    expect(await timings.measure('db', () => Promise.resolve('rows'))).toBe('rows');
    await timings.measure('render', () => Promise.resolve(null));
    await timings.measure('db', () => Promise.resolve(null));

    expect(timings.header()).toBe('db;dur=13.8, render;dur=4.0');
  });
});
