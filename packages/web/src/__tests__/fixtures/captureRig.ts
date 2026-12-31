// Captures the scenes of Deck.scenes.ts into a folder of the test file's own.
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll } from 'vitest';
import { captureScene } from '../../captureScene.js';
import { closeBrowser } from '../../webScreen.js';

export function captureRig() {
  const cwd = fileURLToPath(new URL('.', import.meta.url));
  let out: string;
  beforeAll(async () => {
    out = await mkdtemp(join(tmpdir(), 'sherlo-web-'));
    process.env.STOPS_FILE = join(out, 'stops');
  });
  afterAll(async () => {
    delete process.env.STOPS_FILE;
    await closeBrowser();
    await rm(out, { recursive: true, force: true });
  });

  const png = (name: string): string => join(out, `${name}.png`);
  return {
    png,
    capture: (name: string, textTree?: { area?: string }) =>
      captureScene({ cwd, sceneId: `deck--${name}`, pngPath: png(name), textTree }),
    /** The given parts that noted their stop since the last call, in order. */
    stops: async (): Promise<string[]> => {
      const said = await readFile(join(out, 'stops'), 'utf8');
      await rm(join(out, 'stops'));
      return said.trim().split('\n');
    },
  };
}
