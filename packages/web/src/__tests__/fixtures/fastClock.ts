import { vi } from 'vitest';

/** `Date.now` runs this many times as fast, so the seconds a page is given pass soon. */
export function fastClock(times: number): void {
  const start = Date.now();
  const startedAt = performance.now();
  vi.spyOn(Date, 'now').mockImplementation(() => start + (performance.now() - startedAt) * times);
}
