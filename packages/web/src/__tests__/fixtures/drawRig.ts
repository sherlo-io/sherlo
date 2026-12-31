// A built site in a folder of the test file's own, and the one browser that draws it.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, chromium } from 'playwright-core';
import { afterAll, beforeAll } from 'vitest';

export let siteDir: string;
export let browser: Browser;

export function drawRig(indexPage: string): void {
  beforeAll(async () => {
    siteDir = await mkdtemp(join(tmpdir(), 'draw-site-'));
    await writeFile(join(siteDir, 'index.html'), indexPage);
    browser = await chromium.launch();
  });

  afterAll(async () => {
    await browser.close();
    await rm(siteDir, { recursive: true, force: true });
  });
}
