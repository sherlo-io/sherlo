// Draws pages of solid colours, given as html, so a test can tell each part of a long picture.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, chromium } from 'playwright-core';
import { PNG } from 'pngjs';
import { drawWebScene, type WebScene, type WebTarget } from '../../drawWebScene.js';

const HEAD = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
<style>body { margin: 0 } div { height: 800px } i { position: absolute; width: 1px; height: 1px }
</style><i data-testid="shown"></i>`;

export const RED = '<div style="background: #f00"></div>';
export const GREEN = '<div style="background: #0f0"></div>';
export const BLUE = '<div style="background: #00f"></div>';

export async function longSite() {
  const siteDir = await mkdtemp(join(tmpdir(), 'draw-long-'));
  const browser: Browser = await chromium.launch();
  let pages = 0;
  return {
    draw: async (html: string, scene: Partial<WebScene> = {}, target: WebTarget = 'desktop') => {
      pages += 1;
      const name = `page${pages}`;
      await writeFile(join(siteDir, `${name}.html`), HEAD + html);
      const usual = { id: name, name: `Long/${name}`, mocks: [], play: [], ready: 'shown' };
      return drawWebScene(browser, {
        siteDir,
        scene: { ...usual, open: `/${name}`, ...scene },
        target,
      });
    },
    close: async () => {
      await browser.close();
      await rm(siteDir, { recursive: true, force: true });
    },
  };
}

/** A picture's size, and the colour of each of the rows asked for, as `rgb` hex. */
export function readPicture(png: Buffer, rows: number[] = []) {
  const { width, height, data } = PNG.sync.read(png);
  const colourOf = (row: number): string => {
    const at = (row * width + Math.floor(width / 2)) * 4;
    return data.subarray(at, at + 3).toString('hex');
  };
  return { size: [width, height], colours: rows.map(colourOf) };
}
