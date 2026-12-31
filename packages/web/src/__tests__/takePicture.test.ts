import type { Page } from 'playwright-core';
import { expect, it, vi } from 'vitest';
import { takePicture } from '../takePicture.js';

const busy = new Error('Protocol error (Page.captureScreenshot): Unable to capture screenshot');
const pageWith = (screenshot: () => Promise<Buffer>) => ({ screenshot }) as unknown as Page;

it('asks again when the browser could not take the picture', async () => {
  const screenshot = vi
    .fn<() => Promise<Buffer>>()
    .mockRejectedValueOnce(busy)
    .mockResolvedValue(Buffer.from('png'));

  expect(await takePicture(pageWith(screenshot))).toEqual(Buffer.from('png'));
  expect(screenshot).toHaveBeenCalledTimes(2);
});

it('gives up after four tries', async () => {
  const screenshot = vi.fn<() => Promise<Buffer>>().mockRejectedValue(busy);

  await expect(takePicture(pageWith(screenshot))).rejects.toThrow(busy.message);
  expect(screenshot).toHaveBeenCalledTimes(4);
});

it('throws any other error at once', async () => {
  const screenshot = vi.fn<() => Promise<Buffer>>().mockRejectedValue(new Error('page closed'));

  await expect(takePicture(pageWith(screenshot))).rejects.toThrow('page closed');
  expect(screenshot).toHaveBeenCalledTimes(1);
});
