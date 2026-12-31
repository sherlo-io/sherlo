import { vi } from 'vitest';

/** `performance.now` runs this many times as fast, so the seconds a page is given pass soon. */
export function fastClock(times: number): void {
  const now = performance.now.bind(performance);
  vi.spyOn(performance, 'now').mockImplementation(() => now() * times);
}
