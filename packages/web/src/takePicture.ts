import type { Page, PageScreenshotOptions } from 'playwright-core';
import { messageOf } from './builtIn/scenes/ready.js';

const TRIES = 4;
const PAUSE_MS = 250;

/**
 * Chromium on a busy machine now and then answers "Unable to capture screenshot" and gives the
 * picture when asked again. Every other error is thrown at once.
 */
export async function takePicture(page: Page, options?: PageScreenshotOptions): Promise<Buffer> {
  for (let tried = 1; ; tried += 1) {
    try {
      return await page.screenshot(options);
    } catch (error) {
      if (tried === TRIES || !messageOf(error).includes('Unable to capture screenshot')) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    }
  }
}
